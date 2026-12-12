create table public.expense_groups (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  group_type text not null check (group_type in (
    'trip', 'apartment', 'family_event', 'friends', 'project', 'other'
  )),
  currency text not null default 'BDT',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.expense_groups enable row level security;

create index expense_groups_created_by_idx on public.expense_groups(created_by);

create table public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.expense_groups(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  display_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.group_members enable row level security;

create index group_members_group_id_idx on public.group_members(group_id);
create index group_members_user_id_idx on public.group_members(user_id) where user_id is not null;
create unique index group_members_unique_user_per_group on public.group_members(group_id, user_id) where user_id is not null;
