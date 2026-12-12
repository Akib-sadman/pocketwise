create table public.household_goals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  target_cents bigint not null check (target_cents > 0),
  target_date date,
  is_active boolean not null default true,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.household_goals enable row level security;

create index household_goals_household_id_idx on public.household_goals(household_id);

create table public.household_goal_contributions (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.household_goals(id) on delete cascade,
  contributed_by uuid not null references public.profiles(id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  note text,
  contributed_at timestamptz not null default now()
);

alter table public.household_goal_contributions enable row level security;

create index household_goal_contributions_goal_id_idx on public.household_goal_contributions(goal_id);
