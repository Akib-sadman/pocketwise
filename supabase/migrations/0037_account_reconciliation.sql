
alter table public.transactions
  add column is_reconciled boolean not null default false,
  add column reconciled_at timestamptz;

create table public.account_reconciliations (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  statement_date date not null,
  statement_balance_cents bigint not null,
  computed_balance_cents bigint not null,
  difference_cents bigint not null,
  status text not null check (status in ('balanced', 'discrepancy')),
  explanation text,
  created_at timestamptz not null default now()
);

create index account_reconciliations_account_id_idx on public.account_reconciliations(account_id);
