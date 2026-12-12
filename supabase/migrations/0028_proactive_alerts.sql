create table public.proactive_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in (
    'overspending', 'budget_risk', 'cash_flow_shortage', 'unusual_transaction',
    'duplicate_transaction', 'subscription_increase', 'savings_slowdown',
    'goal_delay', 'debt_pressure'
  )),
  severity text not null check (severity in ('info', 'warning', 'critical')),
  subject_id text not null,
  dedupe_key text not null,
  title text not null,
  summary text not null,
  evidence jsonb not null default '{}'::jsonb,
  ai_explanation text,
  status text not null default 'open' check (status in ('open', 'dismissed', 'resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);

alter table public.proactive_alerts enable row level security;

create index proactive_alerts_user_id_idx on public.proactive_alerts(user_id, created_at desc);
create unique index proactive_alerts_open_dedupe_idx on public.proactive_alerts(user_id, dedupe_key) where status = 'open';
