alter table public.debt_payments add column idempotency_key uuid;
alter table public.debt_payments add constraint debt_payments_debt_id_idempotency_key_key unique (debt_id, idempotency_key);
