alter table public.profiles
  add column notify_financial boolean not null default true,
  add column notify_family boolean not null default true;
