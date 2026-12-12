-- Indexes for queries that were fine with a few thousand rows and slow down badly with millions.
-- All additive and idempotent. Plain CREATE INDEX is used on purpose: scripts/migrate.js wraps each file in a
-- transaction, which CREATE INDEX CONCURRENTLY cannot run in. These tables are small enough today for that to be
-- harmless; on a much larger database, build them by hand with CONCURRENTLY first and this file then does nothing.

-- A household's transaction list and its month totals filter by household_id and sort or range-scan by date. The
-- existing household_id-only index finds the rows but forces a sort of all of them.
create index if not exists transactions_household_id_occurred_at_idx
  on public.transactions (household_id, occurred_at desc)
  where household_id is not null;

-- Foreign keys with no index: deleting a group or a profile has to scan the whole table to find the dependent rows.
create index if not exists group_member_share_links_group_id_idx on public.group_member_share_links (group_id);
create index if not exists group_member_share_links_created_by_idx on public.group_member_share_links (created_by);

-- The demo cleanup job runs every few minutes and looks for expired demo accounts. Without this it scans every
-- profile each time; with it, it reads only the (short-lived, few) demo rows.
create index if not exists profiles_demo_created_at_idx
  on public.profiles (created_at)
  where email like '%@demo.invalid';
