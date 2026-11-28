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

export async function streamGatewayChat(
  request: Request,
  messages: ModelMessage[],
  originalMessages: UIMessage[],
  onFinish?: (message: UIMessage) => Promise<void>,
  mcpServers?: McpServerConfig[],
) {
  const apiKey = process.env["GROQ_API_KEY"];
  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: "AI is not configured. Please set GROQ_API_KEY in your .env file." }),
      { status: 500, headers: { "content-type": "application/json" } },
    );
  }

  const enabledServers = (mcpServers ?? []).filter((s) => s.enabled);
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
    const hasTools = Boolean(tools && Object.keys(tools).length > 0);

    const model = process.env["GROQ_MODEL"] || "openai/gpt-oss-120b";
    const provider = createOpenAI({
      baseURL: "https://api.groq.com/openai/v1",
      apiKey,
    });

    const result = streamText({
      model: provider.chat(model),
      system: SYSTEM_PROMPT,
      messages,
      ...(hasTools && tools
        ? {
            tools,
            toolChoice: "auto" as const,
            stopWhen: stepCountIs(5),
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
