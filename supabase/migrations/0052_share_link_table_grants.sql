-- 0042 granted the API role access to the tables that existed then. group_member_share_links came later (0043) and
-- 0046 gave it policies, but the role was never granted the table itself, so "Generate link" still failed with
-- "permission denied". Row-level security (0046) keeps it limited to the group creator.
grant select, insert, update, delete on public.group_member_share_links to app_runtime;
