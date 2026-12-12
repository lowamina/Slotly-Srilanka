// Slotly settings.
// MODE 'demo' runs entirely in the browser with sample data (no setup needed).
// MODE 'live' uses your Supabase project: paste the Project URL and anon public key
// from Supabase → Project Settings → API. The anon key is safe to publish; the
// database rules (schema.sql) decide what it can do.
export const CONFIG = {
  MODE: 'live',
  SUPABASE_URL: 'https://bjpeqllcnvnpgfhyjyui.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_09zANFv6TSct3gaOejlKMQ_waGIJxLy',
  BRAND: 'Slotly',
  SITE: 'slotlysrilanka.lk',
  SUPPORT_WHATSAPP: '94760738533',          // your number for help and Pro payments, e.g. 9477xxxxxxx
  SUPPORT_EMAIL: 'code.lowa@hotmail.com',
  TIMEZONE: 'Asia/Colombo',

  // Plans. FREE_LIMIT must match the 30 in supabase/schema.sql (create_booking).
  FREE_LIMIT: 30,
  PRO_MONTHLY: 2500,
  PRO_YEARLY: 25000,

  // Where owners send Pro payments (shown in the dashboard's Plan tab).
  BANK: {
    bank: 'Seylan Bank',
    branch: 'Malabe',
    name: 'Lowamina Pigera',
    number: '4143 9500 0211 0829'
  }
};
