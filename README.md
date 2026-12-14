# Slotly Sri Lanka — booking pages for local businesses

A business gets its own page (e.g. `slotlysrilanka.lk/salonboss`) with services, prices, hours and photos. Customers pick a service, date and free time and book. The booking is saved, shows in the owner's dashboard, and is sent to the owner on WhatsApp. Owners change prices, hours and photos themselves.

**Self-serve:** owners sign up on their own, a 4-step setup wizard creates their page in about 5 minutes, and they start on the Free plan (30 online bookings a month). Pro (unlimited) is paid by bank transfer and switched on by you.

Plain HTML, CSS and JavaScript. No build step. Database and login: Supabase.

## Files

| File | What it is |
| --- | --- |
| `index.html` | Slotly's own sales page (and forwards `/slug` links to the business page) |
| `b.html` | A business's public booking page (`b.html?s=salonboss`) |
| `login.html` | Owner login, sign-up and password reset |
| `admin.html` | Your admin panel (only emails in `public.admins` can use it) |
| `dashboard.html` | Owner dashboard: setup wizard for new owners, bookings, services, hours, page details, share link and QR, plan |
| `js/config.js` | **Settings: demo or live mode, Supabase keys, your WhatsApp, prices, bank details** |
| `js/setup.js` | The first-time setup wizard |
| `js/store.js` | Data layer (demo = browser storage, live = Supabase) |
| `js/util.js` | Helpers: Sri Lanka time, free-slot maths, phone numbers |
| `supabase/schema.sql` | Database tables, security rules and booking function |
| `supabase/add-business.sql` | Template to add a customer by hand (optional now) |
| `supabase/admin.sql` | Your admin queries: all signups, upgrade to Pro, who's near the limit, renewals |

## 1. Try it now (demo mode)

`js/config.js` ships with `MODE: 'demo'`. Everything runs in the browser with a sample salon.

- Booking page: `b.html?s=glow-demo`
- Owner dashboard: `login.html` → `demo@slotly.lk` / `demo1234`

You can also click **Create account** with any email to try the setup wizard. Data stays in that browser only.

## 2. Go live

### a) Supabase (database + login)
1. Create a free project at supabase.com (region: Singapore or Mumbai, closest to Sri Lanka).
2. **SQL Editor → New query** → paste all of `supabase/schema.sql` → **Run**. It's safe to run again later.
3. **Authentication → URL Configuration**: set Site URL to your domain (e.g. `https://slotlysrilanka.lk`) and add it under Redirect URLs.
4. **Project Settings → API**: copy the **Project URL** and the **anon public** key.

### b) Settings
In `js/config.js`:
```js
MODE: 'live',
SUPABASE_URL: 'https://xxxx.supabase.co',
SUPABASE_ANON_KEY: 'eyJ...',
SUPPORT_WHATSAPP: '9477xxxxxxx',
BANK: { bank: 'HNB', branch: '…', name: '…', number: '…' },
```
Prices are `PRO_MONTHLY` and `PRO_YEARLY`. If you change `FREE_LIMIT`, change the `30` in `create_booking` in `schema.sql` too.

### c) Sign-up emails
In Supabase's **Authentication** settings, keep **Confirm email** turned on so fake emails can't create pages. Supabase's built-in email sender only allows a few emails an hour, so before running ads, add your own SMTP sender (for example Resend, which you already use for Vinewood) in the Authentication SMTP settings.
The anon key is meant to be public. The security rules in `schema.sql` stop visitors from reading bookings or changing anything.

### d) Hosting (Cloudflare Pages, free, no badge)
1. Push this folder to GitHub (e.g. `lowamina/slotly`).
2. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git** → pick the repo.
3. Build command: *(leave empty)*. Output directory: `/`.
4. Add your domain under **Custom domains**.

Links like `/salonboss` work automatically: Cloudflare sends unknown paths to `index.html`, which forwards to the business page. (On Netlify, `netlify.toml` does the same.)

## 3. Running it

**New owners sign up themselves** at `/login.html#signup` (the "Create free page" buttons). The wizard asks for business name, type, WhatsApp, page link, services (pre-filled for their type) and hours, then their page is live.

**Confirmations**
- **Auto-confirm** (on by default): bookings are confirmed instantly and the customer sees "Your booking is confirmed!". Owners can turn it off in **Hours → Booking times**.
- With it off, bookings wait for the owner. The dashboard shows a "waiting for your reply" banner, and once an owner has confirmed 3+ bookings, their page shows "Usually confirms within X min".
- With the dashboard open, owners get a sound (and a phone/computer notification if they allow it) for each new booking.
- The admin panel shows each owner's typical reply time and how many bookings are waiting.

**Plans**
- **Free:** 30 online bookings a calendar month. After that the page stays up but booking shows "Book on WhatsApp" instead, until the 1st or until they upgrade.
- **Pro:** unlimited. Owners see the price and your bank details in the **Plan** tab and send the slip on WhatsApp.

**Admin panel:** open `/admin.html` and log in with your email (add it once with query 0 in `supabase/admin.sql`). It lists every business with sign-up date, bookings and plan, has filters (new, near the free limit, Pro ending, no bookings yet, hidden), one-tap +1 month / +1 year Pro, Set Free, Hide page, and ready WhatsApp messages.

**When someone pays**, press +1 month or +1 year Pro in the admin panel (or run query 2 in `supabase/admin.sql`). Monthly adds 1 month; for yearly change it to `1 year`. When `pro_until` passes, they go back to Free automatically.

`admin.sql` also lists all signups, free owners close to the limit (good people to offer Pro) and Pro plans ending this week.

**Adding a customer by hand** (if you set someone up yourself) still works with `supabase/add-business.sql`.

## How bookings are protected

- Customers can only book through the `create_booking` function. It checks the service, opening hours, closed days, slot timing, that the time isn't taken, and limits each phone number to 3 bookings a day per business.
- Two people can't take the same time: bookings for a business and day are handled one at a time.
- Visitors can see taken *times* but never customer names or numbers.
- Owners can only see and change their own business, services and bookings. They can't change their slug, plan or ownership.

## Not in this version yet (ideas for next)

- Email or SMS alert to the owner when a booking comes in (today: dashboard + the customer's WhatsApp message)
- Automatic reminders to customers
- Staff members and choosing a stylist
- Online payments (PayHere) and deposits
- Automatic monthly billing with PayHere (today: bank transfer, you switch on Pro)
