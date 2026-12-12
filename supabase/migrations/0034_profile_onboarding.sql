alter table public.profiles
  add column onboarding_answers jsonb,
  add column dashboard_layout text check (dashboard_layout in ('saving-focused', 'debt-focused', 'spending-control', 'beginner', 'advanced')),
  add column onboarding_completed_at timestamptz;
