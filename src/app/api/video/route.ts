import { NextRequest, NextResponse } from "next/server";
import { VideoScene } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const MOTIONS: VideoScene["motion"][] = [
  "zoom-in",
  "pan-right",
  "pan-left",
  "zoom-out",
];

function buildFallbackScenes(prompt: string, style: string): VideoScene[] {
  const baseStyle =
    style === "anime"
      ? "high-detail anime cinematography, vibrant atmospheric lighting"
      : style === "3d-render"
      ? "Unreal Engine 5 3D cinematic render, volumetric lighting"
      : "cinematic 4K movie still, dramatic volumetric lighting, shallow depth of field";

  return [
    {
      index: 0,
      visualPrompt: `Establishing wide shot of ${prompt}, ${baseStyle}, golden atmosphere`,
      caption: prompt.slice(0, 68),
      motion: "zoom-in",
    },
    {
      index: 1,
      visualPrompt: `Dynamic medium tracking shot of ${prompt}, rich motion details, ${baseStyle}`,
      caption: "Scene unfolds with vivid motion and atmosphere",
      motion: "pan-right",
    },
    {
      index: 2,
      visualPrompt: `Dramatic close-up detail of ${prompt}, glowing reflections and texture, ${baseStyle}`,
      caption: "Every detail comes alive in cinematic focus",
      motion: "pan-left",
    },
    {
      index: 3,
      visualPrompt: `Epic finale wide panoramic shot of ${prompt}, breathtaking lighting, ${baseStyle}`,
      caption: "A timeless cinematic finale",
      motion: "zoom-out",
    },
  ];
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const prompt = String(body.prompt ?? "").trim();
    const style = String(body.style ?? "cinematic");
    const aspectRatio = body.aspectRatio === "9:16" ? "9:16" : "16:9";

    if (!prompt) {
      return NextResponse.json({ error: "Video prompt is required" }, { status: 400 });
    }

    const width = aspectRatio === "9:16" ? 720 : 1280;
    const height = aspectRatio === "9:16" ? 1280 : 720;
    const baseSeed = Math.floor(Math.random() * 900_000) + 1000;

    let scenes: VideoScene[] = [];

    try {
      const llmRes = await fetch("https://text.pollinations.ai/openai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "openai-fast",
          messages: [
            {
              role: "system",
              content: `You are a film director designing a cohesive 10-second, 4-shot video storyboard (2.5 seconds per shot).
Return ONLY valid JSON: an array of exactly 4 objects, each with:
- "visualPrompt": detailed consistent visual description (under 30 words, matching "${style}" visual style, maintaining consistent subject/world across all 4 shots)
- "caption": short evocative cinematic subtitle (4-10 words)
- "motion": one of "zoom-in", "pan-right", "pan-left", "zoom-out"
No markdown fences, no commentary.`,
            },
            {
              role: "user",
              content: `Create a 4-shot 10-second video storyboard for: ${prompt}`,
            },
          ],
        }),
      });

      if (llmRes.ok) {
        const data = await llmRes.json();
        const raw = String(data?.choices?.[0]?.message?.content ?? "").trim();
        const jsonMatch = raw.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (Array.isArray(parsed) && parsed.length >= 4) {
            scenes = parsed.slice(0, 4).map((item, idx) => ({
              index: idx,
              visualPrompt:
                typeof item?.visualPrompt === "string" && item.visualPrompt.trim()
                  ? item.visualPrompt.trim()
                  : `${prompt}, shot ${idx + 1}, ${style} cinematic still`,
              caption:
                typeof item?.caption === "string" && item.caption.trim()
                  ? item.caption.trim().slice(0, 72)
                  : `Scene ${idx + 1}`,
              motion: MOTIONS.includes(item?.motion)
                ? item.motion
                : MOTIONS[idx % MOTIONS.length],
            }));
          }
        }
      }
    } catch {
      // fallback below
    }

    if (scenes.length !== 4) {
      scenes = buildFallbackScenes(prompt, style);
    }

    const enrichedScenes = scenes.map((scene, idx) => ({
      ...scene,
      imageUrl: `/api/image?prompt=${encodeURIComponent(
        scene.visualPrompt
      )}&w=${width}&h=${height}&seed=${baseSeed + idx}`,
    }));

    return NextResponse.json({
      prompt,
      style,
      aspectRatio,
      durationSeconds: 10,
      width,
      height,
      scenes: enrichedScenes,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to plan video storyboard" },
      { status: 500 }
    );
  }
}
