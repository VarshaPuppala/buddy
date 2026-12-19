# Buddy — Independent On-Device Personal AI Assistant, Voice, Image & 10s Video Studio

**Buddy** is a 100% self-contained, independent personal AI web application with **zero third-party AI APIs, zero subscriptions, and zero external SaaS keys required**.

## Core Capabilities (100% Self-Owned)

- **On-Device Open-Source Neural LLM (`@mlc-ai/web-llm`)**: Runs open-source neural models (`SmolLM2-360M`, `Llama-3.2-1B`, `Qwen2.5-1.5B`, `Llama-3.2-3B`, `Qwen2.5-3B`) directly on your own browser GPU via WebGPU — cached locally for private, offline-capable streaming chat across **Buddy**, **Buddy Tutor**, **Buddy Writer**, **Buddy Coder**, and **Buddy Analyst** modes.
- **Optional Self-Hosted Local Server Mode**: Point Buddy to your own local `Ollama` / `llama.cpp` server (`http://localhost:11434/v1/chat/completions`) and optional local Stable Diffusion WebUI (`http://127.0.0.1:7860`) — still 100% owned by you with zero third parties.
- **Buddy Live Voice**: Two-way hands-free spoken conversation powered by your device's local Web Speech API + on-device neural brain, featuring an interactive animated Voice Orb and auto-listen turn-taking.
- **Buddy Image Creator**: Instant on-device generative visual engine with 6 styles, 4 aspect ratios, and inline `/image <prompt>` support right inside chat.
- **Buddy 10-Second HD Video Creator**: Real-time 30fps on-device video synthesis rendering 4 animated scenes with live parallax motion, particles, crossfades, captions, and Web Audio ambient soundtrack into a downloadable `.webm` file (also triggerable via `/video <prompt>`).
- **Supabase Auth & Cloud Sync (Optional)**: Works out-of-the-box with local browser storage; connect your own Supabase Postgres project using [`supabase/migrations/20261219000000_init_buddy.sql`](./supabase/migrations/20261219000000_init_buddy.sql) to sync chats and vault creations across devices.

## Local Development

```bash
npm install
npm run dev
```
