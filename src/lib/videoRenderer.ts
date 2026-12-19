import { VideoScene } from "./types";

export interface VideoRenderOptions {
  scenes: VideoScene[];
  width: number;
  height: number;
  durationSeconds?: number;
  showCaptions?: boolean;
  includeAmbientAudio?: boolean;
  onProgress?: (pct: number, label: string) => void;
}

export interface RenderedVideoResult {
  blobUrl: string;
  blob: Blob;
  thumbnailUrl: string;
  durationSeconds: number;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load scene image: ${url}`));
    img.src = url;
  });
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function drawCoverWithMotion(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  canvasW: number,
  canvasH: number,
  progress: number,
  motion: VideoScene["motion"],
  alpha: number
) {
  const eased = easeInOutSine(Math.min(1, Math.max(0, progress)));
  const imgRatio = img.width / img.height;
  const canvasRatio = canvasW / canvasH;

  let baseW = canvasW;
  let baseH = canvasH;
  if (imgRatio > canvasRatio) {
    baseH = canvasH;
    baseW = canvasH * imgRatio;
  } else {
    baseW = canvasW;
    baseH = canvasW / imgRatio;
  }

  let scale = 1.08;
  let offsetX = 0;
  let offsetY = 0;

  if (motion === "zoom-in") {
    scale = 1.02 + eased * 0.16;
  } else if (motion === "zoom-out") {
    scale = 1.18 - eased * 0.16;
  } else if (motion === "pan-right") {
    scale = 1.14;
    offsetX = (eased - 0.5) * canvasW * 0.09;
  } else if (motion === "pan-left") {
    scale = 1.14;
    offsetX = (0.5 - eased) * canvasW * 0.09;
  }

  const drawW = baseW * scale;
  const drawH = baseH * scale;
  const x = (canvasW - drawW) / 2 + offsetX;
  const y = (canvasH - drawH) / 2 + offsetY;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(img, x, y, drawW, drawH);
  ctx.restore();
}

function createAmbientAudioStream(durationSeconds: number): {
  stream: MediaStream | null;
  stop: () => void;
} {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return { stream: null, stop: () => {} };

    const audioCtx = new AudioCtx();
    const dest = audioCtx.createMediaStreamDestination();
    const masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(0.001, audioCtx.currentTime);
    masterGain.gain.linearRampToValueAtTime(0.09, audioCtx.currentTime + 1.2);
    masterGain.gain.setValueAtTime(0.09, audioCtx.currentTime + durationSeconds - 1.5);
    masterGain.gain.linearRampToValueAtTime(0.001, audioCtx.currentTime + durationSeconds);
    masterGain.connect(dest);

    // Warm cinematic ambient chord (C2, G2, D3, E3)
    const freqs = [130.81, 196.0, 293.66, 329.63];
    const oscs = freqs.map((f, i) => {
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = i % 2 === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(f, audioCtx.currentTime);
      g.gain.setValueAtTime(i === 0 ? 0.4 : 0.2, audioCtx.currentTime);
      osc.connect(g);
      g.connect(masterGain);
      osc.start();
      return osc;
    });

    return {
      stream: dest.stream,
      stop: () => {
        try {
          oscs.forEach((o) => o.stop());
          audioCtx.close();
        } catch {
          // ignore
        }
      },
    };
  } catch {
    return { stream: null, stop: () => {} };
  }
}

export async function renderTenSecondVideo(
  options: VideoRenderOptions
): Promise<RenderedVideoResult> {
  const {
    scenes,
    width,
    height,
    durationSeconds = 10,
    showCaptions = true,
    includeAmbientAudio = true,
    onProgress,
  } = options;

  onProgress?.(10, "Rendering AI keyframes (1/4)...");
  const loadedImages: HTMLImageElement[] = [];

  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    if (!scene.imageUrl) throw new Error("Scene missing imageUrl");
    onProgress?.(
      10 + Math.round(((i + 0.3) / scenes.length) * 45),
      `Generating AI Scene ${i + 1} of ${scenes.length}...`
    );
    const img = await loadImage(scene.imageUrl);
    loadedImages.push(img);
    onProgress?.(
      10 + Math.round(((i + 1) / scenes.length) * 45),
      `Scene ${i + 1} of ${scenes.length} ready`
    );
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  // Capture crisp thumbnail from Scene 1
  drawCoverWithMotion(ctx, loadedImages[0], width, height, 0.2, scenes[0].motion, 1);
  const thumbnailUrl = canvas.toDataURL("image/jpeg", 0.82);

  const fps = 30;
  const videoStream = canvas.captureStream(fps);
  const ambient = includeAmbientAudio
    ? createAmbientAudioStream(durationSeconds)
    : { stream: null, stop: () => {} };

  const tracks = [
    ...videoStream.getVideoTracks(),
    ...(ambient.stream ? ambient.stream.getAudioTracks() : []),
  ];
  const combinedStream = new MediaStream(tracks);

  const mimeCandidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm;codecs=vp9",
    "video/webm",
  ];
  const mimeType =
    mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "video/webm";

  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 3_500_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  // Pre-seed soft floating cinematic dust particles
  const particles = Array.from({ length: 28 }, (_, i) => ({
    x: ((i * 73) % 100) / 100,
    y: ((i * 41) % 100) / 100,
    r: 1.2 + (i % 3) * 0.9,
    vx: ((i % 5) - 2) * 0.008,
    vy: -0.012 - (i % 4) * 0.005,
    alpha: 0.14 + (i % 4) * 0.06,
  }));

  const sceneDuration = durationSeconds / loadedImages.length;
  const transitionDuration = 0.45;

  const donePromise = new Promise<RenderedVideoResult>((resolve, reject) => {
    recorder.onstop = () => {
      ambient.stop();
      const blob = new Blob(chunks, { type: "video/webm" });
      const blobUrl = URL.createObjectURL(blob);
      onProgress?.(100, "10-second HD video ready!");
      resolve({ blobUrl, blob, thumbnailUrl, durationSeconds });
    };
    recorder.onerror = (e) => {
      ambient.stop();
      reject(e);
    };
  });

  onProgress?.(58, "Encoding 10-second HD video with motion & transitions...");
  recorder.start(250);

  const startTime = performance.now();
  const totalMs = durationSeconds * 1000;

  const renderFrame = (now: number) => {
    const elapsedMs = now - startTime;
    const elapsedSec = Math.min(durationSeconds, elapsedMs / 1000);
    const sceneIndex = Math.min(
      loadedImages.length - 1,
      Math.floor(elapsedSec / sceneDuration)
    );
    const sceneLocalSec = elapsedSec - sceneIndex * sceneDuration;
    const sceneProgress = Math.min(1, sceneLocalSec / sceneDuration);

    ctx.fillStyle = "#060812";
    ctx.fillRect(0, 0, width, height);

    drawCoverWithMotion(
      ctx,
      loadedImages[sceneIndex],
      width,
      height,
      sceneProgress,
      scenes[sceneIndex].motion,
      1
    );

    // Smooth crossfade to next scene near scene boundary
    const remainingInScene = sceneDuration - sceneLocalSec;
    if (remainingInScene < transitionDuration && sceneIndex < loadedImages.length - 1) {
      const fadeAlpha = 1 - remainingInScene / transitionDuration;
      drawCoverWithMotion(
        ctx,
        loadedImages[sceneIndex + 1],
        width,
        height,
        0,
        scenes[sceneIndex + 1].motion,
        easeInOutSine(fadeAlpha)
      );
    }

    // Floating light particles
    ctx.save();
    for (const p of particles) {
      const px = (((p.x + elapsedSec * p.vx) % 1) + 1) % 1;
      const py = (((p.y + elapsedSec * p.vy) % 1) + 1) % 1;
      ctx.beginPath();
      ctx.arc(px * width, py * height, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255, 255, 255, ${p.alpha})`;
      ctx.fill();
    }
    ctx.restore();

    // Cinematic vignette + bottom gradient
    const grad = ctx.createLinearGradient(0, height * 0.55, 0, height);
    grad.addColorStop(0, "rgba(4, 7, 18, 0)");
    grad.addColorStop(1, "rgba(4, 7, 18, 0.78)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, height * 0.55, width, height * 0.45);

    // Captions
    if (showCaptions && scenes[sceneIndex]?.caption) {
      const caption = scenes[sceneIndex].caption;
      const fontSize = Math.round(Math.min(width, height) * 0.042);
      ctx.save();
      ctx.font = `600 ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.shadowColor = "rgba(0,0,0,0.85)";
      ctx.shadowBlur = 12;
      ctx.fillStyle = "rgba(248, 250, 252, 0.96)";
      ctx.fillText(caption, width / 2, height - Math.round(height * 0.065), width * 0.86);
      ctx.restore();
    }

    // Subtle glowing timeline progress bar
    const progressPct = elapsedSec / durationSeconds;
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(0, height - 5, width, 5);
    const barGrad = ctx.createLinearGradient(0, 0, width, 0);
    barGrad.addColorStop(0, "#38bdf8");
    barGrad.addColorStop(0.5, "#818cf8");
    barGrad.addColorStop(1, "#e879f9");
    ctx.fillStyle = barGrad;
    ctx.fillRect(0, height - 5, width * progressPct, 5);

    // Update UI progress
    const uiPct = 58 + Math.round(progressPct * 40);
    onProgress?.(
      Math.min(98, uiPct),
      `Encoding 10s HD Video (${elapsedSec.toFixed(1)}s / ${durationSeconds}.0s)...`
    );

    if (elapsedMs < totalMs) {
      requestAnimationFrame(renderFrame);
    } else {
      recorder.stop();
    }
  };

  requestAnimationFrame(renderFrame);
  return donePromise;
}
