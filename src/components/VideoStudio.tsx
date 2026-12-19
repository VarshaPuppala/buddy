"use client";

import React, { useState } from "react";
import {
  Film,
  Sparkles,
  Download,
  Loader2,
  Volume2,
  Subtitles,
  Clapperboard,
  Play,
} from "lucide-react";
import { MediaAsset, VideoScene } from "@/lib/types";
import { renderBuddyTenSecondVideo } from "@/lib/buddyVisualEngine";

interface VideoStudioProps {
  onAssetCreated: (asset: MediaAsset) => void;
  recentVideos: MediaAsset[];
}

const VIDEO_STYLES = [
  { id: "cinematic", label: "Cinematic" },
  { id: "anime", label: "Anime" },
  { id: "minimalist", label: "Minimalist" },
];

const VIDEO_PROMPTS = [
  "Ringed planet rising above a deep space nebula and starry horizon",
  "Rainy neon cyberpunk metropolis with glowing skyline reflections at midnight",
  "Golden sunset over serene ocean waves with shimmering light",
  "Emerald aurora borealis dancing over misty pine forest mountains",
];

export default function VideoStudio({
  onAssetCreated,
  recentVideos,
}: VideoStudioProps) {
  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState("cinematic");
  const [aspectRatio, setAspectRatio] = useState<"16:9" | "9:16">("16:9");
  const [showCaptions, setShowCaptions] = useState(true);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [scenes, setScenes] = useState<VideoScene[]>([]);
  const [videoUrl, setVideoUrl] = useState<string | null>(
    recentVideos[0]?.url?.startsWith("blob:") ? recentVideos[0].url : null
  );
  const [activePrompt, setActivePrompt] = useState<string>(
    recentVideos[0]?.prompt ?? ""
  );
  const [error, setError] = useState<string | null>(null);

  const handleGenerateVideo = async (customPrompt?: string) => {
    const p = (customPrompt ?? prompt).trim();
    if (!p || isGenerating) return;
    if (customPrompt) setPrompt(customPrompt);

    setIsGenerating(true);
    setError(null);
    setProgress(5);
    setProgressLabel("Initializing Buddy local 10-second video renderer...");
    setScenes([]);
    setVideoUrl(null);

    try {
      const rendered = await renderBuddyTenSecondVideo({
        prompt: p,
        style,
        aspectRatio,
        showCaptions,
        includeAmbientAudio: includeAudio,
        onProgress: (pct, label) => {
          setProgress(pct);
          setProgressLabel(label);
        },
      });

      setScenes(rendered.scenes);
      setVideoUrl(rendered.blobUrl);
      setActivePrompt(p);

      const asset: MediaAsset = {
        id: crypto.randomUUID(),
        type: "video",
        prompt: p,
        url: rendered.blobUrl,
        thumbnailUrl: rendered.thumbnailUrl,
        style,
        aspectRatio,
        durationSeconds: 10,
        scenes: rendered.scenes,
        createdAt: new Date().toISOString(),
      };
      onAssetCreated(asset);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Local 10-second video generation failed. Please try again."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownload = () => {
    if (!videoUrl) return;
    const a = document.createElement("a");
    a.href = videoUrl;
    a.download = `buddy-10s-video-${Date.now()}.webm`;
    a.click();
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto px-5 py-6 sm:px-8">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 via-indigo-500 to-purple-500 shadow-lg shadow-indigo-500/25">
              <Film className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">
                Buddy 10-Second Video Creator
              </h2>
              <p className="text-xs text-slate-400">
                100% self-owned on-device 30fps HD video synthesis with live motion, captions & ambient audio
              </p>
            </div>
          </div>
          <span className="rounded-full border border-sky-400/25 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
            10.0s HD • 30fps • Zero External APIs
          </span>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 shadow-xl backdrop-blur-md">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            placeholder="Describe your 10-second animated video... (e.g. 'Neon cyberpunk city in rain', 'Aurora borealis over snowy mountains')"
            className="w-full resize-none rounded-xl border border-white/10 bg-[#0b0e17] p-3.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-400/60 focus:outline-none"
          />

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {VIDEO_STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStyle(s.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    style === s.id
                      ? "bg-sky-500 text-white shadow-md shadow-sky-500/25"
                      : "border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]"
                  }`}
                >
                  {s.label}
                </button>
              ))}

              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as "16:9" | "9:16")}
                className="rounded-lg border border-white/10 bg-[#0d111b] px-3 py-1.5 text-xs text-slate-200 focus:border-sky-400 focus:outline-none"
              >
                <option value="16:9">16:9 Widescreen HD</option>
                <option value="9:16">9:16 Vertical Shorts</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowCaptions((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  showCaptions
                    ? "border-indigo-400/40 bg-indigo-500/15 text-indigo-200"
                    : "border-white/10 bg-white/[0.03] text-slate-400"
                }`}
              >
                <Subtitles className="h-3.5 w-3.5" />
                Captions
              </button>

              <button
                type="button"
                onClick={() => setIncludeAudio((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  includeAudio
                    ? "border-cyan-400/40 bg-cyan-500/15 text-cyan-200"
                    : "border-white/10 bg-white/[0.03] text-slate-400"
                }`}
              >
                <Volume2 className="h-3.5 w-3.5" />
                Ambient Score
              </button>

              <button
                type="button"
                onClick={() => handleGenerateVideo()}
                disabled={!prompt.trim() || isGenerating}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 via-indigo-500 to-purple-500 px-5 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:brightness-110 disabled:opacity-45"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Rendering 10s...
                  </>
                ) : (
                  <>
                    <Clapperboard className="h-4 w-4" />
                    Generate 10s Video
                  </>
                )}
              </button>
            </div>
          </div>

          {error && (
            <p className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="relative flex min-h-[360px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-[#0b0e17] p-4">
              {isGenerating ? (
                <div className="flex w-full max-w-md flex-col items-center gap-4 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-300">
                    <Sparkles className="h-7 w-7 animate-pulse" />
                  </div>
                  <div className="w-full">
                    <div className="mb-2 flex justify-between text-xs text-slate-300">
                      <span>{progressLabel}</span>
                      <span className="font-mono text-sky-300">{progress}%</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-400 via-indigo-400 to-fuchsia-400 transition-all duration-300"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                  </div>
                  <p className="text-xs text-slate-500">
                    Synthesizing live parallax layers, particles, crossfades & Web Audio score locally
                  </p>
                </div>
              ) : videoUrl ? (
                <div className="w-full space-y-3">
                  <video
                    key={videoUrl}
                    src={videoUrl}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="mx-auto max-h-[460px] w-full rounded-xl border border-white/10 bg-black"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                    <p className="line-clamp-1 flex-1 text-xs text-slate-300">
                      {activePrompt}
                    </p>
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-slate-200"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download 10s Video (.webm)
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 text-center text-slate-500">
                  <Play className="h-10 w-10 text-slate-600" />
                  <p className="text-sm text-slate-300">
                    Your 10-second locally synthesized video plays here
                  </p>
                  <p className="max-w-sm text-xs text-slate-500">
                    4 animated scenes rendered at 30fps directly on your device with zero external servers
                  </p>
                </div>
              )}
            </div>

            {scenes.length > 0 && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Buddy 4-Act Storyboard (4 × 2.5s = 10.0s)
                </h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {scenes.map((scene) => (
                    <div
                      key={scene.index}
                      className="overflow-hidden rounded-xl border border-white/10 bg-[#0b0e17]"
                    >
                      {scene.previewUrl && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={scene.previewUrl}
                          alt={scene.caption}
                          className="aspect-video w-full object-cover"
                        />
                      )}
                      <div className="p-2">
                        <div className="flex items-center justify-between text-[10px] text-sky-300">
                          <span>{scene.title}</span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] text-slate-300">
                          {scene.caption}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                10-Second Video Prompts
              </h3>
              <div className="space-y-2">
                {VIDEO_PROMPTS.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => handleGenerateVideo(idea)}
                    disabled={isGenerating}
                    className="w-full rounded-xl border border-white/8 bg-white/[0.02] p-3 text-left text-xs leading-relaxed text-slate-300 transition hover:border-sky-400/40 hover:bg-white/[0.06] hover:text-white disabled:opacity-45"
                  >
                    {idea}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
