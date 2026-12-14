// Slotly admin panel: every business, plans and quick WhatsApp messages. Only emails in public.admins get data.
import { CONFIG } from './config.js';
import { store, isDemo } from './store.js';
import { esc, rs, $, $$, slNow, addDays, waUrl, toast, errText } from './util.js';

let rows = [], filter = 'all', q = '';
const today = slNow().date;
const isPro = b => ['pro', 'starter'].includes(b.plan) && (!b.pro_until || b.pro_until >= today);
const expired = b => ['pro', 'starter'].includes(b.plan) && b.pro_until && b.pro_until < today;
const ending = b => isPro(b) && b.pro_until && b.pro_until <= addDays(today, 7);
const nearLimit = b => !isPro(b) && b.bookings_month >= Math.ceil(CONFIG.FREE_LIMIT * 0.8);
const isNew = b => (b.created_at || '').slice(0, 10) >= addDays(today, -7);
const pageUrl = b => isDemo ? new URL(`b.html?s=${b.slug}`, location.href).href : `${location.origin}/${b.slug}`;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = iso => { if (!iso) return '–'; const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return `${d} ${MON[m - 1]} ${y}`; };

const FILTERS = [
  ['all', 'All', () => true],
  ['new', 'New this week', isNew],
  ['pro', 'Pro', isPro],
  ['free', 'Free', b => !isPro(b)],
  ['limit', 'Near free limit', nearLimit],
  ['ending', 'Pro ending / expired', b => ending(b) || expired(b)],
  ['idle', 'No bookings yet', b => b.bookings_total === 0],
  ['waiting', 'Bookings waiting', b => b.waiting > 0],
  ['hidden', 'Hidden', b => !b.published]
];

// Ready WhatsApp messages. Signed as Slotly, the product owners signed up to.
const MSGS = {
  welcome: b => `Hi ${b.name}! 👋 Welcome to Slotly. Your booking page is live: ${pageUrl(b)}\n\nShare it in your Instagram bio, WhatsApp status and Google Maps so customers can book. Need any help? Just reply here.\n– Slotly Sri Lanka`,
  waiting: b => `Hi ${b.name}! You have ${b.waiting} Slotly booking${b.waiting === 1 ? '' : 's'} waiting for your reply. Customers feel sure when you confirm quickly. Tip: turn on "Confirm bookings automatically" in the Hours tab.\n– Slotly Sri Lanka`,
  help: b => `Hi ${b.name}! I noticed your Slotly page hasn't had bookings yet. Would you like help adding photos and sharing your link? It only takes a few minutes: ${pageUrl(b)}\n– Slotly Sri Lanka`,
  upgrade: b => `Hi ${b.name}! 🎉 Your page has had ${b.bookings_month} bookings this month. The Free plan allows ${CONFIG.FREE_LIMIT}, so upgrade to Pro (${rs(CONFIG.PRO_MONTHLY)}/month or ${rs(CONFIG.PRO_YEARLY)}/year) to keep online booking open. Details are in your dashboard's Plan tab.\n– Slotly Sri Lanka`,
  renew: b => `Hi ${b.name}! Your Slotly Pro plan ${b.pro_until && b.pro_until < today ? 'ended' : 'ends'} on ${day(b.pro_until)}. To keep unlimited bookings, renew for ${rs(CONFIG.PRO_MONTHLY)}/month or ${rs(CONFIG.PRO_YEARLY)}/year (details in your Plan tab). Thank you!\n– Slotly Sri Lanka`,
  activated: b => `Hi ${b.name}! ✅ Payment received. Pro is now active${b.pro_until ? ` until ${day(b.pro_until)}` : ''}. Unlimited online bookings are on. Thank you for choosing Slotly!\n– Slotly Sri Lanka`
};

async function boot() {
  if (isDemo) $('#demoBar').innerHTML = `<div class="demo-bar">Demo mode: showing this browser's sample data. Log in as the demo owner to try the panel.</div>`;
  let user;
  try { user = await store.user(); } catch (e) { return fatal(esc(e.message)); }
  if (!user) return location.replace('login.html?next=admin');
  $('#who').textContent = user.email;
  let ok = false;
  try { ok = await store.isAdmin(); } catch (e) { return fatal(esc(e.message)); }
  if (!ok) return fatal(`<b>${esc(user.email)}</b> is not an admin. Add this email in Supabase → SQL Editor with:<br><code>insert into public.admins (email) values (lower('${esc(user.email)}'));</code>`);
  await load();
}
function fatal(html) { $('#main').innerHTML = `<div class="card panel" style="margin-top:24px"><h2>Can't open the admin panel</h2><p class="muted" style="overflow-wrap:anywhere">${html}</p></div>`; }

async function load() {
  try { rows = await store.adminOverview(); } catch (e) { return fatal(esc(errText(e))); }
  render();
}

function render() {
  const pro = rows.filter(isPro), newW = rows.filter(isNew);
  const monthBookings = rows.reduce((a, b) => a + b.bookings_month, 0);
  const active = rows.filter(b => b.bookings_month > 0).length;
  const counts = Object.fromEntries(FILTERS.map(([k, , f]) => [k, rows.filter(f).length]));
  const fn = FILTERS.find(f => f[0] === filter)[2];
  const list = rows.filter(fn).filter(b => !q || `${b.name} ${b.slug} ${b.owner_email} ${b.whatsapp} ${b.category}`.toLowerCase().includes(q));
  $('#main').innerHTML = `
   <div class="bar" style="margin-top:20px"><h1>Slotly overview</h1><button class="btn ghost sm" id="refresh" type="button">Refresh</button></div>
   <div class="kpis">
    <div class="card kpi"><b>${rows.length}</b><span>Businesses</span>${newW.length ? `<small>+${newW.length} this week</small>` : ''}</div>
    <div class="card kpi"><b>${pro.length}</b><span>On Pro</span></div>
    <div class="card kpi"><b>${rs(pro.length * CONFIG.PRO_MONTHLY)}</b><span>Est. monthly income</span></div>
    <div class="card kpi"><b>${monthBookings}</b><span>Bookings this month</span></div>
    <div class="card kpi"><b>${active}</b><span>Pages with bookings this month</span></div>
   </div>
   <div class="tools"><input type="search" id="q" placeholder="Search name, link, email or phone" value="${esc(q)}" aria-label="Search businesses"></div>
   <div class="fchips" role="group" aria-label="Filter">${FILTERS.map(([k, label]) => `<button type="button" data-f="${k}" aria-pressed="${k === filter}">${label}<em>${counts[k]}</em></button>`).join('')}</div>
   <div id="list">${list.length ? list.map(card).join('') : `<div class="card empty">${rows.length ? 'No businesses match.' : 'No sign-ups yet. Share the launch post!'}</div>`}</div>
   <p class="muted" style="font-size:13px;margin-top:10px">Est. monthly income counts every active Pro at ${rs(CONFIG.PRO_MONTHLY)}. Yearly payers make it a little different.</p>`;
  $('#refresh').onclick = load;
  const qi = $('#q'); qi.oninput = () => { q = qi.value.trim().toLowerCase(); const pos = qi.selectionStart; render(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); };
  $$('[data-f]').forEach(b => b.onclick = () => { filter = b.dataset.f; render(); });
  $$('.biz').forEach(bind);
}

function card(b) {
  const badge = !b.published ? '<span class="badge hid">Hidden</span>' : '';
  const plan = isPro(b) ? `<span class="badge pro">Pro${b.pro_until ? ` · until ${esc(day(b.pro_until))}` : ''}</span>`
    : expired(b) ? `<span class="badge exp">Pro ended ${esc(day(b.pro_until))}</span>` : '<span class="badge free">Free</span>';
  return `<article class="card biz" data-slug="${esc(b.slug)}">
   <div class="biz-h"><div><h3>${esc(b.name)}</h3><a class="bslug" href="${esc(pageUrl(b))}" target="_blank" rel="noopener">/${esc(b.slug)}</a></div><div>${plan} ${badge}</div></div>
   <div class="meta"><span>${b.auto_confirm ? '⚡ Auto-confirm' : b.reply_minutes ? `Confirms in ~${b.reply_minutes} min` : 'Manual confirm'}</span>${b.waiting ? `<span class="badge exp">${b.waiting} waiting for reply</span>` : ''}<span>${esc(b.category || '')}</span><span>Joined ${esc(day(b.created_at))}</span><span>${esc(b.owner_email || 'no email')}</span>${b.whatsapp ? `<a href="${esc(waUrl(b.whatsapp, ''))}" target="_blank" rel="noopener">+${esc(b.whatsapp)}</a>` : ''}</div>
   <div class="nums">
    <div><b>${b.bookings_month}${isPro(b) ? '' : `<small style="font-size:13px;color:var(--mute)"> / ${CONFIG.FREE_LIMIT}</small>`}</b><span>This month</span></div>
    <div><b>${b.bookings_total}</b><span>All bookings</span></div>
    <div><b>${b.services}</b><span>Services</span></div>
    <div><b style="font-size:15px">${esc(day(b.last_booking))}</b><span>Last booking</span></div>
   </div>
   <div class="acts">
    <button class="btn sm" type="button" data-a="m1">+1 month Pro</button>
    <button class="btn ghost sm" type="button" data-a="m12">+1 year Pro</button>
    ${isPro(b) || expired(b) ? '<button class="btn ghost sm" type="button" data-a="free">Set Free</button>' : ''}
    <button class="btn ghost sm" type="button" data-a="pub">${b.published ? 'Hide page' : 'Show page'}</button>
    ${b.whatsapp ? `<select data-a="msg" aria-label="Send a WhatsApp message"><option value="">WhatsApp message…</option><option value="welcome">Welcome</option><option value="help">Help with setup</option><option value="waiting">Bookings waiting</option><option value="upgrade">Upgrade offer</option><option value="renew">Renewal reminder</option><option value="activated">Pro activated</option></select>` : ''}
   </div>
  </article>`;
}

function ask(title, text) {
  return new Promise(res => {
    const m = $('#modal'); $('#mTitle').textContent = title; $('#mText').textContent = text; m.hidden = false; $('#mYes').focus();
    const done = v => { m.hidden = true; $('#mYes').onclick = $('#mNo').onclick = m.onclick = null; document.removeEventListener('keydown', esc_); res(v); };
    const esc_ = e => { if (e.key === 'Escape') done(false); };
    $('#mYes').onclick = () => done(true); $('#mNo').onclick = () => done(false);
    m.onclick = e => { if (e.target === m) done(false); }; document.addEventListener('keydown', esc_);
  });
}

function bind(el) {
  const b = rows.find(r => r.slug === el.dataset.slug);
  const run = async (fn, okMsg) => { try { await fn(); toast(okMsg); await load(); } catch (e) { toast(errText(e), 'bad'); } };
  el.querySelectorAll('[data-a]').forEach(c => {
    const a = c.dataset.a;
    if (a === 'msg') return c.onchange = () => { const k = c.value; c.value = ''; if (k) window.open(waUrl(b.whatsapp, MSGS[k](b)), '_blank', 'noopener'); };
    c.onclick = async () => {
      if (a === 'm1' || a === 'm12') {
        const n = a === 'm1' ? 1 : 12;
        if (await ask(`Add ${n === 1 ? '1 month' : '1 year'} of Pro?`, `${b.name} (/${b.slug}). Do this after their payment has arrived.`))
          run(() => store.adminAddPro(b.slug, n), `Pro added for ${b.name}`);
      } else if (a === 'free') {
        if (await ask('Move to the Free plan?', `${b.name} goes back to ${CONFIG.FREE_LIMIT} online bookings a month, starting now.`))
          run(() => store.adminSetFree(b.slug), `${b.name} is on Free`);
      } else if (a === 'pub') {
        const on = !b.published;
        if (await ask(on ? 'Show this page again?' : 'Hide this page?', on ? `Customers can open /${b.slug} again.` : `Customers will see "This page is not available" at /${b.slug}. Use this for spam or abuse.`))
          run(() => store.adminSetPublished(b.slug, on), on ? 'Page is visible' : 'Page hidden');
      }
    };
  });
}

$('#logout').onclick = async () => { try { await store.signOut(); } catch (e) { } location.replace('login.html?next=admin'); };
boot();
