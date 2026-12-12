create table public.household_contribution_targets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_cents bigint not null default 0 check (amount_cents >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, user_id)
);

alter table public.household_contribution_targets enable row level security;

create index household_contribution_targets_household_id_idx on public.household_contribution_targets(household_id);

create table public.household_contributions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  period date not null,
  recorded_by uuid not null references public.profiles(id) on delete cascade,
  note text,
  created_at timestamptz not null default now()
);

alter table public.household_contributions enable row level security;

create index household_contributions_household_id_idx on public.household_contributions(household_id);
create index household_contributions_period_idx on public.household_contributions(household_id, period);
