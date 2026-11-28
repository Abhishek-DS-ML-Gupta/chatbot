export type McpTransportType = "http" | "stdio";

export interface McpServerConfig {
  id: string;
  name: string;
  type: McpTransportType;
  enabled: boolean;
  url?: string;
  headers?: string;
  command?: string;
  args?: string;
  createdAt: number;
}

export interface McpToolSummary {
  name: string;
  description?: string;
  serverName: string;
}
