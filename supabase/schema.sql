-- Run this SQL once in your Supabase Dashboard -> SQL Editor -> New Query

create table if not exists public.payments (
  id uuid primary key,
  reference text not null unique,
  event_type text not null,
  status text not null,
  amount numeric(14, 2) not null default 0,
  currency text not null default 'NGN',
  payer_name text,
  payer_email text,
  payer_phone text,
  payer_id text,
  tax_type text,
  channel text,
  provider text,
  paid_at timestamptz not null,
  received_at timestamptz not null default now(),
  signature_valid boolean,
  source_ip text,
  headers_json text,
  raw_payload text not null,
  is_test boolean not null default false,
  delivery_count integer not null default 1
);

create index if not exists idx_payments_paid_at on public.payments (paid_at desc);
create index if not exists idx_payments_received_at on public.payments (received_at desc);
create index if not exists idx_payments_status on public.payments (status);

create table if not exists public.webhook_logs (
  id uuid primary key,
  method text not null,
  path text not null,
  status_code integer not null,
  signature_valid boolean,
  source_ip text,
  headers_json text,
  raw_body text not null,
  error_message text,
  payment_id uuid,
  deduplicated boolean not null default false,
  received_at timestamptz not null default now()
);

create index if not exists idx_webhook_logs_received_at on public.webhook_logs (received_at desc);

-- Lock down direct public client access; the Next.js server routes use SUPABASE_SERVICE_ROLE_KEY.
alter table public.payments enable row level security;
alter table public.webhook_logs enable row level security;
