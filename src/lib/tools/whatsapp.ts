import { tool } from "ai";
import { z } from "zod";

function normalizePhoneNumber(raw: string): string {
  return raw.replace(/[^\d]/g, "");
}

function isPlaceholder(value?: string): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  return !trimmed || trimmed.startsWith("your_");
}

export const sendWhatsAppMessageTool = tool({
  description:
    "Send a WhatsApp message to a phone number using Meta WhatsApp Business Cloud API. Requires recipient phone number with country code (e.g. 919876543210 or +919876543210) and message text (or an approved template name).",
  inputSchema: z.object({
    to: z
      .string()
      .describe("Recipient phone number with country code, e.g. +919876543210 or 919876543210"),
    message: z
      .string()
      .optional()
      .describe("Text body of the WhatsApp message (used when templateName is not provided)"),
    templateName: z
      .string()
      .optional()
      .describe("Optional approved Meta WhatsApp template name, e.g. hello_world"),
    languageCode: z
      .string()
      .optional()
      .describe("Template language code when using templateName (default: en_US)"),
  }),
  execute: async ({ to, message, templateName, languageCode }) => {
    const accessToken = process.env["WHATSAPP_ACCESS_TOKEN"]?.trim();
    const phoneNumberId = process.env["WHATSAPP_PHONE_NUMBER_ID"]?.trim();

    if (isPlaceholder(accessToken) || isPlaceholder(phoneNumberId)) {
      return JSON.stringify({
        success: false,
        error:
          "Meta WhatsApp Cloud API is not configured. Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in .env (and Vercel Environment Variables).",
      });
    }

    const recipient = normalizePhoneNumber(to);
    if (recipient.length < 8 || recipient.length > 15) {
      return JSON.stringify({
        success: false,
        error: `Invalid phone number "${to}". Include the country code (e.g. +919876543210).`,
      });
    }

    const cleanTemplate = templateName?.trim();
    const cleanMessage = message?.trim();
    if (!cleanTemplate && !cleanMessage) {
      return JSON.stringify({
        success: false,
        error: "Either message text or templateName is required.",
      });
    }

    const body = cleanTemplate
      ? {
          messaging_product: "whatsapp",
          to: recipient,
          type: "template",
          template: {
            name: cleanTemplate,
            language: { code: languageCode?.trim() || "en_US" },
          },
        }
      : {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: recipient,
          type: "text",
          text: {
            preview_url: false,
            body: cleanMessage,
          },
        };

    try {
      const response = await fetch(
        `https://graph.facebook.com/v21.0/${phoneNumberId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
        },
      );

      const data = (await response.json()) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string; code?: number };
      };

      if (!response.ok || data.error) {
        return JSON.stringify({
          success: false,
          error: data.error?.message || `Meta WhatsApp API returned status ${response.status}`,
          code: data.error?.code,
        });
      }

      return JSON.stringify({
        success: true,
        to: recipient,
        messageId: data.messages?.[0]?.id ?? null,
      });
    } catch (err) {
      return JSON.stringify({
        success: false,
        error: err instanceof Error ? err.message : "Failed to send WhatsApp message.",
      });
    }
  },
});
