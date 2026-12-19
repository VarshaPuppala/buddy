# Buddy — Free Multimodal AI Assistant, Astra Voice, Image & 10s Video Studio

**Buddy** is an open-source, 100% free personal AI studio inspired by **Claude**, **Google Gemini**, and **ChatGPT Astra** — built with Next.js App Router, Tailwind CSS, React Markdown, Web Speech API, HTML5 Canvas/MediaRecorder HD video synthesis, and optional Supabase Cloud Sync.

## Key Capabilities (100% Free — No Paid Tiers Required)

- **Omni AI Chat & Domain Personas**: Switch seamlessly between **Buddy Omni**, **Master Teacher**, **Master Writer**, **Senior Engineer**, and **Deep Analyst** with rich Markdown tables, copyable syntax-highlighted code blocks, voice dictation, and Read Aloud playback.
- **Astra Live Voice Mode**: Full-screen interactive quantum orb with two-way hands-free voice conversation (Web Speech API microphone listening + natural spoken voice replies with continuous turn-taking).
- **Free AI Image Studio**: Prompt-to-image generation with AI Prompt Enhancer, 6 visual styles (Photorealistic, Cinematic, Anime, 3D Render, Oil Painting, Minimalist), 4 aspect ratios, and instant inline `/image <prompt>` chat generation.
- **Free 10-Second HD AI Video Studio**: AI Film Director plans a 4-shot cohesive storyboard, generates HD scenes via same-origin proxy, and renders a downloadable **10.0-second 30fps `.webm` video** with smooth Ken Burns camera motion, crossfade transitions, cinematic captions, and an ambient soundtrack — also triggerable right inside chat via `/video <prompt>`.
- **Supabase Auth & Cloud Sync (with Instant Local Fallback)**: Works immediately out of the box using browser storage, and syncs across devices with Postgres + strict Row Level Security (RLS) when Supabase environment variables are configured.

## Free AI Providers Supported

1. **Zero-Key Default (Pollinations Open AI)** — Works immediately with no API key or signup.
2. **Google Gemini 2.5 Flash (Free Tier)** — Optional free key from Google AI Studio.
3. **Groq Llama 3.3 70B (Free Tier)** — Optional free key from Groq Console.
4. **OpenRouter Free Open Models** — Optional free key from OpenRouter.

## Local Development

```bash
npm install
npm run dev
```

## Enabling Supabase Cloud Sync (Optional)

1. Create a free project at [supabase.com](https://supabase.com).
2. Run [`supabase/migrations/20261219000000_init_buddy.sql`](./supabase/migrations/20261219000000_init_buddy.sql) in the Supabase SQL Editor.
3. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) to `.env.local` or your Vercel Project Environment Variables.
