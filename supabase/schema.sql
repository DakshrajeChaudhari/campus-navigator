-- Accessible Campus Navigator — Supabase schema
--
-- Run this once: Supabase Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Safe to re-run (all statements are idempotent).

create table if not exists public.campus_state (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.campus_reports (
  id text primary key,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

-- Supports status-filtered dashboard pages without loading every report.
create index if not exists campus_reports_status_updated_at_idx
  on public.campus_reports ((payload ->> 'status'), updated_at desc);

-- The app only ever talks to Supabase from Next.js route handlers using the
-- service_role key, which bypasses Row Level Security. Enabling RLS with no
-- policies means the anon/public API keys cannot read or write these tables.
alter table public.campus_state enable row level security;
alter table public.campus_reports enable row level security;

revoke all on table public.campus_state from anon, authenticated;
revoke all on table public.campus_reports from anon, authenticated;

-- Belt and braces: make sure the service_role used by the server always has
-- full access, even if default privileges were not inherited by these tables.
grant all privileges on table public.campus_state to service_role;
grant all privileges on table public.campus_reports to service_role;

comment on table public.campus_state is
  'Small JSON documents: graph, reroute stats, rate-limit buckets.';
comment on table public.campus_reports is
  'One row per obstacle report; payload mirrors the ObstacleReport type.';
