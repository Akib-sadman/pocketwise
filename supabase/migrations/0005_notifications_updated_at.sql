alter table public.notifications add column updated_at timestamptz not null default now();
