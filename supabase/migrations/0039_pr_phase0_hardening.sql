
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end
$$;

create index if not exists account_reconciliations_user_id_idx on public.account_reconciliations (user_id);
create index if not exists group_expenses_created_by_idx on public.group_expenses (created_by);
create index if not exists group_settlements_created_by_idx on public.group_settlements (created_by);
create index if not exists household_bill_payments_paid_by_idx on public.household_bill_payments (paid_by);
create index if not exists household_bills_created_by_idx on public.household_bills (created_by);
create index if not exists household_contribution_targets_user_id_idx on public.household_contribution_targets (user_id);
create index if not exists household_contributions_recorded_by_idx on public.household_contributions (recorded_by);
create index if not exists household_contributions_user_id_idx on public.household_contributions (user_id);
create index if not exists household_goal_contributions_contributed_by_idx on public.household_goal_contributions (contributed_by);
create index if not exists household_goals_created_by_idx on public.household_goals (created_by);
create index if not exists household_invitations_invited_by_idx on public.household_invitations (invited_by);
create index if not exists household_subscription_payments_paid_by_idx on public.household_subscription_payments (paid_by);
create index if not exists household_subscriptions_created_by_idx on public.household_subscriptions (created_by);
create index if not exists transactions_receipt_id_idx on public.transactions (receipt_id);
