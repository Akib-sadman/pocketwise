create table public.group_expense_items (
  id uuid primary key default gen_random_uuid(),
  group_expense_id uuid not null references public.group_expenses(id) on delete cascade,
  name text not null,
  amount_cents bigint not null check (amount_cents > 0),
  created_at timestamptz not null default now()
);

alter table public.group_expense_items enable row level security;

create index group_expense_items_expense_id_idx on public.group_expense_items(group_expense_id);

create table public.group_expense_item_members (
  item_id uuid not null references public.group_expense_items(id) on delete cascade,
  group_member_id uuid not null references public.group_members(id) on delete cascade,
  primary key (item_id, group_member_id)
);

alter table public.group_expense_item_members enable row level security;

create index group_expense_item_members_member_id_idx on public.group_expense_item_members(group_member_id);
