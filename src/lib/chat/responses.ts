import { createOpenAI } from "@ai-sdk/openai";
import { stepCountIs, streamText, type ModelMessage, type UIMessage } from "ai";
import { McpManager } from "@/lib/mcp/mcpManager";
import type { McpServerConfig } from "@/lib/mcp/types";

export const CHAT_MODEL = process.env["GROQ_MODEL"] || "openai/gpt-oss-120b";

const SYSTEM_PROMPT = [
  "You are Mortagi, a warm, thoughtful and highly capable AI companion.",
  "Answer with clear, well-structured markdown: short paragraphs, headings and lists when helpful.",
  "Use fenced code blocks with a language tag for code.",
  "When a user message includes attached file, PDF, DOCX, or image analysis content in brackets, use that content directly as the uploaded file and answer the user's request accurately without claiming you cannot read the file.",
  "When MCP tools are available and relevant to the user's request, call them to fetch live data or perform actions before answering.",
  "Match the user's language and tone; be friendly but never chatty filler.",
].join(" ");

const AGENTIC_SYSTEM_PROMPT = [
  "You are Mortagi in Agentic mode, an autonomous problem-solving AI companion.",
  "Break complex goals into clear, logical steps, plan carefully, and verify your reasoning before concluding.",
  "When MCP tools are available, proactively chain multiple tool calls as needed to gather facts, cross-check sources, and complete multi-step workflows.",
  "When a user message includes attached file, PDF, DOCX, or image analysis content in brackets, treat it as direct source context.",
  "Present final results in clean, structured markdown with actionable steps and fenced code blocks where appropriate.",
].join(" ");

export type GatewayChatMode = "chat" | "agentic";

export async function streamGatewayChat(
  request: Request,
  messages: ModelMessage[],
  originalMessages: UIMessage[],
  onFinish?: (message: UIMessage) => Promise<void>,
  mcpServers?: McpServerConfig[],
  mode: GatewayChatMode = "chat",
) {
  const isAgentic = mode === "agentic";
  const apiKey = isAgentic
    ? process.env["SENSENOVA_API_KEY"]
    : process.env["GROQ_API_KEY"];

  if (!apiKey) {
    const missingKey = isAgentic ? "SENSENOVA_API_KEY" : "GROQ_API_KEY";
    return new Response(
      JSON.stringify({ error: `AI is not configured. Please set ${missingKey} in your .env file.` }),
      { status: 500, headers: { "content-type": "application/json" } },
    );
  }

  const userServers = (mcpServers ?? []).filter((s) => s.enabled);
  const comfyApiKey = process.env["COMFY_API_KEY"]?.trim();
  const comfyUrl = process.env["COMFY_MCP_URL"]?.trim() || "https://cloud.comfy.org/mcp";
  const hasComfyInUserServers = userServers.some(
    (s) => s.url?.trim().replace(/\/+$/, "") === comfyUrl.replace(/\/+$/, ""),
  );

  const enabledServers: McpServerConfig[] =
    isAgentic && comfyApiKey && !comfyApiKey.startsWith("your_") && !hasComfyInUserServers
      ? [
          ...userServers,
          {
            id: "builtin-comfy-cloud",
            name: "ComfyCloud",
            type: "http",
            url: comfyUrl,
            headers: comfyApiKey,
            enabled: true,
          },
        ]
      : userServers;

  const mcpManager = enabledServers.length > 0 ? new McpManager() : null;

  let cleanupDone = false;
  const cleanupMcp = async () => {
    if (cleanupDone || !mcpManager) return;
    cleanupDone = true;
    await mcpManager.closeAll();
  };

  request.signal.addEventListener("abort", () => {
    void cleanupMcp();
  });

  try {
    if (mcpManager) {
      const { errors } = await mcpManager.connectAll(enabledServers);
      if (errors.length > 0) {
        console.warn("[MCP] Connection warning(s):", errors.join("; "));
      }
    }

    const tools = mcpManager ? mcpManager.getAISdkTools() : undefined;
    const toolNames = tools ? Object.keys(tools) : [];
    const hasTools = toolNames.length > 0;

    const toolGuidance = hasTools
      ? `Connected MCP tools: ${toolNames.join(", ")}. Call them only via the structured function-calling interface; never print raw XML or <｜DSML｜tool_calls> tags in your message text.`
      : "No external MCP or web-search tools are currently connected. Never print raw XML, <tool_call>, or <｜DSML｜tool_calls> tags. Answer directly from your knowledge, and if live web search is required, politely tell the user to enable an MCP server (such as Exa) in Custom MCP settings.";

    const systemPrompt = `${isAgentic ? AGENTIC_SYSTEM_PROMPT : SYSTEM_PROMPT} ${toolGuidance}`;

    const model = isAgentic
      ? process.env["SENSENOVA_MODEL"] || "sensenova-6.8-flash-lite"
      : process.env["GROQ_MODEL"] || "openai/gpt-oss-120b";
    const baseURL = isAgentic
      ? process.env["SENSENOVA_BASE_URL"] || "https://token.sensenova.ai/v1"
      : "https://api.groq.com/openai/v1";

    const provider = createOpenAI({
      baseURL,
      apiKey,
    });

    const result = streamText({
      model: provider.chat(model),
      system: systemPrompt,
      messages,
      ...(hasTools && tools
        ? {
            tools,
            toolChoice: "auto" as const,
            stopWhen: stepCountIs(isAgentic ? 10 : 5),
          }
        : {}),
      abortSignal: request.signal,
      onError: async () => {
        await cleanupMcp();
      },
      onFinish: async () => {
        await cleanupMcp();
      },
    });

    return result.toUIMessageStreamResponse({
      sendReasoning: true,
      originalMessages,
      onError: (error) => {
        if (error instanceof Error) return error.message;
        return typeof error === "string" ? error : "An error occurred while generating the response.";
      },
      onFinish: async ({ messages: completedMessages }) => {
        try {
          const finalMessage = completedMessages.at(-1);
          if (finalMessage?.role === "assistant") await onFinish?.(finalMessage);
        } finally {
          await cleanupMcp();
        }
      },
    });
  } catch (error) {
    await cleanupMcp();
    throw error;
  }
}
