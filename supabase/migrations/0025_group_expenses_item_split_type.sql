alter table public.group_expenses drop constraint group_expenses_split_type_check;
alter table public.group_expenses add constraint group_expenses_split_type_check
  check (split_type in ('equal', 'exact', 'percentage', 'item'));
