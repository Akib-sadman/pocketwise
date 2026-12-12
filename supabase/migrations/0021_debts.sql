create table public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  debt_type text not null check (debt_type in (
    'personal_loan', 'credit_card', 'auto_loan', 'student_loan', 'mortgage', 'other'
  )),
  principal_cents bigint not null check (principal_cents > 0),
  interest_rate_bps integer not null check (interest_rate_bps >= 0),
  term_months integer not null check (term_months > 0),
  start_date date not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.debts enable row level security;

create index debts_user_id_idx on public.debts(user_id);

create table public.debt_payments (
  id uuid primary key default gen_random_uuid(),
  debt_id uuid not null references public.debts(id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  note text,
  paid_at timestamptz not null default now()
);

alter table public.debt_payments enable row level security;

create index debt_payments_debt_id_idx on public.debt_payments(debt_id);
