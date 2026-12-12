
alter table public.profiles
  add column exchange_rate_preference text not null default 'manual'
    check (exchange_rate_preference in ('manual', 'automatic'));

alter table public.transactions
  add column original_currency text,
  add column original_amount_cents bigint,
  add column exchange_rate numeric,
  add column rate_date date,
  add column rate_source text check (rate_source in ('manual', 'automatic'));

alter table public.transactions add constraint transactions_original_currency_group_check check (
  (original_currency is null) = (original_amount_cents is null)
  and (original_currency is null) = (exchange_rate is null)
  and (original_currency is null) = (rate_date is null)
  and (original_currency is null) = (rate_source is null)
);
