-- The renewal date as it stood before a payment, so undoing that payment can put it back exactly. Paying does not
-- always move the date, and afterwards the two cases look the same. Null on payments made before this column existed.
alter table public.subscription_payments add column if not exists previous_billing_date date;
alter table public.household_subscription_payments add column if not exists previous_billing_date date;
