// One data layer, two backends: 'demo' (browser storage) and 'live' (Supabase).
import { CONFIG } from './config.js';
import { freeSlots, slNow, addDays, toMin, toHHMM, slugOk, monthStartIso } from './util.js';

export const isDemo = CONFIG.MODE !== 'live';

/* ───────────────────────── Demo backend ───────────────────────── */
const KEY = 'slotly_demo_v1', SESSION = 'slotly_demo_session';
const mem = {};
const ls = {
  get: k => { try { return localStorage.getItem(k); } catch (e) { return mem[k] ?? null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { mem[k] = v; } },
  del: k => { try { localStorage.removeItem(k); } catch (e) { delete mem[k]; } }
};
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
const ref = () => Math.random().toString(36).slice(2, 8).toUpperCase();
const DEMO_OWNER = { email: 'demo@slotly.lk', password: 'demo1234' };
export const DEMO_LOGIN = DEMO_OWNER;

function seed() {
  const bizId = 'demo-biz-1', open = ['09:00', '19:00'];
  const svc = (name, category, price, duration_min, sort, description = '') => ({ id: uid(), business_id: bizId, name, category, price, duration_min, description, active: true, sort });
  const services = [
    svc('Haircut & blow dry', 'Women', 2800, 60, 1, 'Wash, cut and blow dry'),
    svc('Hair colour (full)', 'Women', 9500, 120, 2, 'Price varies with hair length'),
    svc('Keratin treatment', 'Women', 18000, 150, 3),
    svc('Bridal trial', 'Bridal', 7500, 90, 4, 'Hair and make-up trial'),
    svc('Haircut', 'Men', 1200, 30, 5),
    svc('Beard trim & shape', 'Men', 700, 15, 6),
    svc('Facial cleanup', 'Skin', 3500, 45, 7)
  ];
  const today = slNow().date, s = services;
  const bk = (d, t, sv, name, phone, status) => ({ id: uid(), ref: ref(), business_id: bizId, service_id: sv.id, service_name: sv.name, price: sv.price, customer_name: name, customer_phone: phone, note: '', date: addDays(today, d), start_time: t, end_time: toHHMM(toMin(t) + sv.duration_min), status, created_at: new Date().toISOString() });
  return {
    businesses: [{
      id: bizId, slug: 'glow-demo', name: 'Glow & Co. Salon', category: 'Salon', tagline: 'Hair, skin and bridal studio',
      about: 'A friendly neighbourhood salon for hair, skin and bridal looks. Book your time online and we will confirm on WhatsApp.',
      whatsapp: '94770000000', phone: '0770000000', address: '12 Sample Road, Colombo 05', maps_url: '', instagram: '',
      logo_url: '', cover_url: '', accent: '#b4532a', slot_minutes: 30,
      hours: { 0: null, 1: open, 2: open, 3: open, 4: open, 5: open, 6: ['09:00', '17:00'] }, closed_dates: [],
      owner_email: DEMO_OWNER.email, owner_id: 'demo-owner', published: true, plan: 'pro'
    }],
    services,
    bookings: [
      bk(0, '16:00', s[0], 'Nimali Perera', '94771234567', 'confirmed'),
      bk(0, '17:30', s[4], 'Kasun Silva', '94712345678', 'new'),
      bk(1, '10:00', s[1], 'Dilini Fernando', '94761112222', 'new'),
      bk(2, '11:00', s[3], 'Sachini Jayasinghe', '94753334444', 'confirmed'),
      bk(-1, '15:00', s[5], 'Ravindu Bandara', '94705556666', 'done')
    ]
  };
}
const load = () => { try { const d = JSON.parse(ls.get(KEY)); if (d?.businesses) { d.users ||= []; return d; } } catch (e) { } const d = { ...seed(), users: [] }; save(d); return d; };
const ownerKey = email => email === DEMO_OWNER.email ? 'demo-owner' : 'u:' + email;
const sessionEmail = () => ls.get(SESSION) === '1' ? DEMO_OWNER.email : ls.get(SESSION);
const monthCount = (d, bizId) => { const m = monthStartIso(); return d.bookings.filter(x => x.business_id === bizId && x.created_at >= m).length; };
const isPro = b => ['pro', 'starter'].includes(b.plan) && (!b.pro_until || b.pro_until >= slNow().date);
const save = d => ls.set(KEY, JSON.stringify(d));
const wait = (ms = 120) => new Promise(r => setTimeout(r, ms));
const clone = x => JSON.parse(JSON.stringify(x));

const demo = {
  async getPage(slug) {
    await wait(); const d = load(); const b = d.businesses.find(x => x.slug === slug && x.published);
    if (!b) return null;
    const { owner_email, owner_id, ...pub } = b;
    return { business: clone(pub), services: clone(d.services.filter(s => s.business_id === b.id && s.active).sort((a, c) => a.sort - c.sort)) };
  },
  async getBusy(slug, date) {
    await wait(60); const d = load(); const b = d.businesses.find(x => x.slug === slug);
    return d.bookings.filter(x => x.business_id === b?.id && x.date === date && !['cancelled', 'no_show'].includes(x.status)).map(x => ({ start_time: x.start_time, end_time: x.end_time }));
  },
  async createBooking({ slug, service_id, date, start, name, phone, note }) {
    await wait(300); const d = load(); const b = d.businesses.find(x => x.slug === slug && x.published);
    if (!b) throw new Error('BUSINESS_NOT_FOUND');
    const s = d.services.find(x => x.id === service_id && x.business_id === b.id && x.active);
    if (!s) throw new Error('SERVICE_NOT_FOUND');
    if (!name || name.trim().length < 2) throw new Error('NAME_REQUIRED');
    if (!/^94\d{9}$/.test(phone)) throw new Error('PHONE_INVALID');
    const busy = await this.getBusy(slug, date);
    if (!freeSlots(b, date, s.duration_min, busy).includes(start)) throw new Error('SLOT_TAKEN');
    if (!isPro(b) && monthCount(d, b.id) >= CONFIG.FREE_LIMIT) throw new Error('LIMIT_REACHED');
    const row = { id: uid(), ref: ref(), business_id: b.id, service_id: s.id, service_name: s.name, price: s.price, customer_name: name.trim(), customer_phone: phone, note: (note || '').trim().slice(0, 300), date, start_time: start, end_time: toHHMM(toMin(start) + s.duration_min), status: 'new', created_at: new Date().toISOString() };
    d.bookings.push(row); save(d);
    return { ...row, whatsapp: b.whatsapp, business_name: b.name };
  },
  async signIn(email, password) {
    await wait(300); email = email.trim().toLowerCase();
    if (email === DEMO_OWNER.email && password === DEMO_OWNER.password) { ls.set(SESSION, '1'); return { email }; }
    const u = load().users.find(x => x.email === email && x.password === password);
    if (!u) throw new Error('Wrong email or password. In demo mode use demo@slotly.lk / demo1234, or create an account.');
    ls.set(SESSION, email); return { email };
  },
  async signUp(email, password) {
    await wait(300); email = email.trim().toLowerCase(); const d = load();
    if (email === DEMO_OWNER.email || d.users.some(x => x.email === email)) throw new Error('An account with this email already exists. Log in instead.');
    d.users.push({ email, password }); save(d); ls.set(SESSION, email);
    return { session: true };
  },
  async resetPassword() { throw new Error('Not available in demo mode'); },
  async updatePassword() { throw new Error('Not available in demo mode'); },
  async signOut() { ls.del(SESSION); },
  async user() { const e = sessionEmail(); return e ? { email: e } : null; },
  async myBusiness() { const e = sessionEmail(); if (!e) return null; const d = load(); return clone(d.businesses.find(x => x.owner_id === ownerKey(e)) || null); },
  async slugAvailable(slug) { await wait(80); return slugOk(slug) && !load().businesses.some(x => x.slug === slug); },
  async createMyBusiness({ slug, name, category, whatsapp }) {
    await wait(300); const e = sessionEmail(); if (!e) throw new Error('NOT_LOGGED_IN');
    const d = load();
    if (d.businesses.some(x => x.owner_id === ownerKey(e))) throw new Error('ALREADY_HAS_BUSINESS');
    if (!slugOk(slug) || d.businesses.some(x => x.slug === slug)) throw new Error('SLUG_TAKEN');
    if (!/^94\d{9}$/.test(whatsapp)) throw new Error('PHONE_INVALID');
    const open = ['09:00', '18:00'];
    const b = { id: uid(), slug, name, category, tagline: '', about: '', whatsapp, phone: '', address: '', maps_url: '', instagram: '', logo_url: '', cover_url: '',
      accent: '#b4532a', slot_minutes: 30, hours: { 0: null, 1: open, 2: open, 3: open, 4: open, 5: open, 6: open }, closed_dates: [],
      owner_email: e, owner_id: ownerKey(e), published: true, plan: 'free', pro_until: null };
    d.businesses.push(b); save(d); return clone(b);
  },
  async monthUsage(bizId) { return monthCount(load(), bizId); },
  async updateBusiness(id, patch) { await wait(); const d = load(); const b = d.businesses.find(x => x.id === id); Object.assign(b, patch); save(d); },
  async listServices(bizId) { const d = load(); return clone(d.services.filter(s => s.business_id === bizId).sort((a, c) => a.sort - c.sort)); },
  async saveService(s) {
    await wait(); const d = load();
    if (s.id) Object.assign(d.services.find(x => x.id === s.id), s);
    else d.services.push({ ...s, id: uid(), sort: d.services.length + 1 });
    save(d);
  },
  async deleteService(id) { const d = load(); d.services = d.services.filter(x => x.id !== id); save(d); },
  async listBookings(bizId, from, to) {
    await wait(); const d = load();
    return clone(d.bookings.filter(x => x.business_id === bizId && (!from || x.date >= from) && (!to || x.date <= to)));
  },
  async setStatus(id, status) { const d = load(); d.bookings.find(x => x.id === id).status = status; save(d); },
  async uploadPhoto(bizId, kind, blob) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
  },
  resetDemo() { ls.del(KEY); }
};

/* ───────────────────────── Live backend (Supabase) ───────────────────────── */
let sbPromise;
function sb() {
  if (!sbPromise) {
    if (!CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY) throw new Error('Supabase is not configured. Add your keys in js/config.js');
    sbPromise = import('https://esm.sh/@supabase/supabase-js@2').then(m => m.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY));
  }
  return sbPromise;
}
const PUB_COLS = 'id,slug,name,category,tagline,about,whatsapp,phone,address,maps_url,instagram,logo_url,cover_url,accent,slot_minutes,hours,closed_dates,published,plan';
const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
const hhmm = t => String(t).slice(0, 5);

const live = {
  async getPage(slug) {
    const c = await sb();
    const b = ok(await c.from('businesses').select(PUB_COLS).eq('slug', slug).eq('published', true).maybeSingle());
    if (!b) return null;
    const services = ok(await c.from('services').select('*').eq('business_id', b.id).eq('active', true).order('sort'));
    return { business: b, services };
  },
  async getBusy(slug, date) {
    const c = await sb();
    return ok(await c.rpc('get_busy', { p_slug: slug, p_date: date })).map(x => ({ start_time: hhmm(x.start_time), end_time: hhmm(x.end_time) }));
  },
  async createBooking({ slug, service_id, date, start, name, phone, note }) {
    const c = await sb();
    return ok(await c.rpc('create_booking', { p_slug: slug, p_service_id: service_id, p_date: date, p_start: start, p_name: name, p_phone: phone, p_note: note || null }));
  },
  async signIn(email, password) { const c = await sb(); return ok(await c.auth.signInWithPassword({ email, password })).user; },
  async signUp(email, password) {
    const c = await sb();
    return ok(await c.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + '/dashboard.html' } }));
  },
  async resetPassword(email) { const c = await sb(); ok(await c.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/login.html?reset=1' })); },
  async updatePassword(password) { const c = await sb(); await c.auth.getSession(); ok(await c.auth.updateUser({ password })); },
  async signOut() { const c = await sb(); await c.auth.signOut(); },
  async user() { const c = await sb(); const { data } = await c.auth.getUser(); return data?.user || null; },
  async myBusiness() {
    const c = await sb();
    const id = ok(await c.rpc('claim_business'));
    if (!id) return null;
    return ok(await c.from('businesses').select(PUB_COLS + ',pro_until').eq('id', id).single());
  },
  async slugAvailable(slug) { const c = await sb(); return !!ok(await c.rpc('slug_available', { p_slug: slug })); },
  async createMyBusiness({ slug, name, category, whatsapp }) {
    const c = await sb();
    ok(await c.rpc('create_my_business', { p_slug: slug, p_name: name, p_category: category, p_whatsapp: whatsapp }));
    return this.myBusiness();
  },
  async monthUsage(bizId) {
    const c = await sb();
    const { count, error } = await c.from('bookings').select('id', { count: 'exact', head: true }).eq('business_id', bizId).gte('created_at', monthStartIso());
    if (error) throw new Error(error.message); return count || 0;
  },
  async updateBusiness(id, patch) { const c = await sb(); ok(await c.from('businesses').update(patch).eq('id', id).select('id')); },
  async listServices(bizId) { const c = await sb(); return ok(await c.from('services').select('*').eq('business_id', bizId).order('sort')); },
  async saveService(s) {
    const c = await sb(); const { id, created_at, ...row } = s;
    if (id) ok(await c.from('services').update(row).eq('id', id).select('id'));
    else ok(await c.from('services').insert({ ...row, sort: Date.now() % 100000 }).select('id'));
  },
  async deleteService(id) { const c = await sb(); ok(await c.from('services').delete().eq('id', id)); },
  async listBookings(bizId, from, to) {
    const c = await sb(); let q = c.from('bookings').select('*').eq('business_id', bizId);
    if (from) q = q.gte('date', from); if (to) q = q.lte('date', to);
    return ok(await q.order('date').order('start_time').limit(500)).map(x => ({ ...x, start_time: hhmm(x.start_time), end_time: hhmm(x.end_time) }));
  },
  async setStatus(id, status) { const c = await sb(); ok(await c.from('bookings').update({ status }).eq('id', id).select('id')); },
  async uploadPhoto(bizId, kind, blob) {
    const c = await sb(); const path = `${bizId}/${kind}-${Date.now()}.jpg`;
    ok(await c.storage.from('media').upload(path, blob, { contentType: 'image/jpeg', upsert: false }));
    return c.storage.from('media').getPublicUrl(path).data.publicUrl;
  },
  resetDemo() { }
};

export const store = isDemo ? demo : live;
