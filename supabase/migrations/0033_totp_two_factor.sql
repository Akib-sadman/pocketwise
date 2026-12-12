alter table public.profiles add column totp_secret text;
alter table public.profiles add column totp_enabled boolean not null default false;

create table public.totp_recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  code_hash text not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index totp_recovery_codes_user_idx on public.totp_recovery_codes (user_id);

alter table public.totp_recovery_codes enable row level security;
