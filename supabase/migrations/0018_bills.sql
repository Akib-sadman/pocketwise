create table public.bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  category text not null check (category in (
    'food', 'transport', 'shopping', 'bills', 'entertainment',
    'healthcare', 'education', 'travel', 'groceries', 'other'
  )),
  amount_cents bigint not null check (amount_cents >= 0),
  recurrence text not null check (recurrence in ('one_time', 'monthly')),
  due_day smallint check (due_day between 1 and 31),
  due_date date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (recurrence = 'monthly' and due_day is not null and due_date is null) or
    (recurrence = 'one_time' and due_date is not null and due_day is null)
  )
);

alter table public.bills enable row level security;

create index bills_user_id_idx on public.bills(user_id);

create table public.bill_payments (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills(id) on delete cascade,
  period date not null,
  amount_cents bigint not null check (amount_cents >= 0),
  paid_at timestamptz not null default now(),
  unique (bill_id, period)
);

alter table public.bill_payments enable row level security;

create index bill_payments_bill_id_idx on public.bill_payments(bill_id);
