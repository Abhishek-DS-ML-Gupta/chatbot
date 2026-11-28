import type { McpServerConfig } from "@/lib/mcp/types";

const MCP_SERVERS_KEY = "mortagi:mcp-servers";

export function loadMcpServers(): McpServerConfig[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MCP_SERVERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is McpServerConfig =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as McpServerConfig).id === "string" &&
        typeof (item as McpServerConfig).name === "string",
    );
  } catch {
    return [];
  }
}

export function saveMcpServers(servers: McpServerConfig[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(MCP_SERVERS_KEY, JSON.stringify(servers));
}

export function loadEnabledMcpServers(): McpServerConfig[] {
  return loadMcpServers().filter((server) => server.enabled);
}
