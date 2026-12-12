create table public.household_subscriptions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  provider text,
  category text not null check (category in (
    'food', 'transport', 'shopping', 'bills', 'entertainment',
    'healthcare', 'education', 'travel', 'groceries', 'other'
  )),
  amount_cents bigint not null check (amount_cents > 0),
  billing_cycle text not null check (billing_cycle in ('monthly', 'yearly')),
  next_billing_date date not null,
  is_active boolean not null default true,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.household_subscriptions enable row level security;

create index household_subscriptions_household_id_idx on public.household_subscriptions(household_id);

create table public.household_subscription_payments (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.household_subscriptions(id) on delete cascade,
  paid_by uuid not null references public.profiles(id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  period date not null,
  paid_at timestamptz not null default now(),
  unique (subscription_id, period)
);

alter table public.household_subscription_payments enable row level security;

create index household_subscription_payments_subscription_id_idx on public.household_subscription_payments(subscription_id);
