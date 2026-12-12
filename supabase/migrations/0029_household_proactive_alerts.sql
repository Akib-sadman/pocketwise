create table public.household_proactive_alerts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  type text not null check (type in (
    'household_budget_risk', 'shared_cash_flow_risk', 'unusual_household_spending',
    'contribution_gap', 'household_goal_delay', 'upcoming_bill_collision'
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

alter table public.household_proactive_alerts enable row level security;

create index household_proactive_alerts_household_id_idx on public.household_proactive_alerts(household_id, created_at desc);
create unique index household_proactive_alerts_open_dedupe_idx on public.household_proactive_alerts(household_id, dedupe_key) where status = 'open';
