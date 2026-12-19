import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const STYLE_MODIFIERS: Record<string, string> = {
  photorealistic:
    "ultra-detailed photorealistic photography, natural cinematic lighting, 8k, sharp focus, depth of field",
  cinematic:
    "cinematic movie still, dramatic volumetric lighting, anamorphic lens, rich color grading, epic composition",
  anime:
    "high-detail modern anime key visual, Studio Ghibli and Makoto Shinkai inspired lighting, crisp linework, vibrant atmosphere",
  "3d-render":
    "octane 3D render, stylized Pixar and Unreal Engine 5 aesthetic, soft global illumination, glossy textures, studio lighting",
  "oil-painting":
    "masterpiece classical oil painting on canvas, expressive brushwork, dramatic chiaroscuro, museum quality",
  minimalist:
    "clean minimalist vector illustration, modern editorial graphic design, balanced negative space, crisp geometric aesthetic",
};

const ASPECT_DIMS: Record<string, { width: number; height: number }> = {
  "1:1": { width: 1024, height: 1024 },
  "16:9": { width: 1280, height: 720 },
  "9:16": { width: 720, height: 1280 },
  "4:3": { width: 1024, height: 768 },
};

async function enhancePromptFree(prompt: string, style: string): Promise<string> {
  try {
    const res = await fetch("https://text.pollinations.ai/openai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "openai-fast",
        messages: [
          {
            role: "system",
            content:
              "Rewrite the user's image prompt into a single vivid, detailed visual generation prompt under 45 words. No quotes, no markdown, no preamble.",
          },
          {
            role: "user",
            content: `Prompt: ${prompt}\nStyle: ${style}`,
          },
        ],
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const enhanced = data?.choices?.[0]?.message?.content?.trim();
      if (enhanced && enhanced.length > 8 && enhanced.length < 400) {
        return enhanced.replace(/^["']|["']$/g, "");
      }
    }
  } catch {
    // fall back gracefully to original prompt
  }
  const modifier = STYLE_MODIFIERS[style] || STYLE_MODIFIERS.photorealistic;
  return `${prompt}, ${modifier}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const prompt = String(body.prompt ?? "").trim();
    const style = String(body.style ?? "photorealistic");
    const aspectRatio = String(body.aspectRatio ?? "1:1");
    const enhance = Boolean(body.enhance);

    if (!prompt) {
      return NextResponse.json({ error: "Prompt is required" }, { status: 400 });
    }

    const dims = ASPECT_DIMS[aspectRatio] ?? ASPECT_DIMS["1:1"];
    const seed = Math.floor(Math.random() * 1_000_000);
    const modifier = STYLE_MODIFIERS[style] ?? "";
    const finalPrompt = enhance
      ? await enhancePromptFree(prompt, style)
      : modifier
      ? `${prompt}, ${modifier}`
      : prompt;

    const proxyUrl = `/api/image?prompt=${encodeURIComponent(
      finalPrompt
    )}&w=${dims.width}&h=${dims.height}&seed=${seed}`;

    return NextResponse.json({
      url: proxyUrl,
      prompt,
      enhancedPrompt: finalPrompt,
      width: dims.width,
      height: dims.height,
      aspectRatio,
      style,
      seed,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Image request failed" },
      { status: 500 }
    );
  }
}

// Same-origin image proxy: avoids canvas CORS tainting for 10s video rendering & clean downloads
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const prompt = searchParams.get("prompt")?.trim();
  const w = Math.min(1280, Math.max(256, Number(searchParams.get("w") || 1024)));
  const h = Math.min(1280, Math.max(256, Number(searchParams.get("h") || 1024)));
  const seed = searchParams.get("seed") || "42";

  if (!prompt) {
    return NextResponse.json({ error: "Missing prompt parameter" }, { status: 400 });
  }

  const upstream = `https://image.pollinations.ai/prompt/${encodeURIComponent(
    prompt
  )}?width=${w}&height=${h}&seed=${encodeURIComponent(seed)}&nologo=true`;

  try {
    const res = await fetch(upstream, {
      headers: {
        "User-Agent": "Buddy-AI-Studio/1.0",
        Accept: "image/*",
      },
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `Free image engine returned status ${res.status}` },
        { status: 502 }
      );
    }

    const buffer = await res.arrayBuffer();
    const contentType = res.headers.get("content-type") || "image/jpeg";

    return new Response(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch generated image" },
      { status: 502 }
    );
  }
}
