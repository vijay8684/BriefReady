-- BriefReady: Persistent Project History (Previous Analyses) with Anonymous Workspace Isolation
-- Run this migration inside your Supabase SQL Editor or via Supabase CLI (`supabase db push`).
--
-- Security model:
--   - Each browser gets a high-entropy server-issued HttpOnly, SameSite=Lax cookie (Secure in production).
--   - Only SHA-256 hashes of workspace tokens are stored in public.brief_workspaces.
--   - Row Level Security (RLS) is enabled on all tables with NO anon/authenticated policies.
--   - All reads/writes occur exclusively inside server-side Next.js Route Handlers using
--     SUPABASE_SERVICE_ROLE_KEY (never exposed to client components).
--   - Existing public.brief_shares and public.brief_share_events rows remain completely intact.

create table if not exists public.brief_workspaces (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table if not exists public.brief_projects (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.brief_workspaces(id) on delete cascade,
  project_title text not null,
  summary text not null default '',
  original_request text not null,
  analysis jsonb not null,
  scope_approvals jsonb not null default '{}'::jsonb,
  execution_plan jsonb null,
  estimate jsonb null,
  share_id uuid null references public.brief_shares(id) on delete set null,
  share_public_url text null,
  active_step text not null default 'understand',
  has_exported boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Link existing brief_shares optionally to a workspace and project without breaking prior rows
alter table public.brief_shares
  add column if not exists workspace_id uuid null references public.brief_workspaces(id) on delete set null;

alter table public.brief_shares
  add column if not exists project_id uuid null references public.brief_projects(id) on delete set null;

create index if not exists idx_brief_workspaces_token_hash
  on public.brief_workspaces (token_hash);

create index if not exists idx_brief_projects_workspace_updated
  on public.brief_projects (workspace_id, updated_at desc);

create index if not exists idx_brief_projects_share_id
  on public.brief_projects (share_id)
  where share_id is not null;

create index if not exists idx_brief_shares_workspace_project
  on public.brief_shares (workspace_id, project_id)
  where workspace_id is not null;

alter table public.brief_workspaces enable row level security;
alter table public.brief_projects enable row level security;

revoke all on table public.brief_workspaces from anon, authenticated;
revoke all on table public.brief_projects from anon, authenticated;

grant select, insert, update on table public.brief_workspaces to service_role;
grant select, insert, update, delete on table public.brief_projects to service_role;
