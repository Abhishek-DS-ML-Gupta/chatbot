import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  GlobeIcon,
  LogOutIcon,
  MailIcon,
  PlugIcon,
  PlusIcon,
  SaveIcon,
  ShieldCheckIcon,
  TerminalIcon,
  Trash2Icon,
  UserRoundIcon,
  WrenchIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { loadMcpServers, saveMcpServers } from "@/lib/mcp/store";
import type { McpServerConfig, McpToolSummary, McpTransportType } from "@/lib/mcp/types";
import { loadProfile } from "@/lib/profile";

export const Route = createFileRoute("/_authenticated/account")({
  component: AccountPage,
  head: () => ({
    meta: [
      { title: "Account & MCP Settings · Mortagi" },
      { name: "description", content: "Manage your Mortagi profile and custom MCP servers." },
      { property: "og:title", content: "Account & MCP Settings · Mortagi" },
      { property: "og:description", content: "Update your Mortagi account and MCP server connections." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

function AccountPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);

  // MCP Servers state
  const [mcpServers, setMcpServers] = useState<McpServerConfig[]>([]);
  const [serverName, setServerName] = useState("");
  const [connType, setConnType] = useState<McpTransportType>("http");
  const [serverUrl, setServerUrl] = useState("");
  const [serverHeaders, setServerHeaders] = useState("");
  const [command, setCommand] = useState("");
  const [commandArgs, setCommandArgs] = useState("");
  const [testingMcp, setTestingMcp] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    tools?: McpToolSummary[];
    error?: string;
  } | null>(null);

  const avatarUrl =
    (user?.user_metadata?.["avatar_url"] as string | undefined) ||
    (user?.user_metadata?.["picture"] as string | undefined);
  const provider = (user?.app_metadata?.["provider"] as string | undefined) || "email";

  useEffect(() => {
    setMcpServers(loadMcpServers());
  }, []);

  useEffect(() => {
    if (!user) return;
    const initialName =
      (user.user_metadata?.["full_name"] as string | undefined) ||
      (user.user_metadata?.["name"] as string | undefined) ||
      user.email?.split("@")[0] ||
      "";
    setDisplayName(initialName);
    void loadProfile(user.id, user.email)
      .then((profile) => {
        if (profile?.display_name) setDisplayName(profile.display_name);
      })
      .catch((error: unknown) => {
        console.warn("Profile load warning:", error);
      });
  }, [user]);

  async function saveProfile() {
    if (!user) return;
    setBusy(true);
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: displayName.trim(), updated_at: new Date().toISOString() })
      .eq("id", user.id);
    setBusy(false);
    if (error) toast.error(error.message);
    else toast.success("Your profile has been saved.");
  }

  async function signOut() {
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  }

  function buildDraftConfig(): McpServerConfig | null {
    const trimmedName = serverName.trim();
    if (!trimmedName) {
      toast.error("Please enter a Server Name.");
      return null;
    }
    if (connType === "http") {
      if (!serverUrl.trim()) {
        toast.error("Please enter a Server URL.");
        return null;
      }
      return {
        id: crypto.randomUUID(),
        name: trimmedName,
        type: "http",
        enabled: true,
        url: serverUrl.trim(),
        ...(serverHeaders.trim() ? { headers: serverHeaders.trim() } : {}),
        createdAt: Date.now(),
      };
    }

    if (!command.trim()) {
      toast.error("Please enter a Command (e.g., npx).");
      return null;
    }
    return {
      id: crypto.randomUUID(),
      name: trimmedName,
      type: "stdio",
      enabled: true,
      command: command.trim(),
      ...(commandArgs.trim() ? { args: commandArgs.trim() } : {}),
      createdAt: Date.now(),
    };
  }

  async function handleTestMcpConnection() {
    const draft = buildDraftConfig();
    if (!draft) return;

    setTestingMcp(true);
    setTestResult(null);
    try {
      const response = await fetch("/api/mcp/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ server: draft }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        tools?: McpToolSummary[];
        error?: string;
      };
      setTestResult(data);
      if (data.ok) {
        toast.success(`Connected! Found ${data.tools?.length ?? 0} tool(s).`);
      } else {
        toast.error(data.error || "Connection test failed.");
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to test MCP connection.";
      setTestResult({ ok: false, error: msg });
      toast.error(msg);
    } finally {
      setTestingMcp(false);
    }
  }

  function handleAddMcpServer(e: React.FormEvent) {
    e.preventDefault();
    const draft = buildDraftConfig();
    if (!draft) return;

    const updated = [draft, ...mcpServers];
    setMcpServers(updated);
    saveMcpServers(updated);
    setServerName("");
    setServerUrl("");
    setServerHeaders("");
    setCommand("");
    setCommandArgs("");
    setTestResult(null);
    toast.success(`MCP server "${draft.name}" saved.`);
  }

  function handleToggleMcpServer(id: string, enabled: boolean) {
    const updated = mcpServers.map((s) => (s.id === id ? { ...s, enabled } : s));
    setMcpServers(updated);
    saveMcpServers(updated);
  }

  function handleDeleteMcpServer(id: string) {
    const updated = mcpServers.filter((s) => s.id !== id);
    setMcpServers(updated);
    saveMcpServers(updated);
    toast.success("MCP server removed.");
  }

  const initials =
    displayName
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "M";

  return (
    <main className="min-h-dvh bg-background">
      <header className="flex h-14 items-center justify-between border-b border-border/60 bg-background/80 px-5 backdrop-blur-md md:px-9">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Back to workspace"
            onClick={() => void navigate({ to: "/dashboard" })}
          >
            <ArrowLeftIcon className="size-4" />
          </Button>
          <span className="text-sm font-semibold">Settings</span>
        </div>
      </header>

      <div className="mx-auto max-w-3xl px-5 py-8 md:px-9">
        <Tabs defaultValue="profile" className="space-y-6">
          <TabsList className="grid w-full max-w-sm grid-cols-2">
            <TabsTrigger value="profile" className="gap-2">
              <UserRoundIcon className="size-4" />
              Profile
            </TabsTrigger>
            <TabsTrigger value="mcp" className="gap-2">
              <PlugIcon className="size-4" />
              MCP Servers
            </TabsTrigger>
          </TabsList>

          <TabsContent value="profile" className="space-y-6">
            <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
              <div className="h-24 bg-gradient-to-r from-primary/15 via-accent to-secondary" />
              <div className="px-6 pb-6">
                <div className="-mt-10 flex flex-wrap items-end justify-between gap-4">
                  <div className="flex items-end gap-4">
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt={displayName || "User avatar"}
                        className="size-20 rounded-2xl border-4 border-card bg-card object-cover shadow-sm"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <span className="grid size-20 place-items-center rounded-2xl border-4 border-card bg-primary text-2xl font-semibold text-primary-foreground shadow-sm">
                        {initials}
                      </span>
                    )}
                    <div className="pb-1">
                      <h1 className="font-display text-2xl font-semibold text-foreground">
                        {displayName || "Mortagi User"}
                      </h1>
                      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        <MailIcon className="size-3.5" />
                        {user?.email}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/60 px-3 py-1 text-xs font-medium text-foreground">
                    <CheckCircle2Icon className="size-3.5 text-emerald-600" />
                    Signed in with {provider === "google" ? "Google" : "Email"}
                  </span>
                </div>

                <div className="mt-8 border-t border-border pt-6">
                  <div className="max-w-md space-y-2">
                    <Label htmlFor="account-name" className="flex items-center gap-1.5">
                      <UserRoundIcon className="size-3.5 text-muted-foreground" />
                      Display name
                    </Label>
                    <Input
                      id="account-name"
                      value={displayName}
                      maxLength={80}
                      onChange={(event) => setDisplayName(event.target.value)}
                    />
                  </div>
                  <Button className="mt-4 gap-2" onClick={() => void saveProfile()} disabled={busy}>
                    <SaveIcon className="size-4" />
                    {busy ? "Saving…" : "Save profile"}
                  </Button>
                </div>
              </div>
            </div>

            <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-6 shadow-xs">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-secondary-foreground">
                  <ShieldCheckIcon className="size-5" />
                </span>
                <div>
                  <h2 className="font-semibold text-foreground">Session &amp; Sign out</h2>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    End your Mortagi session on this device.
                  </p>
                </div>
              </div>
              <Button variant="outline" className="gap-2" onClick={() => void signOut()}>
                <LogOutIcon className="size-4" />
                Sign out
              </Button>
            </section>
          </TabsContent>

          <TabsContent value="mcp" className="space-y-6">
            <form
              onSubmit={handleAddMcpServer}
              className="rounded-2xl border border-border bg-card p-6 shadow-xs space-y-5"
            >
              <div>
                <h2 className="font-display text-xl font-semibold text-foreground">
                  Add Custom MCP
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Connect remote HTTP/SSE or local Stdio Model Context Protocol servers to give
                  Mortagi custom tools.
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="mcp-name">Server Name</Label>
                  <Input
                    id="mcp-name"
                    placeholder="e.g., Filesystem, Custom API"
                    value={serverName}
                    onChange={(e) => setServerName(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label>Connection Type</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant={connType === "http" ? "default" : "outline"}
                      size="sm"
                      className="h-9 gap-1.5"
                      onClick={() => {
                        setConnType("http");
                        setTestResult(null);
                      }}
                    >
                      <GlobeIcon className="size-3.5" />
                      Remote URL
                    </Button>
                    <Button
                      type="button"
                      variant={connType === "stdio" ? "default" : "outline"}
                      size="sm"
                      className="h-9 gap-1.5"
                      onClick={() => {
                        setConnType("stdio");
                        setTestResult(null);
                      }}
                    >
                      <TerminalIcon className="size-3.5" />
                      Local Stdio
                    </Button>
                  </div>
                </div>
              </div>

              {connType === "http" ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="mcp-url">Server URL (HTTP / SSE)</Label>
                    <Input
                      id="mcp-url"
                      type="url"
                      placeholder="https://your-mcp-server.example.com/mcp"
                      value={serverUrl}
                      onChange={(e) => setServerUrl(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="mcp-headers">Headers / Bearer Token (Optional)</Label>
                    <Textarea
                      id="mcp-headers"
                      rows={2}
                      placeholder='Bearer token, JSON {"Authorization": "Bearer ..."}, or Header: Value lines'
                      value={serverHeaders}
                      onChange={(e) => setServerHeaders(e.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="mcp-command">Command</Label>
                    <Input
                      id="mcp-command"
                      placeholder="e.g., npx"
                      value={command}
                      onChange={(e) => setCommand(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="mcp-args">Arguments (space or comma-separated)</Label>
                    <Input
                      id="mcp-args"
                      placeholder="-y @modelcontextprotocol/server-filesystem /tmp"
                      value={commandArgs}
                      onChange={(e) => setCommandArgs(e.target.value)}
                    />
                  </div>
                </div>
              )}

              {testResult ? (
                <div
                  className={`rounded-xl border p-3.5 text-sm ${
                    testResult.ok
                      ? "border-emerald-500/30 bg-emerald-500/5 text-foreground"
                      : "border-destructive/30 bg-destructive/5 text-destructive"
                  }`}
                >
                  {testResult.ok ? (
                    <div className="space-y-2">
                      <p className="flex items-center gap-1.5 font-medium">
                        <CheckCircle2Icon className="size-4 text-emerald-600" />
                        Connection verified — {testResult.tools?.length ?? 0} tool(s) available
                      </p>
                      {testResult.tools && testResult.tools.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {testResult.tools.map((t) => (
                            <span
                              key={t.name}
                              className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 text-xs font-medium"
                              title={t.description}
                            >
                              <WrenchIcon className="size-3 text-muted-foreground" />
                              {t.name}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <p>{testResult.error || "Connection failed."}</p>
                  )}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={testingMcp}
                  onClick={() => void handleTestMcpConnection()}
                  className="gap-2"
                >
                  <PlugIcon className="size-4" />
                  {testingMcp ? "Testing…" : "Test Connection"}
                </Button>
                <Button type="submit" className="gap-2">
                  <PlusIcon className="size-4" />
                  Save MCP Server
                </Button>
              </div>
            </form>

            <section className="rounded-2xl border border-border bg-card p-6 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-foreground">Saved MCP Servers</h3>
                  <p className="text-xs text-muted-foreground">
                    Enabled servers are automatically available as tools in your Mortagi chats.
                  </p>
                </div>
                <span className="rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-xs font-medium">
                  {mcpServers.filter((s) => s.enabled).length} active
                </span>
              </div>

              {mcpServers.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
                  No custom MCP servers configured yet.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {mcpServers.map((server) => (
                    <li
                      key={server.id}
                      className="flex items-center justify-between gap-4 py-3.5 first:pt-1 last:pb-1"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-medium text-foreground">{server.name}</span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {server.type === "http" ? (
                              <>
                                <GlobeIcon className="size-3" />
                                HTTP/SSE
                              </>
                            ) : (
                              <>
                                <TerminalIcon className="size-3" />
                                Stdio
                              </>
                            )}
                          </span>
                        </div>
                        <p className="truncate font-mono text-xs text-muted-foreground">
                          {server.type === "http"
                            ? server.url
                            : `${server.command} ${server.args ?? ""}`.trim()}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <Switch
                          checked={server.enabled}
                          onCheckedChange={(checked) => handleToggleMcpServer(server.id, checked)}
                          aria-label={`Enable ${server.name}`}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Delete ${server.name}`}
                          className="text-muted-foreground hover:text-destructive"
                          onClick={() => handleDeleteMcpServer(server.id)}
                        >
                          <Trash2Icon className="size-4" />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </TabsContent>
        </Tabs>
      </div>
    </main>
  );
}
