create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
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
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

create index subscriptions_user_id_idx on public.subscriptions(user_id);

create table public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  subscription_id uuid not null references public.subscriptions(id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  period date not null,
  paid_at timestamptz not null default now(),
  unique (subscription_id, period)
);

alter table public.subscription_payments enable row level security;

create index subscription_payments_subscription_id_idx on public.subscription_payments(subscription_id);
