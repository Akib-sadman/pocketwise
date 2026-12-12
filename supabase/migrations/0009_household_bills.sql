create table public.household_bills (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  category text not null check (category in (
    'food', 'transport', 'shopping', 'bills', 'entertainment',
    'healthcare', 'education', 'travel', 'groceries', 'other'
  )),
  amount_cents bigint not null check (amount_cents >= 0),
  due_day smallint not null check (due_day between 1 and 31),
  is_active boolean not null default true,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.household_bills enable row level security;

create index household_bills_household_id_idx on public.household_bills(household_id);

create table public.household_bill_payments (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.household_bills(id) on delete cascade,
  period date not null,
  paid_by uuid not null references public.profiles(id) on delete cascade,
  amount_cents bigint not null check (amount_cents >= 0),
  paid_at timestamptz not null default now(),
  unique (bill_id, period)
);

alter table public.household_bill_payments enable row level security;

create index household_bill_payments_bill_id_idx on public.household_bill_payments(bill_id);
