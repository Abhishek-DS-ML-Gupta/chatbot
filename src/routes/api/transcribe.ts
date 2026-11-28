import { createFileRoute } from "@tanstack/react-router";
import Groq, { toFile } from "groq-sdk";

export const Route = createFileRoute("/api/transcribe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apiKey = process.env["GROQ_API_KEY"];
        if (!apiKey) {
          return Response.json(
            { error: "GROQ_API_KEY is not configured in .env" },
            { status: 500 },
          );
        }

        let formData: FormData;
        try {
          formData = await request.formData();
        } catch {
          return Response.json({ error: "Expected multipart/form-data body" }, { status: 400 });
        }

        const audioEntry = formData.get("file");
        if (!(audioEntry instanceof File) || audioEntry.size === 0) {
          return Response.json({ error: "A non-empty audio file is required" }, { status: 400 });
        }

        try {
          const groq = new Groq({ apiKey });
          const buffer = Buffer.from(await audioEntry.arrayBuffer());
          const fileName = audioEntry.name || "audio.webm";
          const fileType = audioEntry.type || "audio/webm";

          const transcription = await groq.audio.transcriptions.create({
            file: await toFile(buffer, fileName, { type: fileType }),
            model: "whisper-large-v3-turbo",
            temperature: 0,
            response_format: "verbose_json",
          });

          return Response.json({ text: transcription.text?.trim() ?? "" });
        } catch (error) {
          const message = error instanceof Error ? error.message : "Audio transcription failed.";
          return Response.json({ error: message }, { status: 500 });
        }
      },
    },
  },
});
