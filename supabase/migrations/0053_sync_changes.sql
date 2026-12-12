-- Lets the phone ask for only the transactions that changed since its last sync, instead of downloading all of them
-- every time.

-- When a row last changed for any reason, stamped by the database so that no code path can forget it (a soft delete
-- does not touch updated_at, for one). Kept apart from updated_at, which settles edit conflicts and must keep meaning
-- "last edited by a person".
alter table public.transactions add column if not exists sync_changed_at timestamptz not null default now();

create or replace function private.stamp_sync_changed_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.sync_changed_at := now();
  return new;
end
$$;

drop trigger if exists transactions_stamp_sync_changed_at on public.transactions;
create trigger transactions_stamp_sync_changed_at
  before insert or update on public.transactions
  for each row execute function private.stamp_sync_changed_at();

create index if not exists transactions_user_sync_changed_idx on public.transactions (user_id, sync_changed_at);

-- A row deleted outright (removing a group expense takes members' personal copies with it) leaves nothing behind to
-- find, so the delete itself is written down here for the phone to pick up. Rows older than a few days are cleared by
-- the sync that reads them: a phone away longer than that downloads everything again anyway.
create table if not exists public.transaction_removals (
  transaction_id uuid not null,
  user_id uuid not null,
  removed_at timestamptz not null default now()
);

create index if not exists transaction_removals_user_time_idx on public.transaction_removals (user_id, removed_at);

alter table public.transaction_removals enable row level security;
alter table public.transaction_removals force row level security;

create policy "transaction_removals_select" on public.transaction_removals for select to app_runtime
  using (user_id = (select private.current_user_id()));

create policy "transaction_removals_delete" on public.transaction_removals for delete to app_runtime
  using (user_id = (select private.current_user_id()));

grant select, delete on public.transaction_removals to app_runtime;
grant select, insert, delete on public.transaction_removals to app_system;

-- Runs as app_system so that a delete made by any role can always write its note; it only ever copies the deleted
-- row's own id and owner.
create or replace function private.note_transaction_removal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.transaction_removals (transaction_id, user_id) values (old.id, old.user_id);
  return null;
end
$$;

alter function private.note_transaction_removal() owner to app_system;
revoke all on function private.note_transaction_removal() from public;

drop trigger if exists transactions_note_removal on public.transactions;
create trigger transactions_note_removal
  after delete on public.transactions
  for each row execute function private.note_transaction_removal();
