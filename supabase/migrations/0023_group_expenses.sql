create table public.group_expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.expense_groups(id) on delete cascade,
  description text not null,
  amount_cents bigint not null check (amount_cents > 0),
  paid_by uuid not null references public.group_members(id) on delete cascade,
  category text,
  expense_date date not null default current_date,
  split_type text not null check (split_type in ('equal', 'exact', 'percentage')),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.group_expenses enable row level security;

create index group_expenses_group_id_idx on public.group_expenses(group_id);
create index group_expenses_paid_by_idx on public.group_expenses(paid_by);

create table public.group_expense_shares (
  id uuid primary key default gen_random_uuid(),
  group_expense_id uuid not null references public.group_expenses(id) on delete cascade,
  group_member_id uuid not null references public.group_members(id) on delete cascade,
  share_cents bigint not null check (share_cents >= 0)
);

alter table public.group_expense_shares enable row level security;

create index group_expense_shares_expense_id_idx on public.group_expense_shares(group_expense_id);
create index group_expense_shares_member_id_idx on public.group_expense_shares(group_member_id);
create unique index group_expense_shares_unique_member_per_expense on public.group_expense_shares(group_expense_id, group_member_id);
