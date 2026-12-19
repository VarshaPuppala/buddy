import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const hasServerKey = Boolean(
    process.env.GROQ_API_KEY ||
      process.env.GEMINI_API_KEY ||
      process.env.OPENAI_API_KEY
  );
  return NextResponse.json({
    status: "healthy",
    service: "Buddy Voice Assistant",
    engine: hasServerKey ? "configured" : "free-default",
    tools: "weather+photos+web+reminders",
  });
}
