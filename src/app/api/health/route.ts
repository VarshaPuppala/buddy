import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);
  const hasGroq = Boolean(process.env.GROQ_API_KEY);
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY);
  const configured = hasGemini || hasGroq || hasOpenAI;

  return NextResponse.json({
    status: "healthy",
    service: "Buddy Voice Assistant",
    configured,
    model: hasGemini
      ? process.env.GEMINI_MODEL || "gemini-2.5-flash-lite"
      : hasGroq
      ? "llama-3.3-70b-versatile"
      : hasOpenAI
      ? "gpt-4o-mini"
      : "not-configured",
    tools: "weather+photos+web+reminders",
  });
}
