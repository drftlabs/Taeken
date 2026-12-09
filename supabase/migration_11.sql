-- Taeken migration 11: WhatsApp order messages, customer order-edit link, abandoned-cart WhatsApp reminder.
-- Safe to run more than once. Run AFTER migration_10.sql.

-- 1) A private edit/tracking link for every order (the long random value IS the login for that one order)
alter table public.orders add column if not exists edit_token text;
update public.orders set edit_token = replace(gen_random_uuid()::text, '-', '') where edit_token is null;
alter table public.orders alter column edit_token set default replace(gen_random_uuid()::text, '-', '');
create unique index if not exists orders_edit_token_idx on public.orders(edit_token);

-- 2) What was sent, and edits made by the customer
alter table public.orders add column if not exists wa_placed_at timestamptz;
alter table public.orders add column if not exists wa_shipped_at timestamptz;
alter table public.orders add column if not exists wa_delivered_at timestamptz;
alter table public.orders add column if not exists edit_count int not null default 0;
alter table public.orders add column if not exists edited_at timestamptz;

create table if not exists public.order_edits (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  created_at timestamptz not null default now(),
  changes jsonb not null default '[]'::jsonb,       -- list of plain-language lines
  old_total int, new_total int,
  refund_due int not null default 0,                -- prepaid money to give back MANUALLY
  extra_due int not null default 0,                 -- extra cash to collect on delivery
  seen boolean not null default false
);
create index if not exists order_edits_order_idx on public.order_edits(order_id, created_at desc);
create index if not exists order_edits_unseen_idx on public.order_edits(seen) where seen = false;
alter table public.order_edits enable row level security;   -- server (service role) only

-- 3) Abandoned-cart WhatsApp reminder
alter table public.checkouts add column if not exists wa_optin boolean not null default false;
alter table public.checkouts add column if not exists wa_sent_at timestamptz;
alter table public.checkouts add column if not exists wa_code text;
alter table public.checkouts add column if not exists wa_error text;
create index if not exists checkouts_wa_idx on public.checkouts(updated_at) where wa_sent_at is null and wa_optin = true;
