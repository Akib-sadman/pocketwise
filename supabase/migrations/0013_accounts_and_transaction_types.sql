
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  type text not null check (type in ('cash', 'bank', 'savings', 'credit_card', 'mobile_wallet', 'investment')),
  currency text not null default 'BDT',
  starting_balance_cents bigint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index accounts_user_id_idx on public.accounts(user_id);

alter table public.transactions add column account_id uuid references public.accounts(id) on delete set null;
alter table public.transactions add column transfer_account_id uuid references public.accounts(id) on delete set null;

create index transactions_account_id_idx on public.transactions(account_id) where account_id is not null;
create index transactions_transfer_account_id_idx on public.transactions(transfer_account_id) where transfer_account_id is not null;

alter table public.transactions drop constraint transactions_type_check;
alter table public.transactions add constraint transactions_type_check check (type in ('expense', 'income', 'transfer', 'refund'));
