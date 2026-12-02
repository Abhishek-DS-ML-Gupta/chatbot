import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { jsonSchema, tool, type Tool } from "ai";
import type { McpServerConfig, McpToolSummary } from "@/lib/mcp/types";

interface RegisteredTool {
  exposedName: string;
  originalName: string;
  description: string;
  parameters: Record<string, unknown>;
  serverName: string;
  client: Client;
}

/**
 * Recursively strips `additionalProperties` and `$schema` from JSON Schema
 * objects so Groq's strict tool parameter validator accepts MCP tool schemas.
 */
export function sanitizeJsonSchema(node: unknown): Record<string, unknown> {
  if (!node || typeof node !== "object" || Array.isArray(node)) {
    return { type: "object", properties: {} };
  }

  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map(walk);
    }
    if (!value || typeof value !== "object") {
      return value;
    }

    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (key === "additionalProperties" || key === "$schema" || key === "propertyNames") {
        continue;
      }
      out[key] = walk(val);
    }
    return out;
  };

  const cleaned = walk(node) as Record<string, unknown>;
  if (!cleaned["type"]) cleaned["type"] = "object";
  if (cleaned["type"] === "object" && !cleaned["properties"]) {
    cleaned["properties"] = {};
  }
  return cleaned;
}

export function parseMcpHeaders(raw?: string): Record<string, string> {
  const trimmed = raw?.trim();
  if (!trimmed) return {};

  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === "string" && k.trim()) {
          headers[k.trim()] = v;
        }
      }
      return headers;
    } catch {
      // Fall through to line/token parsing.
    }
  }

  if (trimmed.includes(":")) {
    const headers: Record<string, string> = {};
    for (const line of trimmed.split(/\r?\n/)) {
      const idx = line.indexOf(":");
      if (idx > 0) {
        const key = line.slice(0, idx).trim();
        const val = line.slice(idx + 1).trim();
        if (key && val) headers[key] = val;
      }
    }
    if (Object.keys(headers).length > 0) return headers;
  }

  // Treat a single non-header string as a Bearer token.
  return {
    Authorization: trimmed.toLowerCase().startsWith("bearer ") ? trimmed : `Bearer ${trimmed}`,
  };
}

export function parseCommandArgs(raw?: string): string[] {
  const trimmed = raw?.trim();
  if (!trimmed) return [];
  if (trimmed.includes(",") && !trimmed.includes('"') && !trimmed.includes("'")) {
    return trimmed
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  const matches = trimmed.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) ?? [];
  return matches.map((arg) => arg.replace(/^["']|["']$/g, ""));
}

function sanitizeToolName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64) || "mcp_tool";
}

export class McpManager {
  private clients: Client[] = [];
  private toolsMap = new Map<string, RegisteredTool>();

  async connectServer(server: McpServerConfig): Promise<void> {
    const client = new Client(
      { name: "mortagi-client", version: "1.0.0" },
      { capabilities: {} },
    );

    if (server.type === "http") {
      const urlText = server.url?.trim();
      if (!urlText) throw new Error(`MCP server "${server.name}" is missing a URL.`);
      const url = new URL(urlText);
      const headers = parseMcpHeaders(server.headers);
      const requestInit: RequestInit | undefined =
        Object.keys(headers).length > 0 ? { headers } : undefined;

      try {
        const transport = new StreamableHTTPClientTransport(
          url,
          requestInit ? { requestInit } : undefined,
        );
        await client.connect(transport);
      } catch {
        // Fallback to legacy SSE transport if Streamable HTTP is not supported by the endpoint.
        const sseTransport = new SSEClientTransport(
          url,
          requestInit ? { requestInit } : undefined,
        );
        await client.connect(sseTransport);
      }
    } else {
      const command = server.command?.trim();
      if (!command) throw new Error(`MCP server "${server.name}" is missing a command.`);
      const args = parseCommandArgs(server.args);
      const transport = new StdioClientTransport({ command, args });
      await client.connect(transport);
    }

    this.clients.push(client);

    const listed = await client.listTools();
    for (const mcpTool of listed.tools ?? []) {
      const baseName = sanitizeToolName(mcpTool.name);
      const exposedName = this.toolsMap.has(baseName)
        ? sanitizeToolName(`${server.name}_${baseName}`)
        : baseName;

      this.toolsMap.set(exposedName, {
        exposedName,
        originalName: mcpTool.name,
        description: mcpTool.description || `Tool "${mcpTool.name}" from ${server.name}`,
        parameters: sanitizeJsonSchema(mcpTool.inputSchema),
        serverName: server.name,
        client,
      });
    }
  }

  async connectAll(servers: McpServerConfig[]): Promise<{ errors: string[] }> {
    const enabled = servers.filter((s) => s.enabled);
    const errors: string[] = [];

    const results = await Promise.allSettled(enabled.map((s) => this.connectServer(s)));
    results.forEach((res, idx) => {
      if (res.status === "rejected") {
        const name = enabled[idx]?.name ?? "MCP server";
        const msg = res.reason instanceof Error ? res.reason.message : String(res.reason);
        errors.push(`${name}: ${msg}`);
      }
    });

    return { errors };
  }

  listToolSummaries(): McpToolSummary[] {
    return Array.from(this.toolsMap.values()).map((t) => ({
      name: t.exposedName,
      description: t.description,
      serverName: t.serverName,
    }));
  }

  /**
   * Groq / OpenAI-compatible function tool definitions.
   */
  getOpenAITools() {
    return Array.from(this.toolsMap.values()).map((t) => ({
      type: "function" as const,
      function: {
        name: t.exposedName,
        description: t.description,
        parameters: t.parameters,
      },
    }));
  }

  /**
   * Vercel AI SDK ToolSet for `streamText`.
   */
  getAISdkTools(): Record<string, Tool> {
    const toolSet: Record<string, Tool> = {};
    for (const [name, entry] of this.toolsMap.entries()) {
      toolSet[name] = tool({
        description: entry.description,
        inputSchema: jsonSchema(entry.parameters),
        execute: async (args: unknown) => {
          const record =
            args && typeof args === "object" && !Array.isArray(args)
              ? (args as Record<string, unknown>)
              : {};
          return await this.executeTool(name, record);
        },
      });
    }
    return toolSet;
  }

  async executeTool(toolName: string, args: Record<string, unknown>): Promise<string> {
    const entry = this.toolsMap.get(toolName);
    if (!entry) {
      return JSON.stringify({ error: `Unknown MCP tool "${toolName}".` });
    }

    try {
      const result = await entry.client.callTool({
        name: entry.originalName,
        arguments: args,
      });

      const content = Array.isArray(result.content) ? result.content : [];
      const textParts = content
        .map((item) => {
          if (item && typeof item === "object" && "text" in item && typeof item.text === "string") {
            return item.text;
          }
          return JSON.stringify(item);
        })
        .filter(Boolean);

      const rawOutput = textParts.length > 0 ? textParts.join("\n") : JSON.stringify(result);
      const maxChars = 5_000;
      if (rawOutput.length > maxChars) {
        return `${rawOutput.slice(0, maxChars)}\n\n[Truncated ${rawOutput.length - maxChars} characters to fit model token limit]`;
      }
      return rawOutput;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return JSON.stringify({ error: message });
    }
  }

  async closeAll(): Promise<void> {
    const toClose = [...this.clients];
    this.clients = [];
    this.toolsMap.clear();
    await Promise.allSettled(toClose.map((client) => client.close()));
  }
}
