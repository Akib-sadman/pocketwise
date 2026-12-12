alter table public.budgets
  add column alert_threshold_pct smallint not null default 80
    check (alert_threshold_pct between 1 and 100),
  add column rollover_enabled boolean not null default false;
