-- migration_9: address check (Part A). Safe to run more than once.
alter table public.orders add column if not exists address_lat double precision;
alter table public.orders add column if not exists address_lng double precision;
alter table public.orders add column if not exists address_source text;            -- gps | google | typed
alter table public.orders add column if not exists google_pin text;                -- the PIN Google returned for the pinned location
alter table public.orders add column if not exists address_check text;             -- pass | flag
alter table public.orders add column if not exists address_reasons text[];         -- plain-English reasons for a flag
alter table public.orders add column if not exists address_confirm_sent_at timestamptz;
create index if not exists orders_address_check_idx on public.orders(address_check) where address_check = 'flag';
