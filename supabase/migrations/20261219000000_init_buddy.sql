-- Buddy AI Studio — Supabase Postgres Schema & Strict Row Level Security (RLS)
-- Apply this migration in your Supabase SQL Editor or via `supabase db push`.

-- 1. Conversations
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New Conversation',
  persona text not null default 'buddy',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_conversations_user_updated
  on public.conversations (user_id, updated_at desc);

-- 2. Messages
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  persona text,
  media_url text,
  media_type text check (media_type in ('image', 'video')),
  media_prompt text,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_conversation_created
  on public.messages (conversation_id, created_at asc);

create index if not exists idx_messages_user_id
  on public.messages (user_id);

-- 3. Media Assets (Generated Images & 10-Second Videos)
create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('image', 'video')),
  prompt text not null,
  enhanced_prompt text,
  url text not null,
  thumbnail_url text,
  style text,
  aspect_ratio text not null default '1:1',
  duration_seconds integer,
  scenes jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_media_assets_user_created
  on public.media_assets (user_id, created_at desc);

-- 4. Updated-at trigger (SECURITY INVOKER, immutable search_path)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_conversations_updated_at on public.conversations;
create trigger trg_conversations_updated_at
  before update on public.conversations
  for each row execute function public.set_updated_at();

-- 5. Explicit table grants for authenticated users (defense-in-depth with RLS)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.conversations to authenticated;
grant select, insert, update, delete on public.messages to authenticated;
grant select, insert, update, delete on public.media_assets to authenticated;

-- 6. Enable Row Level Security on every exposed table
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.media_assets enable row level security;

-- Conversations RLS policies
create policy "conversations_select_own" on public.conversations
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "conversations_insert_own" on public.conversations
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "conversations_update_own" on public.conversations
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "conversations_delete_own" on public.conversations
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Messages RLS policies
create policy "messages_select_own" on public.messages
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "messages_insert_own" on public.messages
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and c.user_id = (select auth.uid())
    )
  );

create policy "messages_update_own" on public.messages
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "messages_delete_own" on public.messages
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Media Assets RLS policies
create policy "media_assets_select_own" on public.media_assets
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "media_assets_insert_own" on public.media_assets
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "media_assets_update_own" on public.media_assets
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "media_assets_delete_own" on public.media_assets
  for delete to authenticated
  using ((select auth.uid()) = user_id);
