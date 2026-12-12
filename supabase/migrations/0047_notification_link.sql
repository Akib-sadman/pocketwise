-- Where tapping a notification should take the user (an in-app path such as /planning?tab=budgets).
alter table public.notifications
  add column link text check (link is null or (link like '/%' and link not like '//%' and length(link) <= 200));
