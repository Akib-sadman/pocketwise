
create table public.email_action_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  purpose text not null check (purpose in ('password_reset', 'email_verification')),
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index email_action_tokens_user_purpose_idx on public.email_action_tokens (user_id, purpose);

alter table public.email_action_tokens enable row level security;

alter table public.profiles add column email_verified boolean not null default false;
update public.profiles set email_verified = true;
