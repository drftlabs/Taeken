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
