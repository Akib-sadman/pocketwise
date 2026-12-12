create table public.group_settlements (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.expense_groups(id) on delete cascade,
  from_member_id uuid not null references public.group_members(id) on delete cascade,
  to_member_id uuid not null references public.group_members(id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  note text,
  settled_at timestamptz not null default now(),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint group_settlements_distinct_members check (from_member_id <> to_member_id)
);

alter table public.group_settlements enable row level security;

create index group_settlements_group_id_idx on public.group_settlements(group_id);
create index group_settlements_from_member_idx on public.group_settlements(from_member_id);
create index group_settlements_to_member_idx on public.group_settlements(to_member_id);
