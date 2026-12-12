import { CONFIG } from './config.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const rs = n => 'Rs ' + Number(n || 0).toLocaleString('en-US');
export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

// 077 123 4567 / +94 77 123 4567 / 94771234567 → 94771234567 (or null)
export function normPhone(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('0') && d.length === 10) d = '94' + d.slice(1);
  else if (d.length === 9 && d.startsWith('7')) d = '94' + d;
  return /^94\d{9}$/.test(d) ? d : null;
}
export const prettyPhone = p => p && p.length === 11 ? `0${p.slice(2, 4)} ${p.slice(4, 7)} ${p.slice(7)}` : (p || '');

// Sri Lanka "now" as plain parts, whatever the visitor's own time zone.
export function slNow() {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: CONFIG.TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  const p = Object.fromEntries(f.formatToParts(new Date()).map(x => [x.type, x.value]));
  const hour = p.hour === '24' ? '00' : p.hour;
  return { date: `${p.year}-${p.month}-${p.day}`, mins: (+hour) * 60 + (+p.minute) };
}
export const toMin = t => { const [h, m] = String(t).split(':'); return (+h) * 60 + (+m); };
export const toHHMM = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export function to12(t) { const m = toMin(t), h = Math.floor(m / 60), mm = m % 60; return `${(h % 12) || 12}:${String(mm).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; }
// date strings are YYYY-MM-DD; weekday computed in UTC so it never shifts
export const dow = d => new Date(d + 'T00:00:00Z').getUTCDay();
export function addDays(d, n) { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const dayShort = d => DAYS[dow(d)];
export const prettyDate = d => `${DAYS[dow(d)]}, ${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1]}`;

// Free start times for one service on one day.
export function freeSlots(biz, date, duration, busy) {
  if ((biz.closed_dates || []).includes(date)) return [];
  const h = biz.hours?.[String(dow(date))];
  if (!h) return [];
  const open = toMin(h[0]), close = toMin(h[1]), step = biz.slot_minutes || 30;
  const now = slNow(), cutoff = date === now.date ? now.mins + 15 : -1;
  const taken = busy.map(b => [toMin(b.start_time), toMin(b.end_time)]);
  const out = [];
  for (let s = Math.ceil(open / step) * step; s + duration <= close; s += step) {
    if (s < cutoff) continue;
    if (taken.some(([a, b]) => s < b && s + duration > a)) continue;
    out.push(toHHMM(s));
  }
  return out;
}

export function isOpenNow(biz) {
  const now = slNow();
  if ((biz.closed_dates || []).includes(now.date)) return false;
  const h = biz.hours?.[String(dow(now.date))];
  return !!h && now.mins >= toMin(h[0]) && now.mins < toMin(h[1]);
}

// Page addresses: same rules as slug_available() in schema.sql.
export const RESERVED = ['index','login','dashboard','b','admin','api','app','www','help','support','pricing','about','terms','privacy','signup','register','slotly','code-lowa','codelowa','css','js','img','assets','media','supabase'];
export const slugOk = s => /^[a-z0-9-]{3,40}$/.test(s) && !/^-|-$|--/.test(s) && !RESERVED.includes(s);
export const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
// Start of this month in Sri Lanka time, as a UTC ISO string (works for Supabase filters and string compares).
export function monthStartIso() { const [y, m] = slNow().date.split('-').map(Number); return new Date(Date.UTC(y, m - 1, 1) - 330 * 60000).toISOString(); }

export const waUrl = (num, text) => `https://wa.me/${num}?text=${encodeURIComponent(text)}`;

let toastTimer;
export function toast(msg, kind = '') {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.className = 'toast show ' + kind;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.className = 'toast', 2600);
}

// Shrink a photo in the browser before upload (keeps uploads small on mobile data).
export function shrinkImage(file, max = 1400, quality = 0.82) {
  return new Promise((res, rej) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return rej(new Error('Please choose a JPG, PNG or WebP photo'));
    if (file.size > 15 * 1024 * 1024) return rej(new Error('Photo is too large (max 15 MB)'));
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob(b => b ? res(b) : rej(new Error('Could not read photo')), 'image/jpeg', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Could not read photo')); };
    img.src = url;
  });
}

export const ERRORS = {
  SLOT_TAKEN: 'Sorry, someone just booked that time. Please pick another.',
  TOO_SOON: 'That time is too soon. Please pick a later time.',
  CLOSED: 'The shop is closed on that day.',
  OUTSIDE_HOURS: 'That time is outside opening hours.',
  SLOT_INVALID: 'Please pick one of the times shown.',
  DATE_OUT_OF_RANGE: 'Please pick a date within the next 60 days.',
  PHONE_INVALID: 'Please enter a valid Sri Lankan mobile number.',
  NAME_REQUIRED: 'Please enter your name.',
  TOO_MANY: 'You already have several bookings today. Please message the shop.',
  SERVICE_NOT_FOUND: 'That service is no longer available.',
  BUSINESS_NOT_FOUND: 'This page is not available.',
  LIMIT_REACHED: 'Online booking is full for this month. Please message the shop on WhatsApp to book.',
  SLUG_TAKEN: 'That page address is taken. Please try another.',
  ALREADY_HAS_BUSINESS: 'Your account already has a page.',
  NOT_LOGGED_IN: 'Please log in again.'
};
export function errText(e) {
  const m = String(e?.message || e || '');
  const k = Object.keys(ERRORS).find(x => m.includes(x));
  return k ? ERRORS[k] : 'Something went wrong. Please try again.';
}
