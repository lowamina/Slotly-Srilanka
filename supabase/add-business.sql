-- Add a new Slotly customer. Copy this, change the values, run it in the SQL Editor.
-- The owner then signs up on /login.html with the SAME email as owner_email,
-- and the business is linked to them automatically.

with b as (
  insert into public.businesses (slug, name, category, tagline, whatsapp, address, owner_email, hours, slot_minutes)
  values (
    'salonboss',                          -- page address: slotlysrilanka.lk/salonboss (a–z, 0–9, dashes)
    'Salon Boss',
    'Salon',
    'Hair, beauty and grooming',
    '94716816925',                         -- WhatsApp: 94 + 9 digits, no plus or spaces
    'Add address here',
    'owner@example.com',                   -- the owner's login email
    '{"0":null,"1":["09:00","19:00"],"2":["09:00","19:00"],"3":["09:00","19:00"],"4":["09:00","19:00"],"5":["09:00","19:00"],"6":["09:00","19:00"]}',
    30
  )
  returning id
)
insert into public.services (business_id, name, category, price, duration_min, sort)
select b.id, s.name, s.category, s.price, s.duration_min, s.sort
from b, (values
  ('Haircut',        'Women', 2500, 45, 1),
  ('Hair colour',    'Women', 8500, 120, 2),
  ('Haircut',        'Men',   1200, 30, 3),
  ('Beard trim',     'Men',    600, 15, 4)
) as s(name, category, price, duration_min, sort);
