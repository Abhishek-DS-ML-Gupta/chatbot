# MORTAGI — Unified AI Chat, Vision, Docs & Image Workspace

A modern, ChatGPT-style full-stack AI workspace built with **TanStack Start**, **Nitro**, **React 19**, **Tailwind CSS v4**, **Groq AI**, **Hugging Face ZeroGPU Spaces**, **Cloudflare Workers AI**, and **Supabase**.

Mortagi brings conversational AI, document & image Q&A, and multi-model image generation together inside a **single unified chat window**.

---

## 🌟 Features

- 💬 **ChatGPT-Style Single-Window Workspace (`/dashboard`):**
  - Left sidebar with **New chat**, date-grouped conversation history (`Today`, `Yesterday`, `Previous 7 days`, etc.) stored privately in browser `localStorage`, and a live **User Profile Card**.
  - Animated `mortagi.svg` bot avatar, glassmorphic header bar, and Account Settings (`/account`) with Google/Email provider details.
- ⚡ **Ultra-Fast Streaming & Typewriter Animation:**
  - Powered by Groq (`openai/gpt-oss-120b`) via the Vercel AI SDK (`@ai-sdk/openai`, `@ai-sdk/react`).
  - Smooth word/block reveal animation with a circular streaming caret (`Streamdown` `isAnimating`, `animated`, `caret="circle"`).
- 📎 **Upload Any File, Document, Screenshot, or Image (`+` Menu & Drag-and-Drop):**
  - **Images:** Visual inspection on the server via Cloudflare Workers AI (`@cf/meta/llama-3.2-11b-vision-instruct`) passed directly to Groq for accurate Q&A.
  - **PDFs (`.pdf`):** Full multi-page text extraction using `unpdf` (with compressed stream fallback).
  - **Word Documents (`.docx`):** Full text extraction using `mammoth`.
  - **Code & Text Files:** `.txt`, `.md`, `.csv`, `.json`, `.ts`, `.tsx`, `.js`, `.py`, `.sql`, `.html`, `.css`, `.yaml`, etc.
- 🎤 **Voice Input (Speech-to-Text):**
  - Built-in microphone button in the chat composer records browser audio and transcribes it server-side via Groq Whisper (`whisper-large-v3-turbo`, `groq-sdk`) at `/api/transcribe`, appending the transcript directly into the prompt box.
- 🔌 **Custom MCP (Model Context Protocol) Tools:**
  - Connect remote HTTP/SSE (e.g., Exa, Context7) or local Stdio MCP servers with optional Bearer token / custom headers, test connections (`/api/mcp/test`), and toggle servers on/off.
  - Enabled MCP tools are automatically wired into Groq tool calling with live status pills (`Calling MCP tool…`, `Used MCP tool: …`).
- 🎨 **Inline Image Generation, Editing & Progressive Reveal:**
  - Switch between **Chat** and **Image** modes directly from the inline dropdown in the chat sender field (plus standalone `/images` studio).
  - Supports **image-to-image editing** (`Qwen Image 2.1` `/edit_image`) when an image is attached in Image mode.
  - **Models:**
    - **Qwen Image 2.1** (`AbhishekGGG/qwen-image-2-1` on Hugging Face ZeroGPU — default)
    - **Dreamshaper 8** (`AbhishekGGG/Lykon-dreamshaper-8` on Hugging Face ZeroGPU)
    - **Flux Schnell** (`@cf/black-forest-labs/flux-1-schnell` via Cloudflare Workers AI)
  - Multi-aspect ratio support (`16:9`, `1:1`, `9:16`), frosted shimmer skeleton while generating, top-to-bottom progressive unblur reveal, and 1-click download.
- 🔐 **Authentication & Profiles:**
  - Supabase Auth with Email/Password and Google OAuth 2.0.
  - Server-side utilities powered by `@supabase/server` and `@supabase/supabase-js`.

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| **Framework** | [TanStack Start](https://tanstack.com/start) (Full-stack React + SSR + Server Routes) |
| **Server / Bundler** | [Nitro](https://nitro.build/) & Vite 8 |
| **Language** | TypeScript |
| **UI & Styling** | Tailwind CSS v4, Radix UI, Lucide Icons, AI Elements (`src/components/ai-elements/`) |
| **Chat Streaming** | Groq AI (`openai/gpt-oss-120b`), Vercel AI SDK, Streamdown |
| **Speech-to-Text** | Groq Whisper (`whisper-large-v3-turbo`) via `groq-sdk` (`/api/transcribe`) |
| **MCP Integration** | `@modelcontextprotocol/sdk` (Streamable HTTP, SSE, Stdio) |
| **Document Parsing** | `unpdf` (PDF), `mammoth` (DOCX), Node `zlib` |
| **Vision & Image AI** | `@gradio/client` (Hugging Face Spaces), Cloudflare Workers AI (`@cf/meta/llama-3.2-11b-vision-instruct`, `@cf/black-forest-labs/flux-1-schnell`) |
| **Auth & Storage** | Supabase Auth & Profiles (`@supabase/supabase-js`, `@supabase/server`), browser `localStorage` threads |

---

## 📁 Project Structure

```text
├── drizzle/
│   └── migrations/           # SQL migration files
├── public/                   # Static assets (favicon.png, robots.txt)
├── src/
│   ├── assets/
│   │   └── mortagi.svg       # Animated Mortagi bot icon
│   ├── components/
│   │   ├── ai-elements/      # PromptInput, Conversation, Message, Shimmer primitives
│   │   ├── chat/
│   │   │   ├── chat-shell.tsx    # Sidebar + Header + ChatWindow layout
│   │   │   ├── chat-window.tsx   # Unified Chat/Image composer, attachments, animations
│   │   │   └── thread-sidebar.tsx# Thread history + bottom user profile card
│   │   └── ui/               # Radix UI + Tailwind primitives
│   ├── integrations/
│   │   └── supabase/         # Browser client, server admin client, auth middleware
│   ├── lib/
│   │   ├── chat/responses.ts # Groq streaming helper, MCP tool loop & system prompt
│   │   ├── mcp/              # McpManager, localStorage store, and MCP server types
│   │   ├── auth-context.tsx  # Supabase auth session provider
│   │   ├── profile.ts        # Profile loader
│   │   └── threads.ts        # Browser localStorage thread & message store
│   ├── routes/
│   │   ├── _authenticated/
│   │   │   ├── dashboard.tsx # Main ChatGPT-style single-window workspace
│   │   │   ├── account.tsx   # User profile card & sign-out page
│   │   │   └── route.tsx     # Auth guard
│   │   ├── api/
│   │   │   ├── mcp/test.ts   # Custom MCP server connection test endpoint
│   │   │   ├── chat.ts       # Groq chat + PDF/DOCX/file/vision extraction endpoint
│   │   │   ├── images.ts     # Hugging Face Gradio & Cloudflare image generation/editing endpoint
│   │   │   └── transcribe.ts # Groq Whisper speech-to-text endpoint
│   │   ├── auth.tsx          # Email & Google OAuth sign-in/sign-up page
│   │   ├── chat.$threadId.tsx# Direct thread route
│   │   ├── images.tsx        # Standalone Image Studio route
│   │   ├── index.tsx         # Splash redirect (/dashboard or /auth)
│   │   └── __root.tsx        # Root HTML shell, chunk auto-reload & providers
│   └── styles.css            # Shiny pearl-white theme, custom font & reveal animations
├── supabase/
│   ├── schema.sql            # PostgreSQL schema, triggers, RLS policies & storage bucket
│   └── config.toml           # Supabase project config
├── vite.config.ts            # Vite + TanStack Start + Nitro configuration
├── .env.example              # Environment variable template
└── package.json              # Scripts and dependencies
```

---

## 🚀 Local Development Setup

### 1. Prerequisites
- **Bun** (v1.2+) or **Node.js** (v20+)
- Accounts / API keys for:
  - [Groq Console](https://console.groq.com) (`GROQ_API_KEY`)
  - [Supabase](https://supabase.com) (URL, Publishable & Secret keys)
  - [Hugging Face](https://huggingface.co) (`HUGGINGFACE_API_KEY` for Spaces)
  - [Cloudflare](https://dash.cloudflare.com) (`CLOUDFLARE_API_KEY` & `CLOUDFLARE_ACCOUNT_ID` for Vision Q&A and Flux Schnell)

### 2. Clone & Install

```bash
git clone https://github.com/Abhishek-DS-ML-Gupta/chatbot.git
cd chatbot
bun install
```

### 3. Configure `.env`

Copy `.env.example` to `.env` and fill in your credentials:

```bash
cp .env.example .env
```

```env
# Groq AI (Chat)
GROQ_API_KEY="gsk_xxxxxxxxxxxxxxxxxxxxxxxx"
GROQ_MODEL="openai/gpt-oss-120b"

# Supabase (Auth & Profiles)
SUPABASE_PROJECT_ID="your_project_id"
SUPABASE_URL="https://your-project-id.supabase.co"
SUPABASE_PUBLISHABLE_KEY="sb_publishable_xxxxxxxx"
SUPABASE_SECRET_KEY="sb_secret_xxxxxxxx"
SUPABASE_SERVICE_ROLE_KEY="sb_secret_xxxxxxxx"
SUPABASE_JWKS_URL="https://your-project-id.supabase.co/auth/v1/.well-known/jwks.json"

VITE_SUPABASE_PROJECT_ID="your_project_id"
VITE_SUPABASE_URL="https://your-project-id.supabase.co"
VITE_SUPABASE_PUBLISHABLE_KEY="sb_publishable_xxxxxxxx"

# Hugging Face Spaces (Image Generation)
HUGGINGFACE_SPACE="AbhishekGGG/Lykon-dreamshaper-8"
HUGGINGFACE_API_KEY="hf_xxxxxxxxxxxxxxxxxxxxxxxx"

# Cloudflare Workers AI (Vision Q&A & Flux Schnell)
CLOUDFLARE_API_KEY="cfut_xxxxxxxxxxxxxxxxxxxxxxxx"
CLOUDFLARE_ACCOUNT_ID="your_cloudflare_account_id"
CLOUDFLARE_GATEWAY_ID="mortagi"
```

### 4. Initialize Supabase

1. Open your **Supabase Dashboard** &rarr; **SQL Editor** &rarr; **New Query**, paste [`supabase/schema.sql`](./supabase/schema.sql), and click **Run**.
2. Under **Authentication &rarr; URL Configuration**, set:
   - **Site URL:** `http://localhost:3000` (or your production Vercel URL)
   - **Redirect URLs:** `http://localhost:3000/**` and `https://your-domain.vercel.app/**`
3. *(Optional)* Under **Authentication &rarr; Sign In / Providers &rarr; Google**, enable Google OAuth and paste your Google Cloud Client ID & Secret with callback `https://<project-id>.supabase.co/auth/v1/callback`.

### 5. Run Locally

```bash
bun run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## 🚢 Production Deployment (Vercel)

1. Push your code to GitHub:
   ```bash
   git push origin main
   ```
2. Import the repository in [Vercel Dashboard](https://vercel.com/dashboard):
   - **Framework Preset:** `Other`
   - **Build Command:** `vite build`
   - **Output Directory:** `.output`
   - **Install Command:** `bun install`
3. Add all environment variables from `.env` in **Project Settings &rarr; Environment Variables**.
4. Deploy — Nitro automatically outputs the Vercel serverless runtime.

---

## 📦 Available Scripts

| Command | Description |
|---|---|
| `bun run dev` / `npm run dev` | Starts Vite dev server on port `3000` |
| `bun run build` / `npm run build` | Builds client bundle and Nitro server output (`.output`) |
| `bun run preview` | Previews the production build locally |
| `bun run lint` | Runs ESLint across the repository |
| `bun run test` | Runs Vitest unit tests |

---

## 📄 License

MIT License
