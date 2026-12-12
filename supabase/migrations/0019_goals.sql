create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  target_cents bigint not null check (target_cents > 0),
  target_date date,
  schedule_amount_cents bigint check (schedule_amount_cents > 0),
  schedule_day smallint check (schedule_day between 1 and 31),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((schedule_amount_cents is null) = (schedule_day is null))
);

alter table public.goals enable row level security;

create index goals_user_id_idx on public.goals(user_id);

create table public.goal_contributions (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals(id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  note text,
  contributed_at timestamptz not null default now()
);

alter table public.goal_contributions enable row level security;

create index goal_contributions_goal_id_idx on public.goal_contributions(goal_id);
