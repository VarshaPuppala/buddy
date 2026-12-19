import { VideoScene } from "./types";

type Biome =
  | "space"
  | "cybercity"
  | "ocean"
  | "mountains"
  | "forest"
  | "desert"
  | "aurora"
  | "abstract";

type TimeOfDay = "dawn" | "sunset" | "night" | "neon" | "day" | "golden";

interface ScenePalette {
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  glow: string;
  accent: string;
  accent2: string;
  ground1: string;
  ground2: string;
  particle: string;
}

interface ParsedPrompt {
  seed: number;
  biome: Biome;
  timeOfDay: TimeOfDay;
  palette: ScenePalette;
  hasWater: boolean;
  hasRain: boolean;
  hasStars: boolean;
  hasRings: boolean;
  subjectLabel: string;
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function analyzePrompt(prompt: string, style: string, seedOffset = 0): ParsedPrompt {
  const lower = prompt.toLowerCase();
  const seed = hashString(`${prompt}|${style}|${seedOffset}`);

  let biome: Biome = "aurora";
  if (/space|galaxy|planet|moon|mars|saturn|astronaut|cosmos|nebula|starship|spaceship|orbit/.test(lower)) {
    biome = "space";
  } else if (/cyber|neon|city|tokyo|street|hypercar|car|future|skyscraper|metropolis|robot/.test(lower)) {
    biome = "cybercity";
  } else if (/ocean|sea|beach|whale|underwater|wave|island|water|lake|river|ship/.test(lower)) {
    biome = "ocean";
  } else if (/forest|tree|jungle|garden|cherry|blossom|flower|temple|woods|nature/.test(lower)) {
    biome = "forest";
  } else if (/mountain|peak|snow|himalaya|volcano|dragon|cliff|valley|alps|castle/.test(lower)) {
    biome = "mountains";
  } else if (/desert|dune|pyramid|sand|sahara|canyon|oasis/.test(lower)) {
    biome = "desert";
  } else if (/abstract|crystal|portal|geometric|minimal|energy|dream|music|wave/.test(lower)) {
    biome = "abstract";
  }

  let timeOfDay: TimeOfDay = "night";
  if (/sunrise|dawn|morning/.test(lower)) timeOfDay = "dawn";
  else if (/sunset|dusk|twilight|golden/.test(lower)) timeOfDay = "sunset";
  else if (/neon|cyber|midnight|club|rain/.test(lower)) timeOfDay = "neon";
  else if (/day|sunny|bright|meadow|sky/.test(lower)) timeOfDay = "day";
  else if (/gold|fire|lava|warm|desert|autumn/.test(lower)) timeOfDay = "golden";

  const palettes: Record<TimeOfDay, ScenePalette> = {
    dawn: {
      skyTop: "#131b3a",
      skyMid: "#7c3b68",
      skyBottom: "#f59e6c",
      glow: "#fde68a",
      accent: "#f472b6",
      accent2: "#38bdf8",
      ground1: "#1e1b33",
      ground2: "#0f1021",
      particle: "rgba(254, 215, 170, 0.7)",
    },
    sunset: {
      skyTop: "#140c2e",
      skyMid: "#9d174d",
      skyBottom: "#fb923c",
      glow: "#fed7aa",
      accent: "#f43f5e",
      accent2: "#c084fc",
      ground1: "#231232",
      ground2: "#10081a",
      particle: "rgba(253, 186, 116, 0.72)",
    },
    night: {
      skyTop: "#040714",
      skyMid: "#0f1c3f",
      skyBottom: "#1e3a6d",
      glow: "#7dd3fc",
      accent: "#38bdf8",
      accent2: "#a855f7",
      ground1: "#0c1428",
      ground2: "#050914",
      particle: "rgba(186, 230, 253, 0.8)",
    },
    neon: {
      skyTop: "#060414",
      skyMid: "#1e1145",
      skyBottom: "#3b1154",
      glow: "#22d3ee",
      accent: "#f43f5e",
      accent2: "#22d3ee",
      ground1: "#110a24",
      ground2: "#060410",
      particle: "rgba(34, 211, 238, 0.78)",
    },
    day: {
      skyTop: "#0c4a6e",
      skyMid: "#0284c7",
      skyBottom: "#bae6fd",
      glow: "#fef9c3",
      accent: "#34d399",
      accent2: "#38bdf8",
      ground1: "#134e4a",
      ground2: "#062c2b",
      particle: "rgba(255, 255, 255, 0.75)",
    },
    golden: {
      skyTop: "#1f1008",
      skyMid: "#7c2d12",
      skyBottom: "#f59e0b",
      glow: "#fef08a",
      accent: "#fb923c",
      accent2: "#facc15",
      ground1: "#2e1609",
      ground2: "#160a04",
      particle: "rgba(253, 224, 71, 0.78)",
    },
  };

  const palette = { ...palettes[timeOfDay] };
  if (/emerald|green|jade|aurora/.test(lower)) {
    palette.accent = "#34d399";
    palette.glow = "#6ee7b7";
  } else if (/crimson|red|blood|mars|lava/.test(lower)) {
    palette.accent = "#fb7185";
    palette.skyMid = "#6b1529";
  } else if (/purple|violet|amethyst|nebula/.test(lower)) {
    palette.accent = "#c084fc";
    palette.accent2 = "#818cf8";
  }

  return {
    seed,
    biome,
    timeOfDay,
    palette,
    hasWater: biome === "ocean" || /water|lake|river|reflection|mirror|sea/.test(lower),
    hasRain: /rain|storm|cyber|neon/.test(lower),
    hasStars: timeOfDay === "night" || timeOfDay === "neon" || biome === "space" || biome === "aurora",
    hasRings: /saturn|ring|planet|cosmos|alien/.test(lower),
    subjectLabel: prompt.trim().slice(0, 72),
  };
}

function drawProceduralSceneFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  parsed: ParsedPrompt,
  style: string,
  t: number, // 0..1 animation progress
  motion: VideoScene["motion"]
) {
  const rand = seededRand(parsed.seed);
  const { palette, biome } = parsed;

  // Camera transform
  ctx.save();
  const zoom =
    motion === "zoom-in"
      ? 1 + t * 0.1
      : motion === "zoom-out"
      ? 1.1 - t * 0.1
      : 1.06;
  const panX =
    motion === "pan-right"
      ? (t - 0.5) * width * 0.06
      : motion === "pan-left"
      ? (0.5 - t) * width * 0.06
      : 0;
  ctx.translate(width / 2 + panX, height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-width / 2, -height / 2);

  // 1. Atmospheric Sky Gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
  skyGrad.addColorStop(0, palette.skyTop);
  skyGrad.addColorStop(0.55, palette.skyMid);
  skyGrad.addColorStop(1, palette.skyBottom);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-width * 0.1, -height * 0.1, width * 1.2, height * 1.2);

  // 2. Volumetric Nebulae / Clouds / Aurora ribbons
  for (let i = 0; i < 4; i++) {
    const cx = (rand() * 0.8 + 0.1 + Math.sin(t * Math.PI * 2 + i) * 0.04) * width;
    const cy = (rand() * 0.45 + 0.08) * height;
    const r = (0.22 + rand() * 0.25) * Math.max(width, height);
    const neb = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    const col = i % 2 === 0 ? palette.accent : palette.accent2;
    neb.addColorStop(0, `${col}55`);
    neb.addColorStop(0.5, `${col}1c`);
    neb.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, width, height);
  }

  // 3. Stars & Cosmic Dust
  if (parsed.hasStars) {
    const starCount = biome === "space" ? 180 : 95;
    for (let i = 0; i < starCount; i++) {
      const sx = rand() * width;
      const sy = rand() * height * (biome === "space" ? 0.95 : 0.62);
      const sr = 0.6 + rand() * 1.9;
      const twinkle = 0.4 + 0.6 * Math.abs(Math.sin(t * Math.PI * 4 + i * 0.7));
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${twinkle.toFixed(2)})`;
      ctx.fill();
    }
  }

  // 4. Celestial Body (Sun / Moon / Ringed Planet / Portal)
  const orbX = width * (0.28 + (parsed.seed % 45) / 100) + Math.sin(t * Math.PI) * 14;
  const orbY = height * (biome === "space" ? 0.38 : 0.34) - t * 10;
  const orbR = Math.min(width, height) * (biome === "space" ? 0.18 : 0.12);

  // Halo
  const halo = ctx.createRadialGradient(orbX, orbY, orbR * 0.4, orbX, orbY, orbR * 3.1);
  halo.addColorStop(0, `${palette.glow}aa`);
  halo.addColorStop(0.45, `${palette.accent}35`);
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbR * 3.1, 0, Math.PI * 2);
  ctx.fill();

  // Core Sphere
  const sphereGrad = ctx.createRadialGradient(
    orbX - orbR * 0.3,
    orbY - orbR * 0.3,
    orbR * 0.1,
    orbX,
    orbY,
    orbR
  );
  sphereGrad.addColorStop(0, "#ffffff");
  sphereGrad.addColorStop(0.45, palette.glow);
  sphereGrad.addColorStop(1, palette.accent);
  ctx.fillStyle = sphereGrad;
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbR, 0, Math.PI * 2);
  ctx.fill();

  if (parsed.hasRings || biome === "space") {
    ctx.save();
    ctx.translate(orbX, orbY);
    ctx.rotate(-0.28 + t * 0.08);
    ctx.strokeStyle = `${palette.glow}88`;
    ctx.lineWidth = Math.max(2, orbR * 0.08);
    ctx.beginPath();
    ctx.ellipse(0, 0, orbR * 1.9, orbR * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 5. Aurora Waves (for aurora / abstract / forest / night)
  if (biome === "aurora" || biome === "abstract") {
    for (let wave = 0; wave < 3; wave++) {
      ctx.beginPath();
      const baseY = height * (0.24 + wave * 0.12);
      ctx.moveTo(0, baseY);
      for (let x = 0; x <= width; x += 24) {
        const y =
          baseY +
          Math.sin(x * 0.008 + t * Math.PI * 2 + wave * 1.5) * 48 +
          Math.cos(x * 0.015 - t * Math.PI * 2) * 20;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, baseY + 130);
      ctx.lineTo(0, baseY + 130);
      ctx.closePath();
      const wg = ctx.createLinearGradient(0, baseY - 40, 0, baseY + 130);
      wg.addColorStop(0, `${wave % 2 === 0 ? palette.accent : palette.accent2}66`);
      wg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = wg;
      ctx.fill();
    }
  }

  // 6. Biome Midground & Foreground Silhouettes
  const horizonY = height * 0.68;

  if (biome === "cybercity") {
    // Layered neon skyline
    for (let layer = 0; layer < 2; layer++) {
      const bCount = layer === 0 ? 18 : 13;
      const bw = width / bCount;
      for (let i = 0; i < bCount; i++) {
        const bh = height * (layer === 0 ? 0.18 + rand() * 0.28 : 0.14 + rand() * 0.32);
        const bx = i * bw - (layer === 1 ? t * 22 : t * 8);
        const by = horizonY - bh + layer * 28;
        ctx.fillStyle = layer === 0 ? "#161030" : "#0b071b";
        ctx.fillRect(bx, by, bw * 0.88, bh + height * 0.35);

        // Glowing neon windows
        const winColor = i % 2 === 0 ? palette.accent2 : palette.accent;
        ctx.fillStyle = `${winColor}${layer === 0 ? "55" : "99"}`;
        for (let wy = by + 10; wy < horizonY; wy += 16) {
          for (let wx = bx + 6; wx < bx + bw * 0.78; wx += 12) {
            if (rand() > 0.45) {
              ctx.fillRect(wx, wy, 5, 7);
            }
          }
        }
      }
    }
    // Glowing neon highway reflection
    const roadGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    roadGrad.addColorStop(0, "#120a29");
    roadGrad.addColorStop(1, "#05030d");
    ctx.fillStyle = roadGrad;
    ctx.fillRect(0, horizonY, width, height - horizonY);

    ctx.strokeStyle = `${palette.accent2}88`;
    ctx.lineWidth = 2;
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath();
      ctx.moveTo(width / 2 + i * 18, horizonY);
      ctx.lineTo(width / 2 + i * 150, height);
      ctx.stroke();
    }
  } else if (biome === "ocean") {
    // Distant islands
    ctx.fillStyle = palette.ground1;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    for (let x = 0; x <= width; x += 40) {
      const peak = Math.max(0, Math.sin(x * 0.006 + parsed.seed) * 55);
      ctx.lineTo(x, horizonY - peak);
    }
    ctx.lineTo(width, horizonY);
    ctx.closePath();
    ctx.fill();

    // Shimmering ocean water
    const waterGrad = ctx.createLinearGradient(0, horizonY, 0, height);
    waterGrad.addColorStop(0, palette.skyMid);
    waterGrad.addColorStop(0.5, palette.ground1);
    waterGrad.addColorStop(1, palette.ground2);
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, horizonY, width, height - horizonY);

    // Animated moon/sun water reflections & waves
    for (let row = 0; row < 28; row++) {
      const ry = horizonY + (row / 28) * (height - horizonY);
      const spread = 24 + row * 7;
      const shimmer = Math.sin(t * Math.PI * 4 + row * 0.7) * 14;
      ctx.fillStyle = `${palette.glow}${row < 10 ? "66" : "33"}`;
      ctx.fillRect(orbX - spread / 2 + shimmer, ry, spread, 2.5);
    }
  } else if (biome === "abstract") {
    // Floating luminous crystalline geometry
    for (let i = 0; i < 9; i++) {
      const angle = (i / 9) * Math.PI * 2 + t * Math.PI * 0.5;
      const dist = Math.min(width, height) * (0.15 + (i % 3) * 0.09);
      const px = width / 2 + Math.cos(angle) * dist;
      const py = height * 0.52 + Math.sin(angle) * dist * 0.6;
      const size = 26 + (i % 4) * 18;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(angle + t * 0.8);
      ctx.fillStyle = i % 2 === 0 ? `${palette.accent}44` : `${palette.accent2}44`;
      ctx.strokeStyle = `${palette.glow}aa`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size * 0.75, 0);
      ctx.lineTo(0, size);
      ctx.lineTo(-size * 0.75, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // Layered Parallax Mountains / Dunes / Forest Hills
    const layers = biome === "space" ? 2 : 3;
    for (let l = 0; l < layers; l++) {
      const base = height * (0.58 + l * 0.11);
      const amp = height * (0.14 - l * 0.025);
      const freq = 0.004 + l * 0.0025;
      const shift = t * (l + 1) * 18;
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let x = 0; x <= width; x += 20) {
        const ridge =
          Math.sin((x + shift) * freq + l * 2.1 + parsed.seed) * amp * 0.65 +
          Math.cos((x + shift) * freq * 2.1 - l) * amp * 0.35;
        ctx.lineTo(x, base - Math.abs(ridge));
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fillStyle =
        l === 0 ? `${palette.skyMid}cc` : l === 1 ? palette.ground1 : palette.ground2;
      ctx.fill();
    }

    // Forest silhouettes on foreground ridge
    if (biome === "forest") {
      ctx.fillStyle = palette.ground2;
      for (let i = 0; i < 36; i++) {
        const tx = (i / 35) * width;
        const th = 35 + rand() * 70;
        const ty = height * 0.84;
        ctx.beginPath();
        ctx.moveTo(tx, ty - th);
        ctx.lineTo(tx - th * 0.28, ty + 20);
        ctx.lineTo(tx + th * 0.28, ty + 20);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // 7. Animated Atmospheric Particles (embers / sakura / rain / fireflies)
  const particleCount = parsed.hasRain ? 70 : 42;
  for (let i = 0; i < particleCount; i++) {
    const px = ((rand() + t * (parsed.hasRain ? -0.15 : 0.08)) % 1 + 1) % 1 * width;
    const py =
      ((rand() + t * (parsed.hasRain ? 0.9 : -0.22)) % 1 + 1) % 1 * height;
    if (parsed.hasRain) {
      ctx.strokeStyle = `${palette.accent2}66`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - 4, py + 16);
      ctx.stroke();
    } else {
      const r = 1.2 + rand() * 2.6;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = palette.particle;
      ctx.fill();
    }
  }

  // 8. Style Grading & Cinematic Vignette
  if (style === "minimalist") {
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, width - 48, height - 48);
  } else if (style === "anime") {
    // Crisp sunlit bloom streaks
    const bloom = ctx.createLinearGradient(0, 0, width, height);
    bloom.addColorStop(0, "rgba(255,255,255,0.12)");
    bloom.addColorStop(0.5, "rgba(0,0,0,0)");
    bloom.addColorStop(1, `${palette.accent}22`);
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();

  // Outer vignette
  const vig = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.3,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.78
  );
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(2, 4, 12, 0.58)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
}

const ASPECT_DIMS: Record<string, { width: number; height: number }> = {
  "1:1": { width: 1024, height: 1024 },
  "16:9": { width: 1280, height: 720 },
  "9:16": { width: 720, height: 1280 },
  "4:3": { width: 1024, height: 768 },
};

export async function generateBuddyImageLocal(params: {
  prompt: string;
  style: string;
  aspectRatio: "1:1" | "16:9" | "9:16" | "4:3";
  selfHostedSdUrl?: string;
}): Promise<{ dataUrl: string; width: number; height: number }> {
  const { prompt, style, aspectRatio, selfHostedSdUrl } = params;
  const dims = ASPECT_DIMS[aspectRatio] ?? ASPECT_DIMS["1:1"];

  // Optional: If user configured their own local Python Buddy server (localhost:8000) or Stable Diffusion WebUI
  if (selfHostedSdUrl && selfHostedSdUrl.trim()) {
    const base = selfHostedSdUrl.replace(/\/$/, "");
    // 1. Try Buddy's own Python FastAPI image route (/v1/image)
    try {
      const pyRes = await fetch(`${base}/v1/image`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt,
          style,
          width: Math.min(1024, dims.width),
          height: Math.min(1024, dims.height),
        }),
      });
      if (pyRes.ok) {
        const json = await pyRes.json();
        if (json?.image_base64) {
          return {
            dataUrl: `data:image/png;base64,${json.image_base64}`,
            width: dims.width,
            height: dims.height,
          };
        }
      }
    } catch {
      // ignore and try SD WebUI next
    }
    // 2. Try local Stable Diffusion WebUI (/sdapi/v1/txt2img)
    try {
      const sdRes = await fetch(`${base}/sdapi/v1/txt2img`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: `${prompt}, ${style}, highly detailed`,
          width: Math.min(1024, dims.width),
          height: Math.min(1024, dims.height),
          steps: 20,
        }),
      });
      if (sdRes.ok) {
        const json = await sdRes.json();
        if (json?.images?.[0]) {
          return {
            dataUrl: `data:image/png;base64,${json.images[0]}`,
            width: dims.width,
            height: dims.height,
          };
        }
      }
    } catch {
      // Fall back smoothly to Buddy's built-in local canvas engine
    }
  }

  const canvas = document.createElement("canvas");
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Local Canvas 2D renderer unavailable");

  const parsed = analyzePrompt(prompt, style, Math.floor(Math.random() * 10_000));
  drawProceduralSceneFrame(ctx, dims.width, dims.height, parsed, style, 0.35, "zoom-in");

  return {
    dataUrl: canvas.toDataURL("image/jpeg", 0.92),
    width: dims.width,
    height: dims.height,
  };
}

function createAmbientSoundtrack(durationSeconds: number, seed: number): {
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
    const master = audioCtx.createGain();
    master.gain.setValueAtTime(0.001, audioCtx.currentTime);
    master.gain.linearRampToValueAtTime(0.085, audioCtx.currentTime + 1.2);
    master.gain.setValueAtTime(0.085, audioCtx.currentTime + durationSeconds - 1.4);
    master.gain.linearRampToValueAtTime(0.001, audioCtx.currentTime + durationSeconds);
    master.connect(dest);

    const chordSets = [
      [130.81, 196.0, 293.66, 329.63], // Cmaj9
      [110.0, 164.81, 220.0, 261.63], // Am7
      [146.83, 220.0, 293.66, 349.23], // Dm7
    ];
    const freqs = chordSets[seed % chordSets.length];

    const oscs = freqs.map((f, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = i % 2 === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(f, audioCtx.currentTime);
      gain.gain.setValueAtTime(i === 0 ? 0.42 : 0.18, audioCtx.currentTime);
      osc.connect(gain);
      gain.connect(master);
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

export async function renderBuddyTenSecondVideo(params: {
  prompt: string;
  style: string;
  aspectRatio: "16:9" | "9:16";
  showCaptions?: boolean;
  includeAmbientAudio?: boolean;
  onProgress?: (pct: number, label: string) => void;
}): Promise<{
  blobUrl: string;
  thumbnailUrl: string;
  scenes: VideoScene[];
  durationSeconds: number;
}> {
  const {
    prompt,
    style,
    aspectRatio,
    showCaptions = true,
    includeAmbientAudio = true,
    onProgress,
  } = params;

  const width = aspectRatio === "9:16" ? 720 : 1280;
  const height = aspectRatio === "9:16" ? 1280 : 720;
  const durationSeconds = 10;

  onProgress?.(8, "Buddy Local Director scripting 4 animated scenes...");

  const cleanPrompt = prompt.trim();
  const baseSeed = hashString(`${cleanPrompt}|${style}`);
  const motions: VideoScene["motion"][] = ["zoom-in", "pan-right", "pan-left", "zoom-out"];
  const actVariations = [
    { title: "Act 1 • Opening", caption: cleanPrompt.slice(0, 68), suffix: "dawn wide" },
    { title: "Act 2 • Motion", caption: "Atmosphere awakens with living light", suffix: "dynamic glow" },
    { title: "Act 3 • Climax", caption: "Deep immersion in vivid motion", suffix: "dramatic neon" },
    { title: "Act 4 • Finale", caption: "A timeless cinematic horizon", suffix: "sunset twilight" },
  ];

  const parsedActs = actVariations.map((act, idx) =>
    analyzePrompt(`${cleanPrompt} ${act.suffix}`, style, baseSeed + idx * 97)
  );

  // Render scene preview thumbnails locally
  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = 480;
  thumbCanvas.height = aspectRatio === "9:16" ? 854 : 270;
  const thumbCtx = thumbCanvas.getContext("2d");

  const scenes: VideoScene[] = actVariations.map((act, idx) => {
    let previewUrl = "";
    if (thumbCtx) {
      drawProceduralSceneFrame(
        thumbCtx,
        thumbCanvas.width,
        thumbCanvas.height,
        parsedActs[idx],
        style,
        0.4,
        motions[idx]
      );
      previewUrl = thumbCanvas.toDataURL("image/jpeg", 0.8);
    }
    return {
      index: idx,
      title: act.title,
      caption: act.caption,
      motion: motions[idx],
      biome: parsedActs[idx].biome,
      timeOfDay: parsedActs[idx].timeOfDay,
      previewUrl,
    };
  });

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Local Canvas 2D context unavailable");

  // Main thumbnail
  drawProceduralSceneFrame(ctx, width, height, parsedActs[0], style, 0.35, "zoom-in");
  const thumbnailUrl = canvas.toDataURL("image/jpeg", 0.85);

  const fps = 30;
  const videoStream = canvas.captureStream(fps);
  const audio = includeAmbientAudio
    ? createAmbientSoundtrack(durationSeconds, baseSeed)
    : { stream: null, stop: () => {} };

  const combined = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...(audio.stream ? audio.stream.getAudioTracks() : []),
  ]);

  const mimeCandidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm;codecs=vp9",
    "video/webm",
  ];
  const mimeType =
    mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "video/webm";

  const recorder = new MediaRecorder(combined, {
    mimeType,
    videoBitsPerSecond: 3_500_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const resultPromise = new Promise<{
    blobUrl: string;
    thumbnailUrl: string;
    scenes: VideoScene[];
    durationSeconds: number;
  }>((resolve, reject) => {
    recorder.onstop = () => {
      audio.stop();
      const blob = new Blob(chunks, { type: "video/webm" });
      const blobUrl = URL.createObjectURL(blob);
      onProgress?.(100, "10.0s HD video rendered locally!");
      resolve({ blobUrl, thumbnailUrl, scenes, durationSeconds });
    };
    recorder.onerror = (e) => {
      audio.stop();
      reject(e);
    };
  });

  onProgress?.(18, "Rendering 10.0-second 30fps HD video on your device...");
  recorder.start(250);

  const startTime = performance.now();
  const totalMs = durationSeconds * 1000;
  const sceneDur = durationSeconds / 4;

  const renderLoop = (now: number) => {
    const elapsedMs = now - startTime;
    const elapsedSec = Math.min(durationSeconds, elapsedMs / 1000);
    const actIdx = Math.min(3, Math.floor(elapsedSec / sceneDur));
    const localSec = elapsedSec - actIdx * sceneDur;
    const localT = Math.min(1, localSec / sceneDur);

    drawProceduralSceneFrame(
      ctx,
      width,
      height,
      parsedActs[actIdx],
      style,
      localT,
      motions[actIdx]
    );

    // Smooth crossfade flash/blend between scenes
    if (localSec < 0.25 && actIdx > 0) {
      ctx.fillStyle = `rgba(6, 8, 18, ${(1 - localSec / 0.25) * 0.45})`;
      ctx.fillRect(0, 0, width, height);
    } else if (sceneDur - localSec < 0.25 && actIdx < 3) {
      ctx.fillStyle = `rgba(6, 8, 18, ${(1 - (sceneDur - localSec) / 0.25) * 0.45})`;
      ctx.fillRect(0, 0, width, height);
    }

    // Bottom gradient + cinematic captions
    const grad = ctx.createLinearGradient(0, height * 0.62, 0, height);
    grad.addColorStop(0, "rgba(4, 7, 18, 0)");
    grad.addColorStop(1, "rgba(4, 7, 18, 0.78)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, height * 0.62, width, height * 0.38);

    if (showCaptions) {
      const fontSize = Math.round(Math.min(width, height) * 0.042);
      ctx.save();
      ctx.font = `600 ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.shadowColor = "rgba(0,0,0,0.9)";
      ctx.shadowBlur = 12;
      ctx.fillStyle = "rgba(248, 250, 252, 0.96)";
      ctx.fillText(
        scenes[actIdx].caption,
        width / 2,
        height - Math.round(height * 0.065),
        width * 0.86
      );
      ctx.restore();
    }

    // Glowing progress bar
    const pct = elapsedSec / durationSeconds;
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fillRect(0, height - 5, width, 5);
    const barGrad = ctx.createLinearGradient(0, 0, width, 0);
    barGrad.addColorStop(0, "#38bdf8");
    barGrad.addColorStop(0.5, "#818cf8");
    barGrad.addColorStop(1, "#e879f9");
    ctx.fillStyle = barGrad;
    ctx.fillRect(0, height - 5, width * pct, 5);

    onProgress?.(
      Math.min(98, 18 + Math.round(pct * 80)),
      `Encoding locally (${elapsedSec.toFixed(1)}s / 10.0s)...`
    );

    if (elapsedMs < totalMs) {
      requestAnimationFrame(renderLoop);
    } else {
      recorder.stop();
    }
  };

  requestAnimationFrame(renderLoop);
  return resultPromise;
}
