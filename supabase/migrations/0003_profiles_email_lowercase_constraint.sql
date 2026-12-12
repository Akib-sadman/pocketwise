alter table public.profiles add constraint profiles_email_lowercase check (email = lower(email));
