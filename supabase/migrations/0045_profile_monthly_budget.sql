-- One overall monthly spending budget per user, on top of the optional per-category limits.
-- Null means "not set" (the app then falls back to the sum of the category limits).
alter table public.profiles
  add column monthly_budget_cents bigint check (monthly_budget_cents is null or monthly_budget_cents >= 0);
