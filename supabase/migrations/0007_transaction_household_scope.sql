alter table public.transactions add column household_id uuid references public.households(id) on delete set null;

create index transactions_household_id_idx on public.transactions(household_id) where household_id is not null;
