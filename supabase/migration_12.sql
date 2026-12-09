-- migration_12: checkout risk rules, COD token, call-check marks. Safe to run more than once.

-- 1) New order fields. Risk data goes in its OWN table (order_risk, service-role only): the orders table can be read by the
--    customer who owns the order, so nothing about risk may be stored on it.
alter table public.orders add column if not exists idem_key text;
create unique index if not exists orders_idem_key on public.orders(idem_key) where idem_key is not null;
create table if not exists public.order_risk (
  order_id uuid primary key references public.orders(id) on delete cascade,
  created_at timestamptz not null default now(),
  risk_verdict text,                                   -- 'risky' | 'ok' | null (rules were off)
  risk_reasons jsonb not null default '[]'::jsonb,     -- staff-only text lines
  risk_mode text,                                      -- on | record | off, at the time of the order
  token_required boolean not null default false,
  token_amount int not null default 0,
  token_refund_due boolean not null default false,     -- cancelled before shipping after a token was paid: refund MANUALLY
  ip_hash text,                                        -- salted hash only, never the raw IP
  risk_timing jsonb,                                   -- {secsToCheckout, secsToAdd, secsOnForm, reopens, direct}
  address_distance_km numeric,
  cod_pin_available boolean, cod_pin_source text,
  google_down boolean not null default false,
  call_done boolean not null default false, call_note text, call_by text, call_at timestamptz
);
create index if not exists order_risk_verdict_idx on public.order_risk(created_at desc) where risk_verdict = 'risky';
create index if not exists order_risk_iphash_idx on public.order_risk(ip_hash, created_at desc) where ip_hash is not null;
alter table public.order_risk enable row level security;   -- no policies: service role only

-- 2) More order statuses
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (status in
  ('pending_payment','paid','processing','shipped','out_for_delivery','delivered','cancelled','refunded','rto','refused'));
alter table public.orders add column if not exists status_reason text;
alter table public.orders add column if not exists delivery_outcome text check (delivery_outcome in ('rto','refused'));   -- how a shipped order ended badly (set from the order page)
alter table public.orders add column if not exists status_at timestamptz;

-- 3) Per-phone marks (Trusted / Always flag) and audit trail
create table if not exists public.phone_marks (
  phone text primary key,                 -- last 10 digits
  mark text not null check (mark in ('trusted','always_risky')),
  by_user text, created_at timestamptz not null default now()
);
create table if not exists public.risk_audit (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  order_id uuid, phone text, action text not null, note text, by_user text
);
create index if not exists risk_audit_order_idx on public.risk_audit(order_id, created_at desc);

-- 4) Verdict saved when the customer picks COD (before the order exists); also used for the Risky checkouts view
create table if not exists public.checkout_risk (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  phone text, vid text, ip_hash text, total int,
  verdict text, reasons jsonb not null default '[]'::jsonb, token_required boolean not null default false, advance int not null default 0, mode text
);
create index if not exists checkout_risk_idx on public.checkout_risk(created_at desc);

-- 5) COD-by-PIN answers from a courier (cache). Filled only once a courier is connected.
create table if not exists public.cod_pin_cache (
  pin text primary key, available boolean not null, source text, checked_at timestamptz not null default now()
);

-- Risk rule settings live in their OWN table (site_settings is readable with the public key; this one is service-role only).
create table if not exists public.risk_settings (key text primary key, value jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
alter table public.risk_settings enable row level security;

alter table public.phone_marks enable row level security;
alter table public.risk_audit enable row level security;
alter table public.checkout_risk enable row level security;
alter table public.cod_pin_cache enable row level security;   -- server (service role) only
