-- Slotly Sri Lanka — database setup
-- Run this once in Supabase: Dashboard → SQL Editor → New query → paste → Run.

create extension if not exists pgcrypto;

-- ───────────────────────── Tables ─────────────────────────
create table if not exists public.businesses (
  id            uuid primary key default gen_random_uuid(),
  slug          text unique not null check (slug ~ '^[a-z0-9-]{3,40}$'),
  name          text not null check (char_length(name) between 2 and 80),
  category      text not null default 'Salon',
  tagline       text check (char_length(tagline) <= 120),
  about         text check (char_length(about) <= 1200),
  whatsapp      text not null check (whatsapp ~ '^94[0-9]{9}$'),
  phone         text,
  address       text,
  maps_url      text,
  instagram     text,
  logo_url      text,
  cover_url     text,
  accent        text not null default '#b4532a' check (accent ~ '^#[0-9a-fA-F]{6}$'),
  slot_minutes  int  not null default 30 check (slot_minutes in (15,20,30,45,60)),
  -- keys are weekday numbers (0 = Sunday … 6 = Saturday); value null = closed
  hours         jsonb not null default '{"0":null,"1":["09:00","18:00"],"2":["09:00","18:00"],"3":["09:00","18:00"],"4":["09:00","18:00"],"5":["09:00","18:00"],"6":["09:00","18:00"]}',
  closed_dates  date[] not null default '{}',
  owner_email   text,
  owner_id      uuid references auth.users(id) on delete set null,
  published     boolean not null default true,
  plan          text not null default 'free',
  pro_until     date,
  created_at    timestamptz not null default now()
);
-- Upgrades for databases created before the free plan existed (safe to run again).
alter table public.businesses add column if not exists pro_until date;
alter table public.businesses alter column plan set default 'free';
-- Auto-confirm: bookings are confirmed instantly (slots are already checked), owner can turn it off.
alter table public.businesses add column if not exists auto_confirm boolean not null default true;

create table if not exists public.services (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references public.businesses(id) on delete cascade,
  name          text not null check (char_length(name) between 2 and 80),
  category      text check (char_length(category) <= 40),
  price         int  not null check (price >= 0),
  duration_min  int  not null check (duration_min between 5 and 480),
  description   text check (char_length(description) <= 300),
  active        boolean not null default true,
  sort          int not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists services_business_idx on public.services(business_id);

create table if not exists public.bookings (
  id             uuid primary key default gen_random_uuid(),
  ref            text not null default upper(substr(md5(gen_random_uuid()::text),1,6)),
  business_id    uuid not null references public.businesses(id) on delete cascade,
  service_id     uuid references public.services(id) on delete set null,
  service_name   text not null,
  price          int,
  customer_name  text not null check (char_length(customer_name) between 2 and 60),
  customer_phone text not null check (customer_phone ~ '^94[0-9]{9}$'),
  note           text check (char_length(note) <= 300),
  date           date not null,
  start_time     time not null,
  end_time       time not null,
  status         text not null default 'new' check (status in ('new','confirmed','done','cancelled','no_show')),
  created_at     timestamptz not null default now()
);
create index if not exists bookings_business_date_idx on public.bookings(business_id, date);
-- When the booking was confirmed (instantly by auto-confirm, or when the owner pressed Confirm).
alter table public.bookings add column if not exists confirmed_at timestamptz;

-- ───────────────────────── Security (row level) ─────────────────────────
-- Helper checks used by the rules below. They run with the owner's rights so the
-- rules can look at businesses without exposing private columns to visitors.
create or replace function public.owns_business(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.businesses where id = p_id and owner_id = auth.uid());
$$;
create or replace function public.business_is_published(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.businesses where id = p_id and published);
$$;
create or replace function public.my_business_ids() returns setof text
language sql stable security definer set search_path = public as $$
  select id::text from public.businesses where owner_id = auth.uid();
$$;
revoke all on function public.owns_business(uuid), public.business_is_published(uuid), public.my_business_ids() from public;
grant execute on function public.owns_business(uuid), public.business_is_published(uuid), public.my_business_ids() to anon, authenticated;
alter table public.businesses enable row level security;
alter table public.services   enable row level security;
alter table public.bookings   enable row level security;

-- Column-level access: the public never sees owner_email / owner_id.
revoke all on public.businesses from anon, authenticated;
grant select (id, slug, name, category, tagline, about, whatsapp, phone, address, maps_url, instagram,
              logo_url, cover_url, accent, slot_minutes, hours, closed_dates, published, plan, auto_confirm)
  on public.businesses to anon, authenticated;
grant select (owner_id, pro_until) on public.businesses to authenticated;
-- Owners can edit their details but not slug, plan, published or ownership.
grant update (name, category, tagline, about, whatsapp, phone, address, maps_url, instagram,
              logo_url, cover_url, accent, slot_minutes, hours, closed_dates, auto_confirm)
  on public.businesses to authenticated;

drop policy if exists biz_read on public.businesses;
create policy biz_read on public.businesses for select
  using (published or owner_id = auth.uid());
drop policy if exists biz_update on public.businesses;
create policy biz_update on public.businesses for update
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

revoke all on public.services from anon, authenticated;
grant select on public.services to anon, authenticated;
grant insert, update, delete on public.services to authenticated;

drop policy if exists svc_read on public.services;
create policy svc_read on public.services for select using (
  (active and public.business_is_published(business_id)) or public.owns_business(business_id));
drop policy if exists svc_write on public.services;
create policy svc_write on public.services for all
  using (public.owns_business(business_id)) with check (public.owns_business(business_id));

-- Bookings: no public read or insert. Customers book only through create_booking().
revoke all on public.bookings from anon, authenticated;
grant select on public.bookings to authenticated;
grant update (status) on public.bookings to authenticated;

drop policy if exists bk_owner_read on public.bookings;
create policy bk_owner_read on public.bookings for select using (public.owns_business(business_id));
drop policy if exists bk_owner_update on public.bookings;
create policy bk_owner_update on public.bookings for update
  using (public.owns_business(business_id)) with check (public.owns_business(business_id));

-- ───────────────────────── Functions ─────────────────────────
-- Times already taken on a day (no customer details).
create or replace function public.get_busy(p_slug text, p_date date)
returns table (start_time time, end_time time)
language sql stable security definer set search_path = public as $$
  select bk.start_time, bk.end_time
  from public.bookings bk join public.businesses b on b.id = bk.business_id
  where b.slug = p_slug and b.published and bk.date = p_date
    and bk.status not in ('cancelled','no_show');
$$;

-- Public booking with every check done on the server.
create or replace function public.create_booking(
  p_slug text, p_service_id uuid, p_date date, p_start time,
  p_name text, p_phone text, p_note text default null)
returns json
language plpgsql security definer set search_path = public as $$
declare
  b public.businesses; s public.services; v_end time; v_day jsonb;
  v_today date := (now() at time zone 'Asia/Colombo')::date;
  v_now time := (now() at time zone 'Asia/Colombo')::time;
  v_row public.bookings;
begin
  select * into b from public.businesses where slug = p_slug and published;
  if not found then raise exception 'BUSINESS_NOT_FOUND'; end if;
  select * into s from public.services where id = p_service_id and business_id = b.id and active;
  if not found then raise exception 'SERVICE_NOT_FOUND'; end if;

  p_name := btrim(p_name); p_note := nullif(btrim(coalesce(p_note,'')), '');
  if char_length(p_name) < 2 then raise exception 'NAME_REQUIRED'; end if;
  if p_phone !~ '^94[0-9]{9}$' then raise exception 'PHONE_INVALID'; end if;

  if p_date < v_today or p_date > v_today + 60 then raise exception 'DATE_OUT_OF_RANGE'; end if;
  if p_date = any(b.closed_dates) then raise exception 'CLOSED'; end if;
  v_day := b.hours -> extract(dow from p_date)::int::text;
  if v_day is null or jsonb_typeof(v_day) <> 'array' then raise exception 'CLOSED'; end if;

  v_end := p_start + make_interval(mins => s.duration_min);
  if v_end <= p_start then raise exception 'SLOT_INVALID'; end if;           -- crosses midnight
  if p_start < (v_day->>0)::time or v_end > (v_day->>1)::time then raise exception 'OUTSIDE_HOURS'; end if;
  if extract(epoch from p_start)::int % (b.slot_minutes * 60) <> 0 then raise exception 'SLOT_INVALID'; end if;
  if p_date = v_today and p_start < v_now + interval '15 minutes' then raise exception 'TOO_SOON'; end if;

  -- One booking at a time per business and day, so two people can't take the same slot.
  perform pg_advisory_xact_lock(hashtext(b.id::text || p_date::text));

  if exists (select 1 from public.bookings x where x.business_id = b.id and x.date = p_date
             and x.status not in ('cancelled','no_show')
             and x.start_time < v_end and x.end_time > p_start) then
    raise exception 'SLOT_TAKEN';
  end if;
  if (select count(*) from public.bookings x where x.business_id = b.id and x.customer_phone = p_phone
      and x.created_at > now() - interval '1 day') >= 3 then
    raise exception 'TOO_MANY';
  end if;
  -- Free plan: 30 online bookings a calendar month (Sri Lanka time). Pro: no limit.
  if not public.is_pro(b) and (select count(*) from public.bookings x where x.business_id = b.id
      and (x.created_at at time zone 'Asia/Colombo') >= date_trunc('month', now() at time zone 'Asia/Colombo')) >= 30 then
    raise exception 'LIMIT_REACHED';
  end if;

  insert into public.bookings (business_id, service_id, service_name, price, customer_name,
                               customer_phone, note, date, start_time, end_time, status, confirmed_at)
  values (b.id, s.id, s.name, s.price, p_name, p_phone, p_note, p_date, p_start, v_end,
          case when b.auto_confirm then 'confirmed' else 'new' end,
          case when b.auto_confirm then now() end)
  returning * into v_row;

  return json_build_object('id', v_row.id, 'ref', v_row.ref, 'service_name', v_row.service_name,
    'price', v_row.price, 'date', v_row.date, 'start_time', to_char(v_row.start_time,'HH24:MI'),
    'end_time', to_char(v_row.end_time,'HH24:MI'), 'whatsapp', b.whatsapp, 'business_name', b.name,
    'status', v_row.status);
end $$;

-- Plans: 'free' (limited bookings a month) or 'pro' (unlimited until pro_until; no date = no end).
-- Older businesses set up by hand on 'starter' count as pro.
create or replace function public.is_pro(b public.businesses) returns boolean
language sql stable set search_path = public as $$
  select b.plan in ('pro','starter') and (b.pro_until is null or b.pro_until >= (now() at time zone 'Asia/Colombo')::date);
$$;

-- Words that can't be page addresses (they clash with the site's own pages or look official).
create or replace function public.slug_reserved(p_slug text) returns boolean
language sql immutable as $$
  select p_slug = any (array['index','login','dashboard','b','admin','api','app','www','help','support','pricing',
    'about','terms','privacy','signup','register','slotly','code-lowa','codelowa','css','js','img','assets','media','supabase']);
$$;

-- Is a page address free? Visitors and owners can ask.
create or replace function public.slug_available(p_slug text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_slug ~ '^[a-z0-9-]{3,40}$' and p_slug !~ '^-|-$|--' and not public.slug_reserved(p_slug)
     and not exists (select 1 from public.businesses where slug = p_slug);
$$;

-- Self sign-up: a logged-in owner without a business creates their own page on the free plan.
create or replace function public.create_my_business(p_slug text, p_name text, p_category text, p_whatsapp text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'NOT_LOGGED_IN'; end if;
  if exists (select 1 from public.businesses where owner_id = auth.uid()) then raise exception 'ALREADY_HAS_BUSINESS'; end if;
  p_slug := lower(btrim(p_slug)); p_name := btrim(p_name); p_category := left(coalesce(nullif(btrim(p_category),''),'Salon'), 40);
  if not public.slug_available(p_slug) then raise exception 'SLUG_TAKEN'; end if;
  if char_length(p_name) not between 2 and 80 then raise exception 'NAME_REQUIRED'; end if;
  if p_whatsapp !~ '^94[0-9]{9}$' then raise exception 'PHONE_INVALID'; end if;
  insert into public.businesses (slug, name, category, whatsapp, owner_email, owner_id, plan, published)
  values (p_slug, p_name, p_category, p_whatsapp, auth.email(), auth.uid(), 'free', true)
  returning id into v_id;
  return v_id;
end $$;

-- Links a business to the owner who logs in with the email you set on it.
create or replace function public.claim_business()
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then return null; end if;
  update public.businesses set owner_id = auth.uid()
   where owner_id is null and lower(owner_email) = lower(auth.email())
   returning id into v_id;
  if v_id is null then
    select id into v_id from public.businesses where owner_id = auth.uid() limit 1;
  end if;
  return v_id;
end $$;

revoke all on function public.get_busy(text, date) from public;
revoke all on function public.create_booking(text, uuid, date, time, text, text, text) from public;
revoke all on function public.claim_business() from public;
revoke all on function public.slug_available(text), public.create_my_business(text, text, text, text) from public;
grant execute on function public.slug_available(text) to anon, authenticated;
grant execute on function public.create_my_business(text, text, text, text) to authenticated;
grant execute on function public.get_busy(text, date) to anon, authenticated;
grant execute on function public.create_booking(text, uuid, date, time, text, text, text) to anon, authenticated;
grant execute on function public.claim_business() to authenticated;

-- ───────────────────────── Photo storage ─────────────────────────
insert into storage.buckets (id, name, public) values ('media', 'media', true)
  on conflict (id) do nothing;

drop policy if exists media_owner_insert on storage.objects;
create policy media_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] in (select public.my_business_ids()));
drop policy if exists media_owner_delete on storage.objects;
create policy media_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] in (select public.my_business_ids()));

-- ═════════════ Confirm times ═════════════
-- Stamp confirmed_at the first time an owner confirms a booking.
create or replace function public.stamp_confirmed() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'confirmed' and old.status = 'new' and new.confirmed_at is null then new.confirmed_at := now(); end if;
  return new;
end $$;
drop trigger if exists bookings_stamp_confirmed on public.bookings;
create trigger bookings_stamp_confirmed before update of status on public.bookings
  for each row execute function public.stamp_confirmed();

-- Typical minutes an owner takes to confirm (median of the last 60 days, owner-confirmed bookings only).
-- Null until there are at least 3. Shown on the booking page as "Usually confirms within …".
create or replace function public.reply_minutes(p_business uuid) returns int
language sql stable security definer set search_path = public as $$
  select case when count(*) >= 3 then ceil(percentile_cont(0.5) within group (order by extract(epoch from confirmed_at - created_at) / 60))::int end
  from public.bookings
  where business_id = p_business and confirmed_at is not null and confirmed_at > created_at + interval '5 seconds'
    and created_at > now() - interval '60 days';
$$;
create or replace function public.reply_minutes_for(p_slug text) returns int
language sql stable security definer set search_path = public as $$
  select public.reply_minutes(id) from public.businesses where slug = p_slug and published;
$$;
revoke all on function public.reply_minutes(uuid), public.reply_minutes_for(text) from public;
grant execute on function public.reply_minutes_for(text) to anon, authenticated;

-- ═════════════ Admin (you) ═════════════
-- Only emails in this table can use the admin panel (admin.html). Nobody can read or change
-- this table through the website; add your email once in the SQL Editor (see admin.sql).
create table if not exists public.admins (email text primary key);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.email() is not null and exists (select 1 from public.admins where email = lower(auth.email()));
$$;

-- Every business with its numbers, newest first.
drop function if exists public.admin_overview();
create or replace function public.admin_overview()
returns table (id uuid, slug text, name text, category text, plan text, pro_until date, published boolean,
               owner_email text, whatsapp text, created_at timestamptz, services int, bookings_month int, bookings_total int, last_booking timestamptz,
               auto_confirm boolean, reply_minutes int, waiting int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  return query
  select b.id, b.slug, b.name, b.category, b.plan, b.pro_until, b.published, b.owner_email, b.whatsapp, b.created_at,
    (select count(*)::int from public.services s where s.business_id = b.id and s.active),
    (select count(*)::int from public.bookings x where x.business_id = b.id
       and (x.created_at at time zone 'Asia/Colombo') >= date_trunc('month', now() at time zone 'Asia/Colombo')),
    (select count(*)::int from public.bookings x where x.business_id = b.id),
    (select max(x.created_at) from public.bookings x where x.business_id = b.id),
    b.auto_confirm,
    public.reply_minutes(b.id),
    (select count(*)::int from public.bookings x where x.business_id = b.id and x.status = 'new'
       and x.date >= (now() at time zone 'Asia/Colombo')::date)
  from public.businesses b
  order by b.created_at desc;
end $$;

-- Add Pro time (months), counting from today or from the current end date if still active.
create or replace function public.admin_add_pro(p_slug text, p_months int) returns date
language plpgsql security definer set search_path = public as $$
declare v date;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if p_months not between 1 and 36 then raise exception 'BAD_MONTHS'; end if;
  update public.businesses
     set plan = 'pro',
         pro_until = (greatest(coalesce(case when plan in ('pro','starter') then pro_until end, current_date), current_date) + make_interval(months => p_months))::date
   where slug = p_slug returning pro_until into v;
  if v is null then raise exception 'BUSINESS_NOT_FOUND'; end if;
  return v;
end $$;

create or replace function public.admin_set_free(p_slug text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  update public.businesses set plan = 'free', pro_until = null where slug = p_slug;
  if not found then raise exception 'BUSINESS_NOT_FOUND'; end if;
end $$;

create or replace function public.admin_set_published(p_slug text, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  update public.businesses set published = p_on where slug = p_slug;
  if not found then raise exception 'BUSINESS_NOT_FOUND'; end if;
end $$;

revoke all on function public.is_admin(), public.admin_overview(), public.admin_add_pro(text, int),
  public.admin_set_free(text), public.admin_set_published(text, boolean) from public;
grant execute on function public.is_admin(), public.admin_overview(), public.admin_add_pro(text, int),
  public.admin_set_free(text), public.admin_set_published(text, boolean) to authenticated;
