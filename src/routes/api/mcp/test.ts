import { createFileRoute } from "@tanstack/react-router";
import { McpManager } from "@/lib/mcp/mcpManager";
import type { McpServerConfig } from "@/lib/mcp/types";

export const Route = createFileRoute("/api/mcp/test")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let payload: { server?: McpServerConfig };
        try {
          payload = (await request.json()) as { server?: McpServerConfig };
        } catch {
          return Response.json({ ok: false, error: "Invalid JSON request body" }, { status: 400 });
        }

        const server = payload.server;
        if (!server || typeof server.name !== "string" || !server.type) {
          return Response.json({ ok: false, error: "Valid MCP server config is required" }, { status: 400 });
        }

        const manager = new McpManager();
        try {
          await manager.connectServer({ ...server, enabled: true });
          const tools = manager.listToolSummaries();
          return Response.json({ ok: true, tools });
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "Failed to connect to MCP server.";
          return Response.json({ ok: false, error: message }, { status: 400 });
        } finally {
          await manager.closeAll();
        }
      },
    },
  },
});
