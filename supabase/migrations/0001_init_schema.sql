
create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  name text not null,
  avatar_url text,
  currency text not null default 'BDT',
  theme text not null default 'light' check (theme in ('light', 'dark')),
  notifications_enabled boolean not null default true,
  language text not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in (
    'food', 'transport', 'shopping', 'bills', 'entertainment',
    'healthcare', 'education', 'travel', 'groceries', 'other'
  )),
  monthly_limit_cents bigint not null default 0 check (monthly_limit_cents >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, category)
);

alter table public.budgets enable row level security;

create index budgets_user_id_idx on public.budgets(user_id);

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null,
  ocr_confidence numeric,
  created_at timestamptz not null default now()
);

alter table public.receipts enable row level security;

create index receipts_user_id_idx on public.receipts(user_id);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null default 'expense' check (type in ('expense', 'income', 'transfer')),
  occurred_at timestamptz not null,
  vendor text not null,
  category text not null check (category in (
    'food', 'transport', 'shopping', 'bills', 'entertainment',
    'healthcare', 'education', 'travel', 'groceries', 'other'
  )),
  amount_cents bigint not null check (amount_cents > 0),
  currency text not null default 'BDT',
  description text not null default '',
  notes text,
  receipt_id uuid references public.receipts(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

alter table public.transactions enable row level security;

create index transactions_user_id_occurred_at_idx on public.transactions(user_id, occurred_at desc);
create index transactions_user_id_category_idx on public.transactions(user_id, category);

create table public.transaction_items (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.transactions(id) on delete cascade,
  name text,
  unit_price_cents bigint check (unit_price_cents >= 0),
  quantity numeric not null default 1
);

alter table public.transaction_items enable row level security;

create index transaction_items_transaction_id_idx on public.transaction_items(transaction_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  message text not null,
  type text not null default 'info' check (type in (
    'alert', 'summary', 'prediction', 'reminder', 'achievement', 'info'
  )),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.notifications enable row level security;

create index notifications_user_id_created_at_idx on public.notifications(user_id, created_at desc);
