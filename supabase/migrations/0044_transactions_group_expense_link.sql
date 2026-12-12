-- A Splitly (group) expense records the logging member's own share as a personal
-- transaction. This link keeps the two in sync: deleting the group expense removes
-- that member's personal copy, and edits to its description/category/date carry over.
alter table public.transactions
  add column group_expense_id uuid references public.group_expenses(id) on delete cascade;

create index transactions_group_expense_id_idx on public.transactions(group_expense_id)
  where group_expense_id is not null;
