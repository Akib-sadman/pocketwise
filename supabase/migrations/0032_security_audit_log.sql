create table public.security_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index security_audit_log_actor_created_idx on public.security_audit_log (actor_user_id, created_at desc);

alter table public.security_audit_log enable row level security;
