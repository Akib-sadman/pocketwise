
create schema if not exists private;

create or replace function private.current_user_id()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('app.current_user_id', true), '')::uuid
$$;

comment on function private.current_user_id() is
  'The acting user for the current transaction, set by backend/src/config/postgres.js via SET LOCAL app.current_user_id (BEGIN ... SELECT set_config(...) ... COMMIT, per request/job). NULL outside any such context - every USING/WITH CHECK clause built on this must therefore fail CLOSED (NULL = anything is NULL, never true), not open.';

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_runtime') then
    create role app_runtime with login;
  end if;
end
$$;

grant connect on database postgres to app_runtime;
grant usage on schema public to app_runtime;
grant select, insert, update, delete on all tables in schema public to app_runtime;
grant usage, select on all sequences in schema public to app_runtime;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_system') then
    create role app_system with login bypassrls;
  end if;
end
$$;

comment on role app_system is
  'Narrow BYPASSRLS credential for the ~5 pre-authentication repository functions listed in this migration''s header comment (profiles.js, emailActionTokens.js). Deliberately separate from app_runtime rather than giving app_runtime BYPASSRLS back - keeps the bypassing surface small and auditable. Password must be set out-of-band per environment: ALTER ROLE app_system PASSWORD ''...''; never committed here.';

do $$
begin
  execute format('grant app_system to %I', current_user);
end
$$;

grant connect on database postgres to app_system;
grant usage on schema public to app_system;
grant select, insert, update, delete on all tables in schema public to app_system;
grant usage, select on all sequences in schema public to app_system;
alter default privileges in schema public grant select, insert, update, delete on tables to app_system;
alter default privileges in schema public grant usage, select on sequences to app_system;

grant usage on schema private to app_runtime;
grant usage, create on schema private to app_system;

grant execute on function private.current_user_id() to app_runtime, app_system;

create or replace function private.current_user_email()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select email from public.profiles where id = private.current_user_id()
$$;

create or replace function private.household_rank(p_household_id uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select case hm.role
    when 'owner' then 4
    when 'admin' then 3
    when 'adult_member' then 2
    when 'limited_member' then 1
    when 'read_only_member' then 0
  end
  from public.household_members hm
  where hm.household_id = p_household_id
    and hm.user_id = private.current_user_id()
$$;

comment on function private.household_rank(uuid) is
  'The caller''s own rank in the given household (owner=4 ... read_only_member=0, matching backend/src/services/householdAuthService.js''s RANK table exactly), or NULL if not a member. NULL compares false against every ">=" check below by design - "not a member" and "insufficient rank" both correctly deny.';

create or replace function private.owns_household(p_household_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.households h
    where h.id = p_household_id and h.owner_id = private.current_user_id()
  )
$$;

create or replace function private.is_group_member(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.expense_groups g
    where g.id = p_group_id and g.created_by = private.current_user_id()
  ) or exists (
    select 1 from public.group_members m
    where m.group_id = p_group_id and m.user_id = private.current_user_id() and m.is_active
  )
$$;

comment on function private.is_group_member(uuid) is
  'Mirrors repositories/groups.js''s own isGroupMember() SQL exactly: the creator (even if not separately linked) OR an active linked group_members row.';

create or replace function private.is_group_creator(p_group_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.expense_groups g
    where g.id = p_group_id and g.created_by = private.current_user_id()
  )
$$;

alter function private.current_user_email() owner to app_system;
alter function private.household_rank(uuid) owner to app_system;
alter function private.owns_household(uuid) owner to app_system;
alter function private.is_group_member(uuid) owner to app_system;
alter function private.is_group_creator(uuid) owner to app_system;

revoke all on function private.current_user_email() from public;
revoke all on function private.household_rank(uuid) from public;
revoke all on function private.owns_household(uuid) from public;
revoke all on function private.is_group_member(uuid) from public;
revoke all on function private.is_group_creator(uuid) from public;

grant execute on function private.current_user_email() to app_runtime, app_system;
grant execute on function private.household_rank(uuid) to app_runtime;
grant execute on function private.owns_household(uuid) to app_runtime;
grant execute on function private.is_group_member(uuid) to app_runtime;
grant execute on function private.is_group_creator(uuid) to app_runtime;

alter table public.budgets enable row level security;
alter table public.budgets force row level security;
create policy "budgets_all" on public.budgets for all to app_runtime
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

alter table public.receipts enable row level security;
alter table public.receipts force row level security;
create policy "receipts_all" on public.receipts for all to app_runtime
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

alter table public.notifications enable row level security;
alter table public.notifications force row level security;
create policy "notifications_all" on public.notifications for all to app_runtime
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

alter table public.accounts enable row level security;
alter table public.accounts force row level security;
create policy "accounts_all" on public.accounts for all to app_runtime
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

alter table public.account_reconciliations enable row level security;
alter table public.account_reconciliations force row level security;
create policy "account_reconciliations_all" on public.account_reconciliations for all to app_runtime
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

alter table public.bills enable row level security;
alter table public.bills force row level security;
create policy "bills_all" on public.bills for all to app_runtime
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

alter table public.bill_payments enable row level security;
alter table public.bill_payments force row level security;
create policy "bill_payments_all" on public.bill_payments for all to app_runtime
  using (exists (select 1 from public.bills b where b.id = bill_payments.bill_id and b.user_id = (select private.current_user_id())))
  with check (exists (select 1 from public.bills b where b.id = bill_payments.bill_id and b.user_id = (select private.current_user_id())));

alter table public.goals enable row level security;
alter table public.goals force row level security;
create policy "goals_all" on public.goals for all to app_runtime
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

alter table public.goal_contributions enable row level security;
alter table public.goal_contributions force row level security;
create policy "goal_contributions_all" on public.goal_contributions for all to app_runtime
  using (exists (select 1 from public.goals g where g.id = goal_contributions.goal_id and g.user_id = (select private.current_user_id())))
  with check (exists (select 1 from public.goals g where g.id = goal_contributions.goal_id and g.user_id = (select private.current_user_id())));

alter table public.subscriptions enable row level security;
alter table public.subscriptions force row level security;
create policy "subscriptions_all" on public.subscriptions for all to app_runtime
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

alter table public.subscription_payments enable row level security;
alter table public.subscription_payments force row level security;
create policy "subscription_payments_all" on public.subscription_payments for all to app_runtime
  using (exists (select 1 from public.subscriptions s where s.id = subscription_payments.subscription_id and s.user_id = (select private.current_user_id())))
  with check (exists (select 1 from public.subscriptions s where s.id = subscription_payments.subscription_id and s.user_id = (select private.current_user_id())));

alter table public.debts enable row level security;
alter table public.debts force row level security;
create policy "debts_all" on public.debts for all to app_runtime
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

alter table public.debt_payments enable row level security;
alter table public.debt_payments force row level security;
create policy "debt_payments_all" on public.debt_payments for all to app_runtime
  using (exists (select 1 from public.debts d where d.id = debt_payments.debt_id and d.user_id = (select private.current_user_id())))
  with check (exists (select 1 from public.debts d where d.id = debt_payments.debt_id and d.user_id = (select private.current_user_id())));

alter table public.ai_conversations enable row level security;
alter table public.ai_conversations force row level security;
create policy "ai_conversations_all" on public.ai_conversations for all to app_runtime
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

alter table public.ai_messages enable row level security;
alter table public.ai_messages force row level security;
create policy "ai_messages_all" on public.ai_messages for all to app_runtime
  using (exists (select 1 from public.ai_conversations c where c.id = ai_messages.conversation_id and c.user_id = (select private.current_user_id())))
  with check (exists (select 1 from public.ai_conversations c where c.id = ai_messages.conversation_id and c.user_id = (select private.current_user_id())));

alter table public.proactive_alerts enable row level security;
alter table public.proactive_alerts force row level security;
create policy "proactive_alerts_all" on public.proactive_alerts for all to app_runtime
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

alter table public.device_push_tokens enable row level security;
alter table public.device_push_tokens force row level security;
create policy "device_push_tokens_all" on public.device_push_tokens for all to app_runtime
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

alter table public.totp_recovery_codes enable row level security;
alter table public.totp_recovery_codes force row level security;
create policy "totp_recovery_codes_all" on public.totp_recovery_codes for all to app_runtime
  using (user_id = (select private.current_user_id()))
  with check (user_id = (select private.current_user_id()));

alter table public.security_audit_log enable row level security;
alter table public.security_audit_log force row level security;
create policy "security_audit_log_select" on public.security_audit_log for select to app_runtime
  using (actor_user_id = (select private.current_user_id()));
create policy "security_audit_log_insert" on public.security_audit_log for insert to app_runtime
  with check (actor_user_id = (select private.current_user_id()));

alter table public.email_action_tokens force row level security;

alter table public.transactions enable row level security;
alter table public.transactions force row level security;

create policy "transactions_select" on public.transactions for select to app_runtime
  using (
    user_id = (select private.current_user_id())
    or (household_id is not null and private.household_rank(household_id) is not null)
  );

create policy "transactions_insert" on public.transactions for insert to app_runtime
  with check (user_id = (select private.current_user_id()));

create policy "transactions_update" on public.transactions for update to app_runtime
  using (
    user_id = (select private.current_user_id())
    or (household_id is not null and private.household_rank(household_id) >= 2)
  )
  with check (
    user_id = (select private.current_user_id())
    or (household_id is not null and private.household_rank(household_id) >= 2)
  );

create policy "transactions_delete" on public.transactions for delete to app_runtime
  using (
    user_id = (select private.current_user_id())
    or (household_id is not null and private.household_rank(household_id) >= 2)
  );

alter table public.transaction_items enable row level security;
alter table public.transaction_items force row level security;

create policy "transaction_items_select" on public.transaction_items for select to app_runtime
  using (
    exists (
      select 1 from public.transactions t
      where t.id = transaction_items.transaction_id
        and (
          t.user_id = (select private.current_user_id())
          or (t.household_id is not null and private.household_rank(t.household_id) is not null)
        )
    )
  );

create policy "transaction_items_write" on public.transaction_items for all to app_runtime
  using (
    exists (
      select 1 from public.transactions t
      where t.id = transaction_items.transaction_id
        and (
          t.user_id = (select private.current_user_id())
          or (t.household_id is not null and private.household_rank(t.household_id) >= 2)
        )
    )
  )
  with check (
    exists (
      select 1 from public.transactions t
      where t.id = transaction_items.transaction_id
        and (
          t.user_id = (select private.current_user_id())
          or (t.household_id is not null and private.household_rank(t.household_id) >= 2)
        )
    )
  );

alter table public.profiles enable row level security;
alter table public.profiles force row level security;

create policy "profiles_select" on public.profiles for select to app_runtime
  using (
    id = (select private.current_user_id())
    or exists (
      select 1
      from public.household_members my
      join public.household_members their on their.household_id = my.household_id
      where my.user_id = (select private.current_user_id())
        and their.user_id = profiles.id
    )
  );

create policy "profiles_update" on public.profiles for update to app_runtime
  using (id = (select private.current_user_id()))
  with check (id = (select private.current_user_id()));

create policy "profiles_delete" on public.profiles for delete to app_runtime
  using (id = (select private.current_user_id()));

alter table public.households enable row level security;
alter table public.households force row level security;

create policy "households_select" on public.households for select to app_runtime
  using (
    private.household_rank(id) is not null
    or owner_id = (select private.current_user_id())
    or exists (
      select 1 from public.household_invitations hi
      where hi.household_id = households.id
        and hi.status = 'pending'
        and hi.invited_email = private.current_user_email()
    )
  );

create policy "households_insert" on public.households for insert to app_runtime
  with check (owner_id = (select private.current_user_id()));

create policy "households_update" on public.households for update to app_runtime
  using (private.household_rank(id) >= 3)
  with check (private.household_rank(id) >= 3);

create policy "households_delete" on public.households for delete to app_runtime
  using (private.household_rank(id) >= 4);

alter table public.household_members enable row level security;
alter table public.household_members force row level security;

create policy "household_members_select" on public.household_members for select to app_runtime
  using (
    user_id = (select private.current_user_id())
    or private.household_rank(household_id) is not null
  );

create policy "household_members_insert" on public.household_members for insert to app_runtime
  with check (
    (
      role = 'owner'
      and user_id = (select private.current_user_id())
      and private.owns_household(household_id)
    )
    or (
      user_id = (select private.current_user_id())
      and exists (
        select 1 from public.household_invitations hi
        where hi.household_id = household_members.household_id
          and hi.role = household_members.role
          and hi.status = 'accepted'
          and hi.invited_email = private.current_user_email()
      )
    )
  );

create policy "household_members_update" on public.household_members for update to app_runtime
  using (
    private.household_rank(household_id) >= 3
    or (
      user_id = (select private.current_user_id())
      and exists (
        select 1 from public.household_invitations hi
        where hi.household_id = household_members.household_id
          and hi.role = household_members.role
          and hi.status = 'accepted'
          and hi.invited_email = private.current_user_email()
      )
    )
  )
  with check (
    private.household_rank(household_id) >= 3
    or (
      user_id = (select private.current_user_id())
      and exists (
        select 1 from public.household_invitations hi
        where hi.household_id = household_members.household_id
          and hi.role = household_members.role
          and hi.status = 'accepted'
          and hi.invited_email = private.current_user_email()
      )
    )
  );

create policy "household_members_delete" on public.household_members for delete to app_runtime
  using (
    user_id = (select private.current_user_id())
    or private.household_rank(household_id) >= 3
  );

alter table public.household_invitations enable row level security;
alter table public.household_invitations force row level security;

create policy "household_invitations_select" on public.household_invitations for select to app_runtime
  using (
    private.household_rank(household_id) >= 3
    or invited_email = private.current_user_email()
  );

create policy "household_invitations_insert" on public.household_invitations for insert to app_runtime
  with check (
    private.household_rank(household_id) >= 3
    and invited_by = (select private.current_user_id())
  );

create policy "household_invitations_update" on public.household_invitations for update to app_runtime
  using (invited_email = private.current_user_email())
  with check (invited_email = private.current_user_email());

create policy "household_invitations_delete" on public.household_invitations for delete to app_runtime
  using (private.household_rank(household_id) >= 3);

alter table public.household_budgets enable row level security;
alter table public.household_budgets force row level security;
create policy "household_budgets_select" on public.household_budgets for select to app_runtime
  using (private.household_rank(household_id) is not null);
create policy "household_budgets_write" on public.household_budgets for all to app_runtime
  using (private.household_rank(household_id) >= 2)
  with check (private.household_rank(household_id) >= 2);

alter table public.household_bills enable row level security;
alter table public.household_bills force row level security;
create policy "household_bills_select" on public.household_bills for select to app_runtime
  using (private.household_rank(household_id) is not null);
create policy "household_bills_insert" on public.household_bills for insert to app_runtime
  with check (private.household_rank(household_id) >= 2 and created_by = (select private.current_user_id()));
create policy "household_bills_update" on public.household_bills for update to app_runtime
  using (private.household_rank(household_id) >= 2)
  with check (private.household_rank(household_id) >= 2);
create policy "household_bills_delete" on public.household_bills for delete to app_runtime
  using (private.household_rank(household_id) >= 2);

alter table public.household_bill_payments enable row level security;
alter table public.household_bill_payments force row level security;
create policy "household_bill_payments_select" on public.household_bill_payments for select to app_runtime
  using (exists (select 1 from public.household_bills hb where hb.id = household_bill_payments.bill_id and private.household_rank(hb.household_id) is not null));
create policy "household_bill_payments_insert" on public.household_bill_payments for insert to app_runtime
  with check (
    paid_by = (select private.current_user_id())
    and exists (select 1 from public.household_bills hb where hb.id = household_bill_payments.bill_id and private.household_rank(hb.household_id) >= 1)
  );
create policy "household_bill_payments_delete" on public.household_bill_payments for delete to app_runtime
  using (
    paid_by = (select private.current_user_id())
    or exists (select 1 from public.household_bills hb where hb.id = household_bill_payments.bill_id and private.household_rank(hb.household_id) >= 2)
  );

alter table public.household_goals enable row level security;
alter table public.household_goals force row level security;
create policy "household_goals_select" on public.household_goals for select to app_runtime
  using (private.household_rank(household_id) is not null);
create policy "household_goals_insert" on public.household_goals for insert to app_runtime
  with check (private.household_rank(household_id) >= 2 and created_by = (select private.current_user_id()));
create policy "household_goals_update" on public.household_goals for update to app_runtime
  using (private.household_rank(household_id) >= 2)
  with check (private.household_rank(household_id) >= 2);
create policy "household_goals_delete" on public.household_goals for delete to app_runtime
  using (private.household_rank(household_id) >= 2);

alter table public.household_goal_contributions enable row level security;
alter table public.household_goal_contributions force row level security;
create policy "household_goal_contributions_select" on public.household_goal_contributions for select to app_runtime
  using (exists (select 1 from public.household_goals hg where hg.id = household_goal_contributions.goal_id and private.household_rank(hg.household_id) is not null));
create policy "household_goal_contributions_insert" on public.household_goal_contributions for insert to app_runtime
  with check (
    contributed_by = (select private.current_user_id())
    and exists (select 1 from public.household_goals hg where hg.id = household_goal_contributions.goal_id and private.household_rank(hg.household_id) >= 1)
  );
create policy "household_goal_contributions_delete" on public.household_goal_contributions for delete to app_runtime
  using (
    contributed_by = (select private.current_user_id())
    or exists (select 1 from public.household_goals hg where hg.id = household_goal_contributions.goal_id and private.household_rank(hg.household_id) >= 2)
  );

alter table public.household_subscriptions enable row level security;
alter table public.household_subscriptions force row level security;
create policy "household_subscriptions_select" on public.household_subscriptions for select to app_runtime
  using (private.household_rank(household_id) is not null);
create policy "household_subscriptions_insert" on public.household_subscriptions for insert to app_runtime
  with check (private.household_rank(household_id) >= 2 and created_by = (select private.current_user_id()));
create policy "household_subscriptions_update" on public.household_subscriptions for update to app_runtime
  using (private.household_rank(household_id) >= 2)
  with check (private.household_rank(household_id) >= 2);
create policy "household_subscriptions_delete" on public.household_subscriptions for delete to app_runtime
  using (private.household_rank(household_id) >= 2);

alter table public.household_subscription_payments enable row level security;
alter table public.household_subscription_payments force row level security;
create policy "household_subscription_payments_select" on public.household_subscription_payments for select to app_runtime
  using (exists (select 1 from public.household_subscriptions hs where hs.id = household_subscription_payments.subscription_id and private.household_rank(hs.household_id) is not null));
create policy "household_subscription_payments_insert" on public.household_subscription_payments for insert to app_runtime
  with check (
    paid_by = (select private.current_user_id())
    and exists (select 1 from public.household_subscriptions hs where hs.id = household_subscription_payments.subscription_id and private.household_rank(hs.household_id) >= 1)
  );
create policy "household_subscription_payments_delete" on public.household_subscription_payments for delete to app_runtime
  using (
    paid_by = (select private.current_user_id())
    or exists (select 1 from public.household_subscriptions hs where hs.id = household_subscription_payments.subscription_id and private.household_rank(hs.household_id) >= 2)
  );

alter table public.household_contribution_targets enable row level security;
alter table public.household_contribution_targets force row level security;
create policy "household_contribution_targets_select" on public.household_contribution_targets for select to app_runtime
  using (private.household_rank(household_id) is not null);
create policy "household_contribution_targets_write" on public.household_contribution_targets for all to app_runtime
  using (private.household_rank(household_id) >= 2)
  with check (private.household_rank(household_id) >= 2);

alter table public.household_contributions enable row level security;
alter table public.household_contributions force row level security;
create policy "household_contributions_select" on public.household_contributions for select to app_runtime
  using (private.household_rank(household_id) is not null);
create policy "household_contributions_insert" on public.household_contributions for insert to app_runtime
  with check (
    recorded_by = (select private.current_user_id())
    and private.household_rank(household_id) >= 1
    and (
      user_id = (select private.current_user_id())
      or private.household_rank(household_id) >= 2
    )
  );
create policy "household_contributions_delete" on public.household_contributions for delete to app_runtime
  using (
    recorded_by = (select private.current_user_id())
    or private.household_rank(household_id) >= 2
  );

alter table public.household_proactive_alerts enable row level security;
alter table public.household_proactive_alerts force row level security;
create policy "household_proactive_alerts_select" on public.household_proactive_alerts for select to app_runtime
  using (private.household_rank(household_id) is not null);
create policy "household_proactive_alerts_write" on public.household_proactive_alerts for all to app_runtime
  using (private.household_rank(household_id) >= 2)
  with check (private.household_rank(household_id) >= 2);

alter table public.expense_groups enable row level security;
alter table public.expense_groups force row level security;
create policy "expense_groups_select" on public.expense_groups for select to app_runtime
  using (
    created_by = (select private.current_user_id())
    or private.is_group_member(id)
  );
create policy "expense_groups_insert" on public.expense_groups for insert to app_runtime
  with check (created_by = (select private.current_user_id()));
create policy "expense_groups_update" on public.expense_groups for update to app_runtime
  using (created_by = (select private.current_user_id()))
  with check (created_by = (select private.current_user_id()));
create policy "expense_groups_delete" on public.expense_groups for delete to app_runtime
  using (created_by = (select private.current_user_id()));

alter table public.group_members enable row level security;
alter table public.group_members force row level security;
create policy "group_members_select" on public.group_members for select to app_runtime
  using (
    user_id = (select private.current_user_id())
    or private.is_group_member(group_id)
  );
create policy "group_members_insert" on public.group_members for insert to app_runtime
  with check (private.is_group_creator(group_id));
create policy "group_members_update" on public.group_members for update to app_runtime
  using (private.is_group_creator(group_id))
  with check (private.is_group_creator(group_id));
create policy "group_members_delete" on public.group_members for delete to app_runtime
  using (private.is_group_creator(group_id));

alter table public.group_expenses enable row level security;
alter table public.group_expenses force row level security;
create policy "group_expenses_select" on public.group_expenses for select to app_runtime
  using (private.is_group_member(group_id));
create policy "group_expenses_insert" on public.group_expenses for insert to app_runtime
  with check (private.is_group_member(group_id) and created_by = (select private.current_user_id()));
create policy "group_expenses_update" on public.group_expenses for update to app_runtime
  using (created_by = (select private.current_user_id()) or private.is_group_creator(group_id))
  with check (private.is_group_member(group_id) and (created_by = (select private.current_user_id()) or private.is_group_creator(group_id)));
create policy "group_expenses_delete" on public.group_expenses for delete to app_runtime
  using (created_by = (select private.current_user_id()) or private.is_group_creator(group_id));

alter table public.group_expense_shares enable row level security;
alter table public.group_expense_shares force row level security;
create policy "group_expense_shares_select" on public.group_expense_shares for select to app_runtime
  using (exists (select 1 from public.group_expenses ge where ge.id = group_expense_shares.group_expense_id and private.is_group_member(ge.group_id)));
create policy "group_expense_shares_write" on public.group_expense_shares for all to app_runtime
  using (exists (select 1 from public.group_expenses ge where ge.id = group_expense_shares.group_expense_id and (ge.created_by = (select private.current_user_id()) or private.is_group_creator(ge.group_id))))
  with check (exists (select 1 from public.group_expenses ge where ge.id = group_expense_shares.group_expense_id and (ge.created_by = (select private.current_user_id()) or private.is_group_creator(ge.group_id))));

alter table public.group_expense_items enable row level security;
alter table public.group_expense_items force row level security;
create policy "group_expense_items_select" on public.group_expense_items for select to app_runtime
  using (exists (select 1 from public.group_expenses ge where ge.id = group_expense_items.group_expense_id and private.is_group_member(ge.group_id)));
create policy "group_expense_items_write" on public.group_expense_items for all to app_runtime
  using (exists (select 1 from public.group_expenses ge where ge.id = group_expense_items.group_expense_id and (ge.created_by = (select private.current_user_id()) or private.is_group_creator(ge.group_id))))
  with check (exists (select 1 from public.group_expenses ge where ge.id = group_expense_items.group_expense_id and (ge.created_by = (select private.current_user_id()) or private.is_group_creator(ge.group_id))));

alter table public.group_expense_item_members enable row level security;
alter table public.group_expense_item_members force row level security;
create policy "group_expense_item_members_select" on public.group_expense_item_members for select to app_runtime
  using (
    exists (
      select 1 from public.group_expense_items gei
      join public.group_expenses ge on ge.id = gei.group_expense_id
      where gei.id = group_expense_item_members.item_id and private.is_group_member(ge.group_id)
    )
  );
create policy "group_expense_item_members_write" on public.group_expense_item_members for all to app_runtime
  using (
    exists (
      select 1 from public.group_expense_items gei
      join public.group_expenses ge on ge.id = gei.group_expense_id
      where gei.id = group_expense_item_members.item_id and (ge.created_by = (select private.current_user_id()) or private.is_group_creator(ge.group_id))
    )
  )
  with check (
    exists (
      select 1 from public.group_expense_items gei
      join public.group_expenses ge on ge.id = gei.group_expense_id
      where gei.id = group_expense_item_members.item_id and (ge.created_by = (select private.current_user_id()) or private.is_group_creator(ge.group_id))
    )
  );

alter table public.group_settlements enable row level security;
alter table public.group_settlements force row level security;
create policy "group_settlements_select" on public.group_settlements for select to app_runtime
  using (private.is_group_member(group_id));
create policy "group_settlements_insert" on public.group_settlements for insert to app_runtime
  with check (private.is_group_member(group_id) and created_by = (select private.current_user_id()));
create policy "group_settlements_delete" on public.group_settlements for delete to app_runtime
  using (created_by = (select private.current_user_id()) or private.is_group_creator(group_id));

alter role app_runtime nobypassrls;
