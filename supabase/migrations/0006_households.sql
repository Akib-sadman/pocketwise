
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.households enable row level security;

create index households_owner_id_idx on public.households(owner_id);

create table public.household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'adult_member', 'limited_member', 'read_only_member')),
  joined_at timestamptz not null default now(),
  unique (household_id, user_id)
);

alter table public.household_members enable row level security;

create index household_members_household_id_idx on public.household_members(household_id);
create index household_members_user_id_idx on public.household_members(user_id);

create table public.household_invitations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  invited_email text not null,
  invited_by uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('admin', 'adult_member', 'limited_member', 'read_only_member')),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'revoked')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

alter table public.household_invitations enable row level security;

create index household_invitations_household_id_idx on public.household_invitations(household_id);
create index household_invitations_email_idx on public.household_invitations(invited_email);

create unique index household_invitations_unique_pending
  on public.household_invitations(household_id, invited_email)
  where status = 'pending';
