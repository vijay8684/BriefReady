-- BriefReady Round 2: Persistent shareable client review sessions & immutable answer history
-- Run this migration inside your Supabase SQL Editor or via Supabase CLI (`supabase db push`).
--
-- Security model:
--   - Row Level Security (RLS) is enabled on both tables with NO anon/authenticated policies.
--   - All reads/writes happen exclusively inside server-side Next.js Route Handlers using
--     the SUPABASE_SERVICE_ROLE_KEY (never exposed to client components).
--   - Only SHA-256 hashes of public and owner tokens are stored.
--   - brief_share_events is strictly append-only (enforced by database trigger).

create extension if not exists pgcrypto;

create table if not exists public.brief_shares (
  id uuid primary key default gen_random_uuid(),
  public_token_hash text not null unique,
  owner_token_hash text not null unique,
  project_title text not null,
  brief_snapshot jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz null,
  constraint brief_shares_expiry_after_create check (expires_at > created_at)
);

create table if not exists public.brief_share_events (
  id uuid primary key default gen_random_uuid(),
  share_id uuid not null references public.brief_shares(id) on delete cascade,
  event_type text not null check (
    event_type in (
      'share_created',
      'client_response',
      'share_revoked',
      'response_reviewed'
    )
  ),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Indexes for fast token lookup and chronological event polling
create index if not exists idx_brief_shares_public_token_hash
  on public.brief_shares (public_token_hash);

create index if not exists idx_brief_shares_owner_token_hash
  on public.brief_shares (owner_token_hash);

create index if not exists idx_brief_shares_expires_at
  on public.brief_shares (expires_at);

create index if not exists idx_brief_share_events_share_created
  on public.brief_share_events (share_id, created_at desc);

-- Enforce strict immutability on clarification history events
create or replace function public.prevent_brief_share_event_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'brief_share_events is append-only; updates and deletes are not permitted.';
end;
$$;

drop trigger if exists trg_brief_share_events_immutable on public.brief_share_events;
create trigger trg_brief_share_events_immutable
  before update or delete on public.brief_share_events
  for each row
  execute function public.prevent_brief_share_event_mutation();

-- Enable Row Level Security with zero public/browser policies
alter table public.brief_shares enable row level security;
alter table public.brief_share_events enable row level security;

revoke all on table public.brief_shares from anon, authenticated;
revoke all on table public.brief_share_events from anon, authenticated;

-- Explicit least-privilege grants for the server-only service_role client
grant usage on schema public to service_role;
grant select, insert, update on table public.brief_shares to service_role;
grant select, insert on table public.brief_share_events to service_role;
