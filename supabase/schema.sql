-- =====================================================================
-- TAEKEN STORE: database schema. Run ONCE in Supabase → SQL Editor.
-- Safe to re-run: uses IF NOT EXISTS / OR REPLACE where possible.
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------- helpers ----------
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz default now()
);

create or replace function public.is_admin() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- every auth user gets a customers row (used to link orders by email)
create table if not exists public.customers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  created_at timestamptz default now()
);
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.customers(user_id, email) values (new.id, lower(new.email)) on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- content ----------
create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now()
);

create table if not exists public.tags (          -- labels like "New Drop", "Bestseller"
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  bg text not null default '#D7262B',
  fg text not null default '#FFFFFF',
  sort_order int not null default 0
);

create table if not exists public.colors (        -- colour options for products
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  hex text not null default '#0B0B0B',
  sort_order int not null default 0
);

create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  kanji text default '',
  image text default '',
  position text default '50% 50%',
  show_home boolean not null default true,
  active boolean not null default true,
  sort_order int not null default 0
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique not null,
  price int not null check (price >= 0),            -- rupees
  compare_price int,                                -- optional strike-through price
  description text default '',
  details text default '',                          -- one bullet per line
  images text[] not null default '{}',              -- first = main transparent PNG
  colors text[] not null default '{}',              -- colour slugs
  tags text[] not null default '{}',                -- tag slugs
  sizes jsonb not null default '{}'::jsonb,         -- {"6": 10, "7": 0, ...} = stock per UK size
  collection_id uuid references public.collections(id) on delete set null,
  active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz default now()
);
create index if not exists products_collection_idx on public.products(collection_id);

create table if not exists public.slides (        -- hero slider
  id uuid primary key default gen_random_uuid(),
  kicker text default '',
  title text not null default '',                   -- use | for a line break
  cta_text text default 'Shop now',
  link text default '/collections/all',
  image text default '',
  image_mobile text default '',
  position text default '50% 50%',
  active boolean not null default true,
  sort_order int not null default 0
);

create table if not exists public.blocks (        -- homepage sections: order + on/off + content
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('hero','products','banner','collections','story','image')),
  title text not null default '',                   -- admin label
  enabled boolean not null default true,
  sort_order int not null default 0,
  config jsonb not null default '{}'::jsonb
);

create table if not exists public.pages (         -- editable legal/policy page overrides
  slug text primary key,
  title text not null,
  body text not null,
  updated_at timestamptz default now()
);

-- ---------- commerce ----------
create sequence if not exists public.order_seq start 1001;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text unique not null default ('TK-' || nextval('public.order_seq')),
  user_id uuid references auth.users(id) on delete set null,
  email text not null,
  phone text,
  name text,
  shipping_address jsonb not null default '{}'::jsonb,
  items jsonb not null default '[]'::jsonb,         -- snapshot: id,name,size,qty,price,image
  subtotal int not null default 0,
  shipping int not null default 0,
  total int not null default 0,
  status text not null default 'pending_payment'
    check (status in ('pending_payment','paid','processing','shipped','out_for_delivery','delivered','cancelled','refunded','rto','refused')),
  razorpay_order_id text,
  razorpay_payment_id text,
  courier text,
  tracking_number text,
  tracking_url text,
  notes text,
  paid_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz default now()
);
create index if not exists orders_user_idx on public.orders(user_id);
create index if not exists orders_email_idx on public.orders(lower(email));
create index if not exists orders_rzp_idx on public.orders(razorpay_order_id);

create table if not exists public.wishlist (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz default now(),
  primary key (user_id, product_id)
);

create table if not exists public.messages (      -- contact + complaint forms
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('contact','complaint')),
  name text, email text, phone text,
  order_number text, category text, subject text,
  message text not null,
  status text not null default 'new' check (status in ('new','in_progress','resolved')),
  created_at timestamptz default now()
);

-- atomic stock decrement (called by the server after payment)
create or replace function public.decrement_stock(p_id uuid, p_size text, p_qty int) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.products
     set sizes = jsonb_set(sizes, array[p_size],
         to_jsonb(greatest(coalesce((sizes->>p_size)::int, 0) - p_qty, 0)))
   where id = p_id and sizes ? p_size;
end $$;
revoke all on function public.decrement_stock(uuid, text, int) from public, anon, authenticated;

-- ---------- Row Level Security ----------
alter table public.admins        enable row level security;
alter table public.customers     enable row level security;
alter table public.site_settings enable row level security;
alter table public.tags          enable row level security;
alter table public.colors        enable row level security;
alter table public.collections   enable row level security;
alter table public.products      enable row level security;
alter table public.slides        enable row level security;
alter table public.blocks        enable row level security;
alter table public.pages         enable row level security;
alter table public.orders        enable row level security;
alter table public.wishlist      enable row level security;
alter table public.messages      enable row level security;

-- public (storefront) can read content
drop policy if exists "public read settings"    on public.site_settings; create policy "public read settings"    on public.site_settings for select using (true);
drop policy if exists "public read tags"        on public.tags;          create policy "public read tags"        on public.tags          for select using (true);
drop policy if exists "public read colors"      on public.colors;        create policy "public read colors"      on public.colors        for select using (true);
drop policy if exists "public read collections" on public.collections;   create policy "public read collections" on public.collections   for select using (active);
drop policy if exists "public read products"    on public.products;      create policy "public read products"    on public.products      for select using (active);
drop policy if exists "public read slides"      on public.slides;        create policy "public read slides"      on public.slides        for select using (active);
drop policy if exists "public read blocks"      on public.blocks;        create policy "public read blocks"      on public.blocks        for select using (enabled);
drop policy if exists "public read pages"       on public.pages;         create policy "public read pages"       on public.pages         for select using (true);

-- admins can do everything on content (the admin panel also checks this server-side)
do $$ declare t text; begin
  foreach t in array array['site_settings','tags','colors','collections','products','slides','blocks','pages','orders','messages','customers'] loop
    execute format('drop policy if exists "admin all %1$s" on public.%1$s', t);
    execute format('create policy "admin all %1$s" on public.%1$s for all using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

-- a user can see their own admin row (needed for the admin check) and own data
drop policy if exists "self admin row" on public.admins;
create policy "self admin row" on public.admins for select using (user_id = auth.uid());
drop policy if exists "own customer row" on public.customers;
create policy "own customer row" on public.customers for select using (user_id = auth.uid());
drop policy if exists "own orders" on public.orders;
create policy "own orders" on public.orders for select using (user_id = auth.uid());
drop policy if exists "own wishlist" on public.wishlist;
create policy "own wishlist" on public.wishlist for all using (user_id = auth.uid()) with check (user_id = auth.uid());
-- NOTE: orders and messages are only ever written by the server (service role key), never by the browser.

-- ---------- Storage (product / banner images) ----------
insert into storage.buckets (id, name, public) values ('media', 'media', true) on conflict (id) do nothing;
drop policy if exists "media public read" on storage.objects;
create policy "media public read" on storage.objects for select using (bucket_id = 'media');
drop policy if exists "media admin write" on storage.objects;
create policy "media admin write" on storage.objects for insert with check (bucket_id = 'media' and public.is_admin());
drop policy if exists "media admin update" on storage.objects;
create policy "media admin update" on storage.objects for update using (bucket_id = 'media' and public.is_admin());
drop policy if exists "media admin delete" on storage.objects;
create policy "media admin delete" on storage.objects for delete using (bucket_id = 'media' and public.is_admin());

-- ================= migration 2 (also in migration_2.sql) =================

-- ---- products: more fields ----
alter table public.products
  add column if not exists sku text,
  add column if not exists barcode text,
  add column if not exists vendor text default 'Taeken',
  add column if not exists product_type text default '',
  add column if not exists cost_price int,
  add column if not exists weight_g int,
  add column if not exists seo_title text default '',
  add column if not exists seo_description text default '',
  add column if not exists long_description text default '',   -- story section; supports ![alt](image-url)
  add column if not exists low_stock int not null default 3,
  add column if not exists featured boolean not null default false,
  add column if not exists collection_ids uuid[] not null default '{}';  -- a product can sit in many collections
create index if not exists products_collection_ids_idx on public.products using gin (collection_ids);
update public.products set collection_ids = array[collection_id] where collection_id is not null and collection_ids = '{}';

-- ---- orders: COD + discounts ----
alter table public.orders
  add column if not exists payment_method text not null default 'online',   -- 'online' | 'cod'
  add column if not exists amount_paid int not null default 0,              -- collected online
  add column if not exists amount_due int not null default 0,               -- cash to collect on delivery (COD)
  add column if not exists discount int not null default 0,
  add column if not exists discount_code text;

-- ---- discount codes ----
create table if not exists public.discounts (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  type text not null default 'percent' check (type in ('percent','flat')),
  value int not null default 10,
  min_order int not null default 0,
  max_uses int,                       -- empty = unlimited
  used int not null default 0,
  expires_at timestamptz,
  active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz default now()
);
alter table public.discounts enable row level security;   -- server (service role) only

-- admin policy on the new table
drop policy if exists "admin all discounts" on public.discounts;
create policy "admin all discounts" on public.discounts for all using (public.is_admin()) with check (public.is_admin());

-- bump a discount's use counter (called by the server after payment)
create or replace function public.use_discount(p_code text) returns void
language sql security definer set search_path = public as $$
  update public.discounts set used = used + 1 where code = upper(p_code);
$$;
revoke all on function public.use_discount(text) from public, anon, authenticated;

-- welcome code to try out (delete or edit in Admin -> Discount codes)
insert into public.discounts (code, type, value, min_order) values ('WELCOME10','percent',10,0) on conflict (code) do nothing;

-- migration 3
alter table public.products add column if not exists extra_images text[] not null default '{}';
-- Taeken migration 4: free shipping above Rs 1,499 and delivery in 3-4 working days. Safe to run more than once.
insert into public.site_settings(key,value) values
 ('free_shipping_min','1499'::jsonb),
 ('delivery_days','"3–4 business days"'::jsonb),
 ('ticker','["Free shipping above ₹1,499", "Drop 01 is live", "Make your mark", "街 Street series 001"]'::jsonb)
on conflict (key) do update set value=excluded.value, updated_at=now();

-- Taeken migration 5: "Large image" homepage block (placed right after the products row). Safe to run more than once.
alter table public.blocks drop constraint if exists blocks_type_check;
alter table public.blocks add constraint blocks_type_check check (type in ('hero','products','banner','collections','story','image'));
insert into public.blocks(type, title, enabled, sort_order, config)
select 'image','Large image',true,25,'{"image":"","image_mobile":"","fit":"contain","caption":"","link":"","alt":""}'::jsonb
where not exists (select 1 from public.blocks where type='image');
-- Taeken migration 6: WhatsApp OTP for pure-COD orders. Safe to run more than once.
create table if not exists public.otp_codes (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  ip text,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists otp_codes_phone_idx on public.otp_codes (phone, created_at desc);
alter table public.otp_codes enable row level security;   -- no policies: only the server (service role) can touch it
alter table public.orders add column if not exists phone_verified boolean not null default false;

-- ===== migration_9 (address check) =====
-- migration_9: address check (Part A). Safe to run more than once.
alter table public.orders add column if not exists address_lat double precision;
alter table public.orders add column if not exists address_lng double precision;
alter table public.orders add column if not exists address_source text;            -- gps | google | typed
alter table public.orders add column if not exists google_pin text;                -- the PIN Google returned for the pinned location
alter table public.orders add column if not exists address_check text;             -- pass | flag
alter table public.orders add column if not exists address_reasons text[];         -- plain-English reasons for a flag
alter table public.orders add column if not exists address_confirm_sent_at timestamptz;
create index if not exists orders_address_check_idx on public.orders(address_check) where address_check = 'flag';

-- ===== migration_10 (visitors + Clarity) =====
-- migration_10: visitors + Microsoft Clarity links (Part B). Safe to run more than once. Run after migration_9 (order does not matter technically).
-- One row per browser (visitor id). It holds NO name, phone, email or address, so one visitor can be deleted on its own later.
create table if not exists public.visitors (
  vid text primary key,
  no bigint generated always as identity,           -- shown to admin as "Visitor 123"
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  landing text, source text, device text, city text,
  pages int not null default 0,
  seconds int not null default 0,
  last_action text,                                  -- view_home | view_product | view_other | add_to_bag | checkout | purchase
  orders text[] not null default '{}'                -- order numbers placed by this visitor
);
create index if not exists visitors_last_seen_idx on public.visitors(last_seen desc);
create index if not exists visitors_no_idx on public.visitors(no);
alter table public.visitors enable row level security;   -- no policies: only the server (service role) can read or write

alter table public.orders add column if not exists visitor_id text;
alter table public.checkouts add column if not exists vid text;
create index if not exists orders_visitor_idx on public.orders(visitor_id);
create index if not exists site_events_vid_idx on public.site_events(vid, created_at);

-- One round trip per beacon: save the traffic event AND update the visitor row.
create or replace function public.track_event(p_id uuid, p_sid text, p_vid text, p_type text, p_path text, p_ref text, p_source text, p_device text, p_city text, p_region text, p_country text, p_action text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_id is null then
    insert into site_events(sid, vid, type, path, ref, source, device, city, region, country) values (p_sid, p_vid, p_type, p_path, p_ref, p_source, p_device, p_city, p_region, p_country);
  else
    insert into site_events(id, sid, vid, type, path, ref, source, device, city, region, country) values (p_id, p_sid, p_vid, p_type, p_path, p_ref, p_source, p_device, p_city, p_region, p_country);
  end if;
  if coalesce(p_vid, '') <> '' then
    insert into visitors(vid, landing, source, device, city, pages, last_action)
      values (p_vid, p_path, p_source, p_device, p_city, case when p_type = 'view' then 1 else 0 end, p_action)
    on conflict (vid) do update set
      last_seen = now(),
      pages = visitors.pages + case when p_type = 'view' then 1 else 0 end,
      city = coalesce(visitors.city, excluded.city),
      last_action = case when visitors.last_action = 'purchase' then 'purchase' else excluded.last_action end;
  end if;
end $$;

-- "Time on site": add the seconds from a leave ping to the page's event and to the visitor.
create or replace function public.track_leave(p_pid uuid, p_vid text, p_dur int)
returns void language plpgsql security definer set search_path = public as $$
begin
  update site_events set duration = p_dur where id = p_pid;
  if coalesce(p_vid, '') <> '' then update visitors set seconds = seconds + p_dur, last_seen = now() where vid = p_vid; end if;
end $$;

-- An order was placed by this visitor.
create or replace function public.visitor_order(p_vid text, p_order text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into visitors(vid, orders, last_action, pages) values (p_vid, array[p_order], 'purchase', 0)
  on conflict (vid) do update set last_action = 'purchase', last_seen = now(),
    orders = case when p_order = any(visitors.orders) then visitors.orders else array_append(visitors.orders, p_order) end;
end $$;

revoke all on function public.track_event(uuid, text, text, text, text, text, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.track_leave(uuid, text, int) from public, anon, authenticated;
revoke all on function public.visitor_order(text, text) from public, anon, authenticated;
grant execute on function public.track_event(uuid, text, text, text, text, text, text, text, text, text, text, text) to service_role;
grant execute on function public.track_leave(uuid, text, int) to service_role;
grant execute on function public.visitor_order(text, text) to service_role;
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

-- migration_12 (risk rules, COD token) is kept in supabase/migration_12.sql: run that file on an existing database.
