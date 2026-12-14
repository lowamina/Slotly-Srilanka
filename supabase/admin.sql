-- Slotly admin queries. Run them in Supabase → SQL Editor when you need them.
-- Most of this is now in the admin panel (admin.html). These stay as a backup.

-- ── 0. Make yourself admin (run once, with the email you log in with) ──
insert into public.admins (email) values (lower('your-email@example.com')) on conflict do nothing;

-- ── 1. See every business, newest first, with this month's bookings ──
select b.slug, b.name, b.category, b.plan, b.pro_until, b.owner_email, b.whatsapp, b.created_at::date as joined,
       (select count(*) from public.bookings x where x.business_id = b.id
         and (x.created_at at time zone 'Asia/Colombo') >= date_trunc('month', now() at time zone 'Asia/Colombo')) as bookings_this_month
from public.businesses b
order by b.created_at desc;

-- ── 2. Upgrade to Pro after the owner pays (change the slug) ──
-- Monthly: Pro for 1 month from today (or from their current end date if still active).
update public.businesses
   set plan = 'pro',
       pro_until = greatest(coalesce(pro_until, current_date), current_date) + interval '1 month'
 where slug = 'their-slug';

-- Yearly: change '1 month' above to '1 year'.

-- ── 3. Free owners close to the limit (good people to message about Pro) ──
select b.slug, b.name, b.whatsapp, count(x.*) as bookings_this_month
from public.businesses b join public.bookings x on x.business_id = b.id
where b.plan = 'free'
  and (x.created_at at time zone 'Asia/Colombo') >= date_trunc('month', now() at time zone 'Asia/Colombo')
group by b.id having count(x.*) >= 20
order by 4 desc;

-- ── 4. Pro plans ending in the next 7 days (send a reminder) ──
select slug, name, whatsapp, pro_until from public.businesses
where plan = 'pro' and pro_until between current_date and current_date + 7
order by pro_until;

-- ── 5. Hide a page (spam or abuse). Set back to true to show it again. ──
update public.businesses set published = false where slug = 'their-slug';
