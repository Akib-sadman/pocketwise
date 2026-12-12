alter table public.receipts
  add column merchant text,
  add column receipt_date date,
  add column currency text not null default 'BDT',
  add column subtotal_cents bigint,
  add column tax_cents bigint,
  add column total_cents bigint,
  add column payment_method text,
  add column line_items jsonb not null default '[]'::jsonb,
  add column field_confidence jsonb not null default '{}'::jsonb,
  add column raw_ocr_text text,
  add column raw_ocr_response jsonb,
  add column image_sha256 text not null,
  add column status text not null default 'pending' check (status in ('pending', 'converted', 'dismissed')),
  add column mime_type text not null,
  add column file_size_bytes integer not null;

create index receipts_user_hash_idx on public.receipts(user_id, image_sha256);
create index receipts_user_status_idx on public.receipts(user_id, status);
create index receipts_user_date_idx on public.receipts(user_id, receipt_date);
