import { getSupabaseBrowserClient } from "./supabase/client";
import {
  BuddySettings,
  ChatMessage,
  Conversation,
  DEFAULT_SETTINGS,
  MediaAsset,
  PersonaId,
} from "./types";

const CONV_KEY = "buddy_conversations_v2";
const MEDIA_KEY = "buddy_media_assets_v2";
const SETTINGS_KEY = "buddy_settings_v2";

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function loadSettings(): BuddySettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  return {
    ...DEFAULT_SETTINGS,
    ...safeJsonParse<Partial<BuddySettings>>(
      localStorage.getItem(SETTINGS_KEY),
      {}
    ),
  };
}

export function saveSettings(settings: BuddySettings): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadLocalConversations(): Conversation[] {
  if (typeof window === "undefined") return [];
  return safeJsonParse<Conversation[]>(localStorage.getItem(CONV_KEY), []);
}

export function saveLocalConversations(conversations: Conversation[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(CONV_KEY, JSON.stringify(conversations.slice(0, 35)));
  } catch {
    // Handle quota gracefully if user generated many inline images
    const trimmed = conversations.slice(0, 15).map((c) => ({
      ...c,
      messages: c.messages.map((m) => ({
        ...m,
        mediaUrl: m.mediaUrl?.startsWith("data:") ? undefined : m.mediaUrl,
      })),
    }));
    localStorage.setItem(CONV_KEY, JSON.stringify(trimmed));
  }
}

export function loadLocalMediaAssets(): MediaAsset[] {
  if (typeof window === "undefined") return [];
  return safeJsonParse<MediaAsset[]>(localStorage.getItem(MEDIA_KEY), []);
}

export function saveLocalMediaAssets(assets: MediaAsset[]): void {
  if (typeof window === "undefined") return;
  const persistable = assets.slice(0, 24).map((a) => ({
    ...a,
    url: a.url.startsWith("blob:") ? a.thumbnailUrl || "" : a.url,
  }));
  try {
    localStorage.setItem(MEDIA_KEY, JSON.stringify(persistable));
  } catch {
    localStorage.setItem(MEDIA_KEY, JSON.stringify(persistable.slice(0, 8)));
  }
}

export async function syncLoadConversations(
  userId: string | null
): Promise<Conversation[]> {
  const local = loadLocalConversations();
  const supabase = getSupabaseBrowserClient();
  if (!supabase || !userId) return local;

  try {
    const { data: convRows, error: convErr } = await supabase
      .from("conversations")
      .select("id, title, persona, created_at, updated_at")
      .order("updated_at", { ascending: false })
      .limit(30);

    if (convErr || !convRows) return local;

    const ids = convRows.map((c) => c.id);
    if (ids.length === 0) return local;

    const { data: msgRows } = await supabase
      .from("messages")
      .select(
        "id, conversation_id, role, content, persona, media_url, media_type, media_prompt, created_at"
      )
      .in("conversation_id", ids)
      .order("created_at", { ascending: true });

    const byConv = new Map<string, ChatMessage[]>();
    for (const m of msgRows ?? []) {
      const list = byConv.get(m.conversation_id) ?? [];
      list.push({
        id: m.id,
        role: m.role as "user" | "assistant",
        content: m.content,
        persona: (m.persona as PersonaId) || undefined,
        mediaUrl: m.media_url || undefined,
        mediaType: (m.media_type as "image" | "video") || undefined,
        mediaPrompt: m.media_prompt || undefined,
        createdAt: m.created_at,
      });
      byConv.set(m.conversation_id, list);
    }

    const remote: Conversation[] = convRows.map((c) => ({
      id: c.id,
      title: c.title,
      persona: (c.persona as PersonaId) || "buddy",
      messages: byConv.get(c.id) ?? [],
      createdAt: c.created_at,
      updatedAt: c.updated_at,
    }));

    saveLocalConversations(remote);
    return remote;
  } catch {
    return local;
  }
}

export async function syncUpsertConversation(
  conv: Conversation,
  userId: string | null
): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase || !userId) return;

  try {
    await supabase.from("conversations").upsert({
      id: conv.id,
      user_id: userId,
      title: conv.title,
      persona: conv.persona,
      created_at: conv.createdAt,
      updated_at: conv.updatedAt,
    });

    const rows = conv.messages
      .filter((m) => !m.isStreaming)
      .map((m) => ({
        id: m.id,
        conversation_id: conv.id,
        user_id: userId,
        role: m.role,
        content: m.content,
        persona: m.persona ?? conv.persona,
        media_url:
          m.mediaUrl && !m.mediaUrl.startsWith("blob:") && m.mediaUrl.length < 250000
            ? m.mediaUrl
            : null,
        media_type: m.mediaType ?? null,
        media_prompt: m.mediaPrompt ?? null,
        created_at: m.createdAt,
      }));
    if (rows.length > 0) {
      await supabase.from("messages").upsert(rows);
    }
  } catch {
    // Local storage already holds data
  }
}

export async function syncDeleteConversation(
  convId: string,
  userId: string | null
): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase || !userId) return;
  try {
    await supabase.from("conversations").delete().eq("id", convId);
  } catch {
    // ignore
  }
}

export async function syncLoadMediaAssets(
  userId: string | null
): Promise<MediaAsset[]> {
  const local = loadLocalMediaAssets();
  const supabase = getSupabaseBrowserClient();
  if (!supabase || !userId) return local;

  try {
    const { data, error } = await supabase
      .from("media_assets")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(30);

    if (error || !data) return local;

    const remote: MediaAsset[] = data.map((r) => ({
      id: r.id,
      type: r.type as "image" | "video",
      prompt: r.prompt,
      url: r.url,
      thumbnailUrl: r.thumbnail_url || undefined,
      style: r.style || undefined,
      aspectRatio: (r.aspect_ratio as MediaAsset["aspectRatio"]) || "1:1",
      durationSeconds: r.duration_seconds || undefined,
      scenes: r.scenes || undefined,
      createdAt: r.created_at,
    }));

    saveLocalMediaAssets(remote);
    return remote;
  } catch {
    return local;
  }
}

export async function syncSaveMediaAsset(
  asset: MediaAsset,
  userId: string | null
): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase || !userId) return;

  try {
    await supabase.from("media_assets").upsert({
      id: asset.id,
      user_id: userId,
      type: asset.type,
      prompt: asset.prompt,
      url: asset.url.startsWith("blob:")
        ? asset.thumbnailUrl || ""
        : asset.url.slice(0, 250000),
      thumbnail_url: asset.thumbnailUrl ?? null,
      style: asset.style ?? null,
      aspect_ratio: asset.aspectRatio,
      duration_seconds: asset.durationSeconds ?? null,
      scenes: asset.scenes ?? null,
      created_at: asset.createdAt,
    });
  } catch {
    // ignore
  }
}

export async function syncDeleteMediaAsset(
  assetId: string,
  userId: string | null
): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase || !userId) return;
  try {
    await supabase.from("media_assets").delete().eq("id", assetId);
  } catch {
    // ignore
  }
}
