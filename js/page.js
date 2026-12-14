import { CONFIG } from './config.js';
import { store, isDemo } from './store.js';
import { esc, rs, $, $$, normPhone, slNow, addDays, dow, dayShort, prettyDate, to12, freeSlots, isOpenNow, waUrl, toast, errText, DAY_NAMES, toMin } from './util.js';

const RESERVED = new Set(['', 'b.html', 'index.html', 'login.html', 'dashboard.html']);
function getSlug() {
  const q = new URLSearchParams(location.search).get('s');
  if (q) return q.toLowerCase();
  const last = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '').toLowerCase();
  if (!RESERVED.has(last) && /^[a-z0-9-]{3,40}$/.test(last)) return last;
  return isDemo ? 'glow-demo' : '';
}

let slug = getSlug();
let biz, services = [], state = {};

if (isDemo) $('#demoBar').innerHTML = `<div class="demo-bar">Demo mode: bookings are saved in this browser only. <a href="dashboard.html">Open the owner dashboard</a></div>`;

async function init() {
  let data = null;
  try { data = slug ? await store.getPage(slug) : null; } catch (e) { console.error(e); }
  if (!data && isDemo) { try { data = await store.getPage('glow-demo'); slug = 'glow-demo'; } catch (e) { } }
  if (!data) {
    $('#app').innerHTML = `<div class="notfound"><h1>Page not found</h1><p class="muted" style="margin-top:8px">Check the link, or ask the business for their Slotly page.</p></div>`;
    return;
  }
  ({ business: biz, services } = data);
  document.documentElement.style.setProperty('--accent', biz.accent || '#b4532a');
  document.title = `${biz.name} | Book online`;
  const md = document.querySelector('meta[name=description]');
  if (md) md.content = `${biz.name}: ${biz.tagline || 'see services and prices and book online'}.`;
  render(); loadReply();
}

function initials(n) { return n.split(/\s+/).filter(w => /[A-Za-z0-9]/.test(w[0] || '')).slice(0, 2).map(w => w[0]).join('').toUpperCase(); }

function render() {
  const cats = [...new Set(services.map(s => s.category || 'Services'))];
  const open = isOpenNow(biz), today = dow(slNow().date);
  const maps = biz.maps_url || (biz.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(biz.name + ' ' + biz.address)}` : '');
  const ig = biz.instagram ? `https://instagram.com/${biz.instagram.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/$/, '')}` : '';
  $('#app').innerHTML = `
  <div class="cover">${biz.cover_url ? `<img src="${esc(biz.cover_url)}" alt="">` : '<div class="pattern"></div>'}</div>
  <div class="wrap">
    <div class="biz-head">
      <div class="logo">${biz.logo_url ? `<img src="${esc(biz.logo_url)}" alt="${esc(biz.name)} logo">` : esc(initials(biz.name))}</div>
      <div class="biz-title"><h1>${esc(biz.name)}</h1>${biz.tagline ? `<p>${esc(biz.tagline)}</p>` : ''}</div>
    </div>
    <div class="meta">
      <span class="pill ${open ? 'ok' : ''}"><span class="dot"></span>${open ? 'Open now' : 'Closed now'}</span>
      ${biz.category ? `<span>${esc(biz.category)}</span>` : ''}
      ${biz.address ? `<span>${esc(biz.address)}</span>` : ''}
      <span class="pill ok" id="confirmPill">${biz.auto_confirm !== false ? '⚡ Instant confirmation' : ''}</span>
    </div>
    <div class="actions">
      <button class="btn" id="bookTop">Book an appointment</button>
      <a class="btn ghost" href="${esc(waUrl(biz.whatsapp, `Hi ${biz.name}! I found you on Slotly.`))}" target="_blank" rel="noopener">WhatsApp</a>
      ${maps ? `<a class="btn ghost" href="${esc(maps)}" target="_blank" rel="noopener">Directions</a>` : ''}
      ${ig ? `<a class="btn ghost" href="${esc(ig)}" target="_blank" rel="noopener">Instagram</a>` : ''}
    </div>
    <div class="layout">
      <section aria-labelledby="svcTitle">
        <h2 id="svcTitle" class="sr">Services</h2>
        ${cats.length > 1 ? `<div class="cats" role="group" aria-label="Filter services"><button class="chip" data-cat="" aria-pressed="true">All</button>${cats.map(c => `<button class="chip" data-cat="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join('')}</div>` : ''}
        <div id="svcList">${services.length ? '' : '<div class="card empty">No services listed yet.</div>'}</div>
      </section>
      <aside class="side">
        ${biz.about ? `<div class="card"><h2>About</h2><p style="color:var(--ink2);font-size:15px">${esc(biz.about)}</p></div>` : ''}
        <div class="card"><h2>Opening hours</h2><ul class="hours">${[1, 2, 3, 4, 5, 6, 0].map(d => { const h = biz.hours?.[String(d)]; return `<li class="${d === today ? 'today' : ''}"><span>${DAY_NAMES[d]}</span><span>${h ? `${to12(h[0])} – ${to12(h[1])}` : 'Closed'}</span></li>`; }).join('')}</ul></div>
      </aside>
    </div>
  </div>
  <p class="powered">Booking by <a href="index.html">${esc(CONFIG.BRAND)}</a> · <a href="login.html#signup">Get your own free booking page</a></p>`;
  renderServices('');
  $('#bookTop').onclick = () => services.length ? openSheet() : toast('No services to book yet');
  $$('.chip').forEach(c => c.onclick = () => { $$('.chip').forEach(x => x.setAttribute('aria-pressed', x === c)); renderServices(c.dataset.cat); });
}

function dur(m) { return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`; }

function renderServices(cat) {
  const groups = {};
  services.filter(s => !cat || (s.category || 'Services') === cat).forEach(s => (groups[s.category || 'Services'] ||= []).push(s));
  $('#svcList').innerHTML = Object.entries(groups).map(([g, list]) => `
    <div class="svc-group"><h3>${esc(g)}</h3><div class="card">${list.map(s => `
      <div class="svc">
        <div class="svc-info"><b>${esc(s.name)}</b><span>${esc(dur(s.duration_min))}${s.description ? ' · ' + esc(s.description) : ''}</span></div>
        <div class="svc-price">${rs(s.price)}</div>
        <button class="btn sm" data-book="${esc(s.id)}" aria-label="Book ${esc(s.name)}">Book</button>
      </div>`).join('')}</div></div>`).join('');
  $$('[data-book]').forEach(b => b.onclick = () => openSheet(services.find(s => s.id === b.dataset.book)));
}

/* ───────── booking sheet ───────── */
let lastFocus;
function openSheet(service) {
  lastFocus = document.activeElement;
  state = { service: service || null, date: null, time: null };
  $('#sheet').hidden = false; document.body.style.overflow = 'hidden';
  service ? stepDate() : stepService();
}
function closeSheet() { $('#sheet').hidden = true; document.body.style.overflow = ''; lastFocus?.focus?.(); }
$$('[data-close]').forEach(b => b.onclick = closeSheet);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });

function head(title, back) {
  $('#sheetTitle').textContent = title;
  const b = $('#sheetBack'); b.hidden = !back; b.onclick = back || null;
}
function summary() {
  const s = state.service;
  return `<div class="summary"><div><b>${esc(s.name)}</b><br><span class="muted">${esc(dur(s.duration_min))}${state.date ? ' · ' + esc(prettyDate(state.date)) : ''}${state.time ? ' · ' + esc(to12(state.time)) : ''}</span></div><b>${rs(s.price)}</b></div>`;
}

function stepService() {
  head('Choose a service');
  $('#sheetBody').innerHTML = services.map(s => `<button class="slot" style="display:flex;justify-content:space-between;width:100%;text-align:left;padding:14px;margin-bottom:8px" data-s="${esc(s.id)}"><span>${esc(s.name)}<br><small class="muted">${esc(dur(s.duration_min))}</small></span><span>${rs(s.price)}</span></button>`).join('');
  $$('[data-s]').forEach(b => b.onclick = () => { state.service = services.find(x => x.id === b.dataset.s); stepDate(); });
}

function stepDate() {
  head('Pick a date and time', services.length > 1 ? stepService : null);
  const today = slNow().date, days = Array.from({ length: 21 }, (_, i) => addDays(today, i));
  const isClosed = d => (biz.closed_dates || []).includes(d) || !biz.hours?.[String(dow(d))];
  if (!state.date || isClosed(state.date)) state.date = days.find(d => !isClosed(d)) || today;
  $('#sheetBody').innerHTML = `${summary()}
    <div class="days" role="group" aria-label="Date">${days.map(d => `<button class="day" data-d="${d}" aria-pressed="${d === state.date}" ${isClosed(d) ? 'disabled' : ''}><span>${d === today ? 'Today' : dayShort(d)}</span><b>${+d.slice(8)}</b><span>${esc(prettyDate(d).split(' ').pop())}</span></button>`).join('')}</div>
    <div id="slotBox"><div class="spinner"></div></div>`;
  $$('[data-d]').forEach(b => b.onclick = () => { state.date = b.dataset.d; $$('[data-d]').forEach(x => x.setAttribute('aria-pressed', x === b)); loadSlots(); });
  $(`[data-d="${state.date}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center' });
  loadSlots();
}

let slotReq = 0;
async function loadSlots() {
  const my = ++slotReq, box = $('#slotBox'); box.innerHTML = '<div class="spinner"></div>';
  let busy = [];
  try { busy = await store.getBusy(slug, state.date); } catch (e) { if (my === slotReq) box.innerHTML = `<p class="empty">Couldn't load times. Check your connection and try again.</p>`; return; }
  if (my !== slotReq) return;
  const free = freeSlots(biz, state.date, state.service.duration_min, busy);
  if (!free.length) { box.innerHTML = `<p class="empty">No free times on this day. Please try another date.</p>`; return; }
  const part = t => toMin(t) < 720 ? 'Morning' : toMin(t) < 1020 ? 'Afternoon' : 'Evening';
  const groups = {}; free.forEach(t => (groups[part(t)] ||= []).push(t));
  box.innerHTML = Object.entries(groups).map(([g, ts]) => `<div class="label">${g}</div><div class="slots">${ts.map(t => `<button class="slot" data-t="${t}">${to12(t)}</button>`).join('')}</div>`).join('');
  $$('[data-t]').forEach(b => b.onclick = () => { state.time = b.dataset.t; stepDetails(); });
}

function stepDetails() {
  head('Your details', stepDate);
  const saved = (() => { try { return JSON.parse(localStorage.getItem('slotly_me') || '{}'); } catch (e) { return {}; } })();
  $('#sheetBody').innerHTML = `${summary()}
   <form id="bkForm" novalidate>
    <div class="field"><label for="bName">Your name</label><input id="bName" type="text" autocomplete="name" maxlength="60" value="${esc(saved.name || '')}" required></div>
    <div class="field"><label for="bPhone">Mobile number</label><input id="bPhone" type="tel" inputmode="tel" autocomplete="tel" placeholder="07X XXX XXXX" maxlength="16" value="${esc(saved.phone || '')}" required><small>The shop will confirm on this number.</small></div>
    <div class="field"><label for="bNote">Note (optional)</label><textarea id="bNote" maxlength="300" placeholder="Anything the shop should know"></textarea></div>
    <input type="text" id="bWeb" tabindex="-1" autocomplete="off" class="sr" aria-hidden="true">
    <button class="btn block" id="bkBtn" type="submit">Confirm booking</button>
   </form>`;
  $('#bkForm').onsubmit = submit;
}

async function submit(e) {
  e.preventDefault();
  if ($('#bWeb').value) return; // bot
  const name = $('#bName').value.trim(), phone = normPhone($('#bPhone').value), note = $('#bNote').value.trim();
  if (name.length < 2) { toast('Please enter your name', 'bad'); $('#bName').focus(); return; }
  if (!phone) { toast('Please enter a valid mobile number, e.g. 077 123 4567', 'bad'); $('#bPhone').focus(); return; }
  const btn = $('#bkBtn'); btn.disabled = true; btn.textContent = 'Booking…';
  try {
    const r = await store.createBooking({ slug, service_id: state.service.id, date: state.date, start: state.time, name, phone, note });
    try { localStorage.setItem('slotly_me', JSON.stringify({ name, phone: $('#bPhone').value.trim() })); } catch (x) { }
    stepDone(r, name, phone, note);
  } catch (err) {
    toast(errText(err), 'bad'); btn.disabled = false; btn.textContent = 'Confirm booking';
    if (/LIMIT_REACHED/.test(err.message)) { $('#sheetBody').innerHTML = `<div class="done"><h3>Online booking is full this month</h3><p class="muted" style="margin:8px 0 16px">${esc(biz.name)} can still take your booking on WhatsApp.</p><a class="btn block" href="${esc(waUrl(biz.whatsapp, `Hi ${biz.name}! I'd like to book ${state.service.name} on ${prettyDate(state.date)} at ${to12(state.time)}. My name is ${name}.`))}" target="_blank" rel="noopener">Book on WhatsApp</a></div>`; return; }
    if (/SLOT_TAKEN|TOO_SOON/.test(err.message)) setTimeout(stepDate, 900);
  }
}

let replyMin = null;
async function loadReply() {
  const pill = $('#confirmPill'); if (!pill) return;
  if (biz.auto_confirm !== false) return;
  try { replyMin = await store.replyMinutes(biz.slug); } catch (e) { replyMin = null; }
  if (replyMin) pill.textContent = `Usually confirms within ${replyMin < 60 ? replyMin + ' min' : Math.round(replyMin / 60) + ' hr'}`; else pill.remove();
}

function stepDone(r, name, phone, note) {
  const confirmed = r.status === 'confirmed';
  head(confirmed ? 'Booking confirmed' : 'Booking sent');
  const msg = `Hi ${biz.name}! I just booked on Slotly${confirmed ? ' (confirmed)' : ''}.\n\nRef: ${r.ref}\nService: ${r.service_name}\nDate: ${prettyDate(r.date)}\nTime: ${to12(r.start_time)}\nName: ${name}\nPhone: 0${phone.slice(2)}${note ? `\nNote: ${note}` : ''}\n\n${confirmed ? 'See you then!' : 'Please confirm. Thank you!'}`;
  const link = waUrl(biz.whatsapp, msg);
  const wait = replyMin ? ` They usually reply within ${replyMin < 60 ? replyMin + ' minutes' : Math.round(replyMin / 60) + ' hours'}.` : '';
  $('#sheetBody').innerHTML = `<div class="done">
    <div class="tick" aria-hidden="true">✓</div>
    <h3>${confirmed ? 'Your booking is confirmed!' : 'Booking received!'}</h3>
    <p class="muted">${confirmed ? `Your time is reserved at ${esc(biz.name)}. Show your reference when you arrive.` : `${esc(biz.name)} will confirm your time on WhatsApp.${esc(wait)}`}</p>
    <div class="receipt">
      <div><span>Reference</span><b>${esc(r.ref)}</b></div>
      <div><span>Service</span><b>${esc(r.service_name)}</b></div>
      <div><span>When</span><b>${esc(prettyDate(r.date))}, ${esc(to12(r.start_time))}</b></div>
      <div><span>Price</span><b>${rs(r.price)}</b></div>
      <div><span>Status</span><b>${confirmed ? 'Confirmed ✅' : 'Waiting for the shop'}</b></div>
    </div>
    <a class="btn block ${confirmed ? 'ghost' : ''}" href="${esc(link)}" target="_blank" rel="noopener" id="sendWa">${confirmed ? `Send a copy to ${esc(biz.name)} on WhatsApp` : `Send to ${esc(biz.name)} on WhatsApp`}</a>
    <button class="btn ${confirmed ? '' : 'ghost'} block" style="margin-top:10px" data-close>Done</button>
  </div>`;
  $$('#sheetBody [data-close]').forEach(b => b.onclick = closeSheet);
}

init();
