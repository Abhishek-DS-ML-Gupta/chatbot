import { createFileRoute } from "@tanstack/react-router";
import { Client, handle_file } from "@gradio/client";

async function imageInputToBlob(imageInput: string): Promise<Blob> {
  const dataMatch = imageInput.match(/^data:([^;]+);base64,(.+)$/);
  if (dataMatch?.[2]) {
    const mime = dataMatch[1] || "image/png";
    const buffer = Buffer.from(dataMatch[2], "base64");
    return new Blob([buffer], { type: mime });
  }
  const res = await fetch(imageInput);
  if (!res.ok) {
    throw new Error("Could not load input image for video generation.");
  }
  return await res.blob();
}

function normalizeFrameCount(raw?: number): number {
  const value = typeof raw === "number" && Number.isFinite(raw) ? Math.round(raw) : 17;
  const clamped = Math.max(17, Math.min(81, value));
  // Enforce Wan2.2 4n + 1 frame rule
  const n = Math.round((clamped - 1) / 4);
  return Math.max(17, Math.min(81, 4 * n + 1));
}

function extractVideoUrl(output: unknown): string {
  if (typeof output === "string") return output;
  if (output && typeof output === "object") {
    const obj = output as Record<string, unknown>;
    if (typeof obj["url"] === "string") return obj["url"];
    const nestedVideo = obj["video"];
    if (nestedVideo && typeof nestedVideo === "object") {
      const url = (nestedVideo as Record<string, unknown>)["url"];
      if (typeof url === "string") return url;
    }
  }
  return "";
}

export const Route = createFileRoute("/api/videos")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let payload: {
          prompt?: string;
          image?: string;
          resolution?: string;
          num_frames?: number;
          steps?: number;
          seed?: number;
        };
        try {
          payload = (await request.json()) as typeof payload;
        } catch {
          return Response.json({ error: "Invalid JSON request body" }, { status: 400 });
        }

        const prompt = payload.prompt?.trim();
        if (!prompt) {
          return Response.json({ error: "prompt is required" }, { status: 400 });
        }

        const resolution = payload.resolution?.trim() || "1280*704";
        const numFrames = normalizeFrameCount(payload.num_frames);
        const steps = Math.max(
          5,
          Math.min(50, typeof payload.steps === "number" && Number.isFinite(payload.steps) ? Math.round(payload.steps) : 10),
        );
        const seed = typeof payload.seed === "number" && Number.isFinite(payload.seed) ? Math.round(payload.seed) : 42;
        const inputImage = payload.image?.trim();

        const hfToken = process.env["HUGGINGFACE_API_KEY"]?.trim();
        const normalizedToken = hfToken
          ? (`${hfToken.startsWith("hf_") ? hfToken : `hf_${hfToken}`}` as `hf_${string}`)
          : undefined;

        try {
          const app = await Client.connect(
            "AbhishekGGG/wan2-2-ti2v-5b",
            normalizedToken ? { token: normalizedToken } : {},
          );

          let endpoint: string | number = 0;
          try {
            const apiInfo = await app.view_api();
            const namedKeys = Object.keys(apiInfo.named_endpoints ?? {});
            const unnamedKeys = Object.keys(apiInfo.unnamed_endpoints ?? {});
            if (namedKeys[0]) {
              endpoint = namedKeys[0];
            } else if (unnamedKeys[0]) {
              endpoint = Number(unnamedKeys[0]);
            }
          } catch {
            // Fall back to endpoint index 0 if view_api is unavailable.
          }

          const imageArg = inputImage ? handle_file(await imageInputToBlob(inputImage)) : null;

          const result = (await app.predict(endpoint, [
            prompt,
            imageArg,
            resolution,
            numFrames,
            steps,
            seed,
          ])) as { data?: unknown[] };

          const videoUrl = extractVideoUrl(result?.data?.[0]);
          if (!videoUrl) {
            throw new Error("No video output returned from Wan2.2 Space.");
          }

          return Response.json({ success: true, video: videoUrl });
        } catch (err) {
          console.error("Wan2.2 video generation error:", err);
          const msg =
            err instanceof Error
              ? err.message
              : "Failed to generate video with Wan2.2 Space.";
          return Response.json({ error: msg }, { status: 500 });
        }
      },
    },
  },
});
