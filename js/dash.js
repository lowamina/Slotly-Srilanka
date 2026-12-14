import { CONFIG } from './config.js';
import { store, isDemo } from './store.js';
import { esc, rs, $, $$, slNow, addDays, prettyDate, to12, toMin, waUrl, toast, prettyPhone, normPhone, shrinkImage, DAY_NAMES, monthStartIso } from './util.js';
import { setup } from './setup.js';

let biz, services = [], tab = 'bookings', view = 'upcoming', usage = 0;
const STATUS = { new: ['New', 'warn'], confirmed: ['Confirmed', 'ok'], done: ['Done', ''], cancelled: ['Cancelled', 'bad'], no_show: ['No-show', 'bad'] };

if (isDemo) $('#demoBar').innerHTML = `<div class="demo-bar">Demo mode: changes are saved in this browser only. <a href="#" id="resetDemo">Reset demo data</a></div>`;

async function boot() {
  let user;
  try { user = await store.user(); } catch (e) { return fatal(e.message); }
  if (!user) return location.replace('login.html');
  try { biz = await store.myBusiness(); } catch (e) { return fatal(e.message); }
  if (!biz) { document.querySelector('nav.tabs').hidden = true; $('#who').textContent = user.email; return setup(async () => { document.querySelector('nav.tabs').hidden = false; await boot(); }); }
  document.documentElement.style.setProperty('--accent', biz.accent || '#b4532a');
  $('#who').textContent = biz.name;
  services = await store.listServices(biz.id);
  try { usage = await store.monthUsage(biz.id); } catch (e) { usage = 0; }
  show(location.hash.slice(1) || 'bookings');
}
function fatal(msg) { $('#main').innerHTML = `<div class="card panel" style="margin-top:20px"><h2>Can't open the dashboard</h2><p class="muted">${msg}</p><p style="margin-top:14px"><button class="btn ghost sm" id="lo2">Log out</button></p></div>`; $('#lo2').onclick = logout; }
async function logout() { await store.signOut(); location.replace('login.html'); }
$('#logout').onclick = logout;
document.addEventListener('click', e => { if (e.target.id === 'resetDemo') { e.preventDefault(); store.resetDemo(); location.reload(); } });

$$('[data-tab]').forEach(b => b.onclick = () => show(b.dataset.tab));
function show(t) {
  if (!['bookings', 'services', 'hours', 'page', 'share', 'plan'].includes(t)) t = 'bookings';
  tab = t; history.replaceState(null, '', '#' + t);
  $$('[data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t));
  ({ bookings, services: servicesTab, hours, page, share, plan })[t]();
}
const pageUrl = () => isDemo ? new URL(`b.html?s=${biz.slug}`, location.href).href : `${location.origin}/${biz.slug}`;
const dur = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60}` : ''}`;

/* ───────── Bookings ───────── */
async function bookings() {
  const main = $('#main'); main.innerHTML = '<div class="spinner"></div>';
  const today = slNow().date;
  let all;
  try { all = await store.listBookings(biz.id, addDays(today, -60), addDays(today, 90)); } catch (e) { main.innerHTML = `<p class="empty">Couldn't load bookings: ${esc(e.message)}</p>`; return; }
  const live = all.filter(b => !['cancelled', 'no_show'].includes(b.status));
  const weekEnd = addDays(today, 6), monthStart = today.slice(0, 8) + '01';
  const todayCount = live.filter(b => b.date === today).length;
  const weekCount = live.filter(b => b.date >= today && b.date <= weekEnd).length;
  const monthRev = all.filter(b => b.status === 'done' && b.date >= monthStart && b.date <= today).reduce((s, b) => s + (b.price || 0), 0);
  const newCount = all.filter(b => b.status === 'new' && b.date >= today).length;
  const mStart = monthStartIso();
  const brought = all.filter(b => (b.created_at || '') >= mStart && !['cancelled', 'no_show'].includes(b.status));
  const broughtRs = brought.reduce((t, b) => t + (b.price || 0), 0);
  seen = new Set(all.map(b => b.id));

  let list = view === 'past' ? all.filter(b => b.date < today).sort((a, c) => (c.date + c.start_time).localeCompare(a.date + a.start_time))
    : all.filter(b => b.date >= today && (view === 'upcoming' || b.status === 'new')).sort((a, c) => (a.date + a.start_time).localeCompare(c.date + c.start_time));
  const byDay = {}; list.forEach(b => (byDay[b.date] ||= []).push(b));

  main.innerHTML = `${limitBanner()}
   ${newCount ? `<div class="card banner waitbar"><div><b>${newCount} booking${newCount > 1 ? 's are' : ' is'} waiting for your reply</b><span>Customers feel sure when you confirm quickly. Tap Confirm to send them a WhatsApp message.</span></div><button class="btn sm" data-v="new">Show them</button></div>` : ''}
   <div class="bar"><h1>Bookings</h1>
    <div class="seg" role="group" aria-label="Show">
     <button data-v="upcoming" aria-pressed="${view === 'upcoming'}">Upcoming</button>
     <button data-v="new" aria-pressed="${view === 'new'}">Needs reply${newCount ? ` (${newCount})` : ''}</button>
     <button data-v="past" aria-pressed="${view === 'past'}">Past</button>
    </div></div>
   <div class="stats">
    <div class="card stat"><b>${todayCount}</b><span>Today</span></div>
    <div class="card stat"><b>${weekCount}</b><span>Next 7 days</span></div>
    <div class="card stat"><b>${rs(monthRev)}</b><span>Done this month</span></div>
   </div>
   <div class="card summary"><span>This month Slotly brought you</span><b>${brought.length} booking${brought.length === 1 ? '' : 's'}</b><span>worth <b>${rs(broughtRs)}</b></span>
    <button class="btn ghost sm" id="alertsBtn" type="button">${alertLabel()}</button></div>
   ${Object.keys(byDay).length ? Object.entries(byDay).map(([d, bs]) => `
     <div class="day-h">${d === today ? 'Today · ' : d === addDays(today, 1) ? 'Tomorrow · ' : ''}${esc(prettyDate(d))}</div>
     <div class="card">${bs.map(row).join('')}</div>`).join('')
    : `<div class="card empty">${view === 'past' ? 'No past bookings yet.' : view === 'new' ? 'All caught up. No bookings waiting for a reply.' : `No upcoming bookings yet. Share your page link to start getting bookings.<br><br><button class="btn sm" data-go="share">Share my page</button>`}</div>`}`;
  $$('[data-v]').forEach(b => b.onclick = () => { view = b.dataset.v; bookings(); });
  $$('[data-go]').forEach(b => b.onclick = () => show(b.dataset.go));
  $$('[data-st]').forEach(b => b.onclick = () => setStatus(all.find(x => x.id === b.dataset.id), b.dataset.st));
  $('#alertsBtn').onclick = askAlerts;
}

/* ───────── New booking alerts (while the dashboard is open) ───────── */
let seen = null, unseen = 0;
const baseTitle = document.title;
const alertLabel = () => !('Notification' in window) ? '🔔 Alerts on while open' : Notification.permission === 'granted' ? '🔔 Alerts on' : '🔔 Turn on alerts';
async function askAlerts() {
  beep();
  if ('Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch (e) { } }
  toast(('Notification' in window && Notification.permission === 'granted') ? 'You\'ll get an alert for new bookings while this page is open' : 'A sound plays for new bookings while this page is open');
  const b = $('#alertsBtn'); if (b) b.textContent = alertLabel();
}
let actx;
function beep() {
  try {
    actx ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(); o.connect(g); g.connect(actx.destination);
    o.frequency.value = 880; g.gain.setValueAtTime(0.0001, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.25, actx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.5); o.start(); o.stop(actx.currentTime + 0.5);
  } catch (e) { }
}
async function poll() {
  if (!biz || !seen || document.hidden) return;
  const today = slNow().date; let all;
  try { all = await store.listBookings(biz.id, addDays(today, -1), addDays(today, 90)); } catch (e) { return; }
  const fresh = all.filter(b => !seen.has(b.id)); if (!fresh.length) return;
  fresh.forEach(b => seen.add(b.id)); unseen += fresh.length;
  document.title = `(${unseen}) New booking · ${baseTitle}`;
  beep(); const b = fresh[0];
  toast(`New booking: ${b.customer_name} · ${b.service_name} · ${prettyDate(b.date)} ${to12(b.start_time)}`);
  try { if ('Notification' in window && Notification.permission === 'granted') new Notification('New booking on Slotly', { body: `${b.customer_name} · ${b.service_name} · ${prettyDate(b.date)} ${to12(b.start_time)}`, icon: 'img/icon-512.png' }); } catch (e) { }
  if (tab === 'bookings') bookings();
}
setInterval(poll, 45000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { unseen = 0; document.title = baseTitle; poll(); } });
function row(b) {
  const [label, cls] = STATUS[b.status] || [b.status, ''];
  const past = b.date < slNow().date;
  const acts = [];
  if (b.status === 'new') acts.push(`<button class="btn sm" data-st="confirmed" data-id="${esc(b.id)}">Confirm</button>`);
  if (['new', 'confirmed'].includes(b.status)) {
    acts.push(`<button class="btn ghost sm" data-st="done" data-id="${esc(b.id)}">Done</button>`);
    acts.push(`<button class="btn danger sm" data-st="${past ? 'no_show' : 'cancelled'}" data-id="${esc(b.id)}">${past ? 'No-show' : 'Cancel'}</button>`);
  }
  return `<div class="bk">
   <div class="bk-time"><b>${esc(to12(b.start_time))}</b><span>to ${esc(to12(b.end_time))}</span></div>
   <div class="bk-main"><b>${esc(b.customer_name)}</b> <span class="pill ${cls}">${label}</span>
    <div class="muted">${esc(b.service_name)} · ${rs(b.price)} · Ref ${esc(b.ref)}</div>
    <div style="margin-top:4px"><a href="tel:+${esc(b.customer_phone)}">${esc(prettyPhone(b.customer_phone))}</a> · <a href="${esc(waUrl(b.customer_phone, `Hi ${b.customer_name}, this is ${biz.name}.`))}" target="_blank" rel="noopener">WhatsApp</a></div>
    ${b.note ? `<div class="muted" style="margin-top:4px">Note: ${esc(b.note)}</div>` : ''}
   </div>
   <div class="bk-act">${acts.join('')}</div></div>`;
}
async function setStatus(b, st) {
  if ((st === 'cancelled' || st === 'no_show') && !confirm(`Mark ${b.customer_name}'s booking as ${STATUS[st][0].toLowerCase()}? The time becomes free again.`)) return;
  try { await store.setStatus(b.id, st); } catch (e) { return toast(e.message, 'bad'); }
  if (st === 'confirmed') {
    const msg = `Hi ${b.customer_name}! Your booking at ${biz.name} is confirmed ✅\n\n${b.service_name}\n${prettyDate(b.date)} at ${to12(b.start_time)}\nRef: ${b.ref}\n\nSee you then!`;
    window.open(waUrl(b.customer_phone, msg), '_blank', 'noopener');
  }
  if (st === 'cancelled') {
    window.open(waUrl(b.customer_phone, `Hi ${b.customer_name}, sorry, we have to cancel your ${b.service_name} booking on ${prettyDate(b.date)} at ${to12(b.start_time)} at ${biz.name}. Please book another time: ${pageUrl()}`), '_blank', 'noopener');
  }
  toast(`Marked ${STATUS[st][0].toLowerCase()}`); bookings();
}

/* ───────── Plan ───────── */
const isPro = () => ['pro', 'starter'].includes(biz.plan) && (!biz.pro_until || biz.pro_until >= slNow().date);
function limitBanner() {
  if (isPro() || usage < Math.ceil(CONFIG.FREE_LIMIT * 0.8)) return '';
  const full = usage >= CONFIG.FREE_LIMIT;
  return `<div class="card banner ${full ? 'full' : ''}"><div><b>${full ? 'Your free bookings for this month are used up.' : `You've had ${usage} of ${CONFIG.FREE_LIMIT} free bookings this month.`}</b>
   <span>${full ? 'Customers can still see your page and WhatsApp you, but online booking is paused until next month.' : 'Upgrade to Pro so online booking never stops.'}</span></div>
   <button class="btn sm" data-go="plan">Upgrade to Pro</button></div>`;
}
function plan() {
  const pro = isPro(), pct = Math.min(100, Math.round(usage / CONFIG.FREE_LIMIT * 100)), B = CONFIG.BANK;
  const ref = biz.slug, waMsg = `Hi Slotly! I paid for Pro.\nPage: ${biz.slug}\nPlan: (monthly / yearly)\nSlip attached.`;
  $('#main').innerHTML = `
   <div class="bar"><h1>Plan</h1></div>
   <div class="card panel"><h2>${pro ? 'Pro plan' : 'Free plan'}</h2>
    ${pro ? `<p>Unlimited online bookings${biz.pro_until ? ` until <b>${esc(prettyDate(biz.pro_until))}</b>` : ''}.</p>`
      : `<p class="muted" style="margin-bottom:12px">${CONFIG.FREE_LIMIT} online bookings a month, free forever.</p>
    <div class="meter" role="img" aria-label="${usage} of ${CONFIG.FREE_LIMIT} bookings used"><i style="width:${pct}%"></i></div>
    <p style="margin-top:8px"><b>${usage}</b> of ${CONFIG.FREE_LIMIT} bookings used this month</p>`}
    ${usage ? `<p style="margin-top:10px">This month Slotly brought you <b>${usage} online booking${usage === 1 ? '' : 's'}</b>. Pro costs less than one or two of them.</p>` : ''}
   </div>
   ${pro && !biz.pro_until ? '' : `<div class="card panel"><h2>${pro ? 'Renew Pro' : 'Upgrade to Pro'}</h2>
    <div class="prices">
     <div class="pcard"><b>${rs(CONFIG.PRO_MONTHLY)}</b><span>per month</span></div>
     <div class="pcard best"><b>${rs(CONFIG.PRO_YEARLY)}</b><span>per year · 2 months free</span></div>
    </div>
    <ul class="tips" style="margin:16px 0">
     <li>Unlimited online bookings</li><li>Priority help on WhatsApp</li><li>Your page never pauses in busy months</li>
    </ul>
    <h3 class="sub">How to pay</h3>
    <ol class="paysteps">
     <li>Transfer to <b>${esc(B.bank)}</b>, ${esc(B.branch)} · <b>${esc(B.name)}</b> · Account <b>${esc(B.number)}</b></li>
     <li>Use <b>${esc(ref)}</b> as the payment reference.</li>
     <li>Send the slip on WhatsApp. Pro is switched on within a few hours.</li>
    </ol>
    ${CONFIG.SUPPORT_WHATSAPP ? `<a class="btn" href="${esc(waUrl(CONFIG.SUPPORT_WHATSAPP, waMsg))}" target="_blank" rel="noopener">Send payment slip on WhatsApp</a>` : `<p class="muted">Email the slip to ${esc(CONFIG.SUPPORT_EMAIL)}</p>`}
   </div>`}`;
}

/* ───────── Services ───────── */
function servicesTab() {
  const cats = [...new Set(services.map(s => s.category).filter(Boolean))];
  $('#main').innerHTML = `
   <div class="bar"><h1>Services</h1><button class="btn" id="addSvc">+ Add service</button></div>
   ${services.length ? `<div class="card">${services.map(s => `
     <div class="svc-row ${s.active ? '' : 'off'}">
      <div><b>${esc(s.name)}</b><div class="muted" style="font-size:14px">${esc(s.category || 'No group')} · ${esc(dur(s.duration_min))}${s.active ? '' : ' · hidden'}</div></div>
      <b>${rs(s.price)}</b>
      <div class="svc-act" style="display:flex;gap:6px"><button class="btn ghost sm" data-edit="${esc(s.id)}">Edit</button></div>
     </div>`).join('')}</div>` : `<div class="card empty">No services yet. Add your first one so customers can book.</div>`}
   <datalist id="catList">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist>`;
  $('#addSvc').onclick = () => editService();
  $$('[data-edit]').forEach(b => b.onclick = () => editService(services.find(s => s.id === b.dataset.edit)));
}
function editService(s) {
  const d = $('#dlg'), f = $('#dlgForm'), isNew = !s; s = s || { name: '', category: '', price: '', duration_min: 30, description: '', active: true };
  f.innerHTML = `<h2>${isNew ? 'Add service' : 'Edit service'}</h2>
   <div class="field"><label for="sName">Name</label><input id="sName" type="text" maxlength="80" value="${esc(s.name)}" required></div>
   <div class="grid2">
    <div class="field"><label for="sPrice">Price (Rs)</label><input id="sPrice" type="number" min="0" step="50" inputmode="numeric" value="${esc(s.price)}"></div>
    <div class="field"><label for="sDur">Time it takes</label><select id="sDur">${[15, 20, 30, 45, 60, 75, 90, 120, 150, 180, 240].map(m => `<option value="${m}" ${+s.duration_min === m ? 'selected' : ''}>${dur(m)}</option>`).join('')}</select></div>
   </div>
   <div class="field"><label for="sCat">Group (e.g. Women, Men, Bridal)</label><input id="sCat" type="text" list="catList" maxlength="40" value="${esc(s.category || '')}"></div>
   <div class="field"><label for="sDesc">Short description (optional)</label><input id="sDesc" type="text" maxlength="300" value="${esc(s.description || '')}"></div>
   <label class="switch" style="margin:4px 0 16px"><input type="checkbox" id="sActive" ${s.active ? 'checked' : ''}> Show on my page</label>
   <div class="dlg-act">${isNew ? '' : '<button class="btn danger" value="del" id="sDel" style="margin-right:auto">Delete</button>'}<button class="btn ghost" value="cancel" formnovalidate>Cancel</button><button class="btn" value="save" id="sSave">Save</button></div>`;
  d.showModal(); $('#sName').focus();
  $('#sSave').onclick = async e => {
    e.preventDefault();
    const row = { name: $('#sName').value.trim(), price: Math.round(+$('#sPrice').value), duration_min: +$('#sDur').value, category: $('#sCat').value.trim() || null, description: $('#sDesc').value.trim() || null, active: $('#sActive').checked };
    if (row.name.length < 2) return toast('Please enter a service name', 'bad');
    if (!Number.isFinite(row.price) || row.price < 0 || $('#sPrice').value === '') return toast('Please enter a price', 'bad');
    try { await store.saveService(isNew ? { ...row, business_id: biz.id } : { ...row, id: s.id, business_id: biz.id }); } catch (er) { return toast(er.message, 'bad'); }
    d.close(); services = await store.listServices(biz.id); toast('Saved'); servicesTab();
  };
  const del = $('#sDel');
  if (del) del.onclick = async e => {
    e.preventDefault();
    if (!confirm(`Delete "${s.name}"? Past bookings keep their details.`)) return;
    try { await store.deleteService(s.id); } catch (er) { return toast(er.message, 'bad'); }
    d.close(); services = await store.listServices(biz.id); toast('Deleted'); servicesTab();
  };
}

/* ───────── Hours ───────── */
function hours() {
  const h = biz.hours || {};
  $('#main').innerHTML = `
   <div class="bar"><h1>Opening hours</h1></div>
   <div class="card panel"><h2>Weekly hours</h2>
    ${[1, 2, 3, 4, 5, 6, 0].map(d => { const v = h[String(d)]; return `<div class="hrow" data-day="${d}">
      <b>${DAY_NAMES[d]}</b>
      <label class="switch"><input type="checkbox" class="hOpen" ${v ? 'checked' : ''} aria-label="Open on ${DAY_NAMES[d]}"><span>${v ? 'Open' : 'Closed'}</span></label>
      <div class="times"><input type="time" class="hFrom" value="${v ? v[0] : '09:00'}" ${v ? '' : 'disabled'} aria-label="${DAY_NAMES[d]} opens"> to <input type="time" class="hTo" value="${v ? v[1] : '18:00'}" ${v ? '' : 'disabled'} aria-label="${DAY_NAMES[d]} closes"></div></div>`; }).join('')}
   </div>
   <div class="card panel"><h2>Booking times</h2>
    <div class="field" style="max-width:320px"><label for="slotMin">Offer a start time every</label>
     <select id="slotMin">${[15, 20, 30, 45, 60].map(m => `<option value="${m}" ${biz.slot_minutes === m ? 'selected' : ''}>${m} minutes</option>`).join('')}</select>
     <small>For example, every 30 minutes gives 9:00, 9:30, 10:00…</small></div>
    <label class="autoc"><input type="checkbox" id="autoConf" ${biz.auto_confirm !== false ? 'checked' : ''}>
     <span><b>Confirm bookings automatically</b><small>Recommended. Customers see "Confirmed" straight away, because only free times can be booked. Turn off if you want to check each booking first.</small></span></label>
   </div>
   <div class="card panel"><h2>Closed days</h2>
    <p class="muted" style="margin-bottom:12px">Holidays or days off. Customers can't book on these dates.</p>
    <div style="display:flex;gap:8px;max-width:360px"><input type="date" id="closeDate" min="${slNow().date}"><button class="btn ghost" id="addClose">Add</button></div>
    <div class="chips" id="closedList"></div>
   </div>
   <button class="btn" id="saveHours">Save hours</button>`;
  let closed = [...(biz.closed_dates || [])].filter(d => d >= slNow().date).sort();
  const drawClosed = () => { $('#closedList').innerHTML = closed.map(d => `<span>${esc(prettyDate(d))}<button data-rm="${d}" aria-label="Remove ${esc(prettyDate(d))}">×</button></span>`).join('') || '<span class="muted" style="background:none;padding:0">None</span>'; $$('[data-rm]').forEach(b => b.onclick = () => { closed = closed.filter(x => x !== b.dataset.rm); drawClosed(); }); };
  drawClosed();
  $$('.hOpen').forEach(c => c.onchange = () => { const r = c.closest('.hrow'); $$('input[type=time]', r).forEach(i => i.disabled = !c.checked); c.nextElementSibling.textContent = c.checked ? 'Open' : 'Closed'; });
  $('#addClose').onclick = () => { const v = $('#closeDate').value; if (!v) return; if (!closed.includes(v)) closed.push(v); closed.sort(); drawClosed(); };
  $('#saveHours').onclick = async () => {
    const out = {};
    for (const r of $$('.hrow')) {
      const d = r.dataset.day;
      if (!$('.hOpen', r).checked) { out[d] = null; continue; }
      const a = $('.hFrom', r).value, b = $('.hTo', r).value;
      if (!a || !b || toMin(b) <= toMin(a)) return toast(`${DAY_NAMES[d]}: closing time must be after opening time`, 'bad');
      out[d] = [a, b];
    }
    const patch = { hours: out, slot_minutes: +$('#slotMin').value, closed_dates: closed, auto_confirm: $('#autoConf').checked };
    try { await store.updateBusiness(biz.id, patch); Object.assign(biz, patch); toast('Hours saved'); } catch (e) { toast(e.message, 'bad'); }
  };
}

/* ───────── My page ───────── */
const SWATCHES = ['#b4532a', '#9d174d', '#6d28d9', '#1d4ed8', '#0f766e', '#15803d', '#a16207', '#1d1a16'];
function page() {
  $('#main').innerHTML = `
   <div class="bar"><h1>My page</h1><a class="btn ghost" href="${esc(pageUrl())}" target="_blank" rel="noopener">View my page</a></div>
   <div class="card panel"><h2>Photos</h2>
    <div class="photos">
     <div><div class="ph logo" id="phLogo">${biz.logo_url ? `<img src="${esc(biz.logo_url)}" alt="Logo">` : 'No logo'}</div><label class="btn ghost sm" style="margin-top:8px;width:120px">Change logo<input type="file" accept="image/jpeg,image/png,image/webp" id="upLogo" hidden></label></div>
     <div><div class="ph cover" id="phCover">${biz.cover_url ? `<img src="${esc(biz.cover_url)}" alt="Cover">` : 'No cover photo'}</div><label class="btn ghost sm" style="margin-top:8px">Change cover photo<input type="file" accept="image/jpeg,image/png,image/webp" id="upCover" hidden></label></div>
    </div>
   </div>
   <div class="card panel"><h2>Details</h2>
    <div class="grid2">
     <div class="field"><label for="pName">Business name</label><input id="pName" type="text" maxlength="80" value="${esc(biz.name)}"></div>
     <div class="field"><label for="pCat">Type of business</label><input id="pCat" type="text" maxlength="40" value="${esc(biz.category || '')}"></div>
    </div>
    <div class="field"><label for="pTag">Short line under your name</label><input id="pTag" type="text" maxlength="120" value="${esc(biz.tagline || '')}"></div>
    <div class="field"><label for="pAbout">About</label><textarea id="pAbout" maxlength="1200">${esc(biz.about || '')}</textarea></div>
    <div class="grid2">
     <div class="field"><label for="pWa">WhatsApp number for bookings</label><input id="pWa" type="tel" value="${esc(prettyPhone(biz.whatsapp))}"></div>
     <div class="field"><label for="pPhone">Phone (optional)</label><input id="pPhone" type="tel" value="${esc(biz.phone || '')}"></div>
    </div>
    <div class="field"><label for="pAddr">Address</label><input id="pAddr" type="text" maxlength="200" value="${esc(biz.address || '')}"></div>
    <div class="grid2">
     <div class="field"><label for="pMaps">Google Maps link (optional)</label><input id="pMaps" type="url" value="${esc(biz.maps_url || '')}" placeholder="https://maps.app.goo.gl/…"></div>
     <div class="field"><label for="pIg">Instagram (optional)</label><input id="pIg" type="text" value="${esc(biz.instagram || '')}" placeholder="@yourpage"></div>
    </div>
    <div class="field"><label>Page colour</label><div class="swatches">${SWATCHES.map(c => `<button type="button" class="sw" data-c="${c}" style="background:${c}" aria-label="Colour ${c}" aria-pressed="${(biz.accent || '').toLowerCase() === c}"></button>`).join('')}</div></div>
    <button class="btn" id="savePage" style="margin-top:8px">Save changes</button>
   </div>`;
  let accent = biz.accent;
  $$('.sw').forEach(b => b.onclick = () => { accent = b.dataset.c; $$('.sw').forEach(x => x.setAttribute('aria-pressed', x === b)); document.documentElement.style.setProperty('--accent', accent); });
  const up = (inp, kind, box, field) => $(inp).onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      toast('Uploading…');
      const blob = await shrinkImage(file, kind === 'logo' ? 600 : 1600);
      const url = await store.uploadPhoto(biz.id, kind, blob);
      await store.updateBusiness(biz.id, { [field]: url }); biz[field] = url;
      $(box).innerHTML = `<img src="${esc(url)}" alt="">`; toast('Photo updated');
    } catch (er) { toast(er.message, 'bad'); }
    e.target.value = '';
  };
  up('#upLogo', 'logo', '#phLogo', 'logo_url'); up('#upCover', 'cover', '#phCover', 'cover_url');
  $('#savePage').onclick = async () => {
    const wa = normPhone($('#pWa').value);
    if ($('#pName').value.trim().length < 2) return toast('Please enter the business name', 'bad');
    if (!wa) return toast('Please enter a valid WhatsApp number, e.g. 077 123 4567', 'bad');
    const maps = $('#pMaps').value.trim();
    if (maps && !/^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|(www\.)?google\.[a-z.]+\/maps)/.test(maps)) return toast('Paste a Google Maps link (starts with https://maps.app.goo.gl/)', 'bad');
    const patch = { name: $('#pName').value.trim(), category: $('#pCat').value.trim(), tagline: $('#pTag').value.trim() || null, about: $('#pAbout').value.trim() || null, whatsapp: wa, phone: $('#pPhone').value.trim() || null, address: $('#pAddr').value.trim() || null, maps_url: maps || null, instagram: $('#pIg').value.trim().replace(/^@/, '') || null, accent };
    try { await store.updateBusiness(biz.id, patch); Object.assign(biz, patch); $('#who').textContent = biz.name; toast('Saved'); } catch (e) { toast(e.message, 'bad'); }
  };
}

/* ───────── Share ───────── */
function share() {
  const url = pageUrl();
  const text = `Book your appointment at ${biz.name} online 👇\n${url}`;
  $('#main').innerHTML = `
   <div class="bar"><h1>Share your page</h1></div>
   <div class="card panel"><h2>Your booking link</h2>
    <div class="share-url"><input type="text" id="url" value="${esc(url)}" readonly aria-label="Your page link"><button class="btn" id="copy">Copy</button></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
     <a class="btn ghost sm" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Share on WhatsApp</a>
     <a class="btn ghost sm" href="${esc(url)}" target="_blank" rel="noopener">Open page</a>
    </div>
   </div>
   <div class="card panel"><h2>QR code for your counter</h2>
    <div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap">
     <img class="qr" alt="QR code to your booking page" src="https://api.qrserver.com/v1/create-qr-code/?size=360x360&margin=0&data=${encodeURIComponent(url)}">
     <div><p class="muted" style="max-width:340px">Print this and put it at the counter or on the door. Customers scan it to book their next visit.</p>
     <a class="btn ghost sm" style="margin-top:12px" href="https://api.qrserver.com/v1/create-qr-code/?size=1000x1000&format=png&data=${encodeURIComponent(url)}" target="_blank" rel="noopener" download="booking-qr.png">Download QR</a></div>
    </div>
   </div>
   <div class="card panel"><h2>Where to put your link</h2>
    <ul class="tips">
     <li><b>Instagram bio:</b> Edit profile → Links → Add link.</li>
     <li><b>WhatsApp Business:</b> Settings → Business tools → Profile → Website.</li>
     <li><b>Google Maps:</b> In your Google Business Profile, add it as your website or booking link.</li>
     <li><b>Quick reply:</b> When customers ask for prices or times, send the link.</li>
    </ul>
   </div>`;
  $('#copy').onclick = async () => { try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch (e) { $('#url').select(); toast('Press and hold to copy'); } };
}

boot();
