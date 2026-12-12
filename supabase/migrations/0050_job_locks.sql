-- One row per background job, used as a lease so that only one server instance runs a job at a time.
-- (A pg advisory lock does not work here: the Supabase pooler is in transaction mode and drops session locks.)
-- Only the backend's system role touches this table; row-level security with no policies keeps everyone else out.
create table if not exists public.job_locks (
  name text primary key,
  holder text not null,
  locked_until timestamptz not null
);

alter table public.job_locks enable row level security;

grant select, insert, update, delete on public.job_locks to app_system;
