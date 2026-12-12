create table public.group_member_share_links (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.expense_groups(id) on delete cascade,
  group_member_id uuid not null references public.group_members(id) on delete cascade,
  created_by uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_viewed_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.group_member_share_links enable row level security;

create index group_member_share_links_member_idx on public.group_member_share_links(group_member_id);
