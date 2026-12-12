
alter table public.transactions add column payment_method text;
alter table public.transactions add constraint transactions_payment_method_check
  check (payment_method is null or payment_method in ('cash', 'card', 'bank_transfer', 'mobile_wallet', 'other'));

alter table public.transactions add column subcategory text;

alter table public.transactions add column tags text[] not null default '{}'::text[];

create index transactions_tags_idx on public.transactions using gin(tags);
