// First-time setup for a new owner: business → page link → services → hours → done.
import { CONFIG } from './config.js';
import { store, isDemo } from './store.js';
import { esc, $, $$, normPhone, slugify, slugOk, toast, errText, toMin, DAY_NAMES } from './util.js';

// Ready-made services per type of business. Owners untick or edit before saving.
const TEMPLATES = {
  'Salon': [['Haircut', 'Women', 2500, 45], ['Haircut', 'Men', 1200, 30], ['Hair colour', 'Women', 8000, 120], ['Blow dry', 'Women', 1500, 30], ['Facial cleanup', 'Skin', 3500, 45]],
  'Barber': [['Haircut', '', 800, 30], ['Beard trim', '', 500, 15], ['Haircut & beard', '', 1200, 45], ['Kids haircut', '', 600, 20]],
  'Beauty & spa': [['Facial', '', 4000, 60], ['Manicure', '', 2000, 45], ['Pedicure', '', 2500, 45], ['Waxing (full legs)', '', 3000, 45], ['Massage (1 hour)', '', 5000, 60]],
  'Nail studio': [['Gel nails', '', 3500, 60], ['Nail art', '', 1500, 30], ['Manicure', '', 2000, 45], ['Pedicure', '', 2500, 45]],
  'Bridal & makeup': [['Bridal dressing', 'Bridal', 25000, 180], ['Bridal trial', 'Bridal', 7500, 90], ['Party makeup', '', 5000, 60], ['Saree draping', '', 2000, 30]],
  'Gym & fitness': [['Personal training session', '', 2500, 60], ['Day pass', '', 800, 60], ['Fitness consultation', '', 0, 30]],
  'Tuition & classes': [['Trial class', '', 0, 60], ['Individual class (1 hour)', '', 2000, 60], ['Group class', '', 1000, 90]],
  'Clinic & therapy': [['Consultation', '', 2000, 30], ['Follow-up visit', '', 1500, 20]],
  'Photo studio': [['Studio photo session', '', 8000, 60], ['Passport photos', '', 500, 15]],
  'Other': [['Appointment', '', 0, 30]]
};
const dur = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60}` : ''}`;
const DURS = [15, 20, 30, 45, 60, 75, 90, 120, 150, 180, 240];

export function setup(onDone) {
  const w = { step: 1, name: '', category: 'Salon', whatsapp: '', address: '', slug: '', slugEdited: false, slugOkay: null, services: [], days: [1, 2, 3, 4, 5, 6], open: '09:00', close: '18:00' };
  const main = $('#main');
  const loadTemplate = () => { w.services = TEMPLATES[w.category].map(([name, category, price, duration_min]) => ({ on: true, name, category, price, duration_min })); };
  loadTemplate();

  const shell = (title, body, next = 'Next', back = true) => {
    main.innerHTML = `<div class="setup">
      <div class="steps-bar" aria-label="Step ${w.step} of 4">${[1, 2, 3, 4].map(i => `<i class="${i <= w.step ? 'on' : ''}"></i>`).join('')}</div>
      <p class="muted step-n">Step ${w.step} of 4</p>
      <h1>${title}</h1>
      <div class="card panel">${body}</div>
      <div class="setup-act">${back ? '<button class="btn ghost" id="wBack" type="button">Back</button>' : '<span></span>'}<button class="btn" id="wNext" type="button">${next}</button></div>
    </div>`;
    if (back) $('#wBack').onclick = () => { w.step--; draw(); };
    window.scrollTo(0, 0);
  };

  function draw() { ({ 1: s1, 2: s2, 3: s3, 4: s4 })[w.step](); }

  // 1. Business details
  function s1() {
    shell('Let’s set up your booking page', `
      ${isDemo ? '<p class="hint">Demo mode: your page is saved in this browser only.</p>' : ''}
      <div class="field"><label for="wName">Business name</label><input id="wName" type="text" maxlength="80" value="${esc(w.name)}" placeholder="e.g. Glow Salon Kandy" autocomplete="organization"></div>
      <div class="field"><label for="wCat">Type of business</label><select id="wCat">${Object.keys(TEMPLATES).map(k => `<option ${k === w.category ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select><small>We'll add common services for you to edit.</small></div>
      <div class="field"><label for="wWa">WhatsApp number for bookings</label><input id="wWa" type="tel" inputmode="tel" placeholder="077 123 4567" value="${esc(w.whatsapp)}"></div>
      <div class="field"><label for="wAddr">Town or address (optional)</label><input id="wAddr" type="text" maxlength="200" value="${esc(w.address)}" placeholder="e.g. 45 Peradeniya Road, Kandy"></div>`, 'Next', false);
    $('#wName').focus();
    $('#wNext').onclick = () => {
      const name = $('#wName').value.trim(), wa = normPhone($('#wWa').value), cat = $('#wCat').value;
      if (name.length < 2) return toast('Please enter your business name', 'bad');
      if (!wa) return toast('Please enter a valid WhatsApp number, e.g. 077 123 4567', 'bad');
      if (cat !== w.category) { w.category = cat; loadTemplate(); }
      w.name = name; w.whatsapp = wa; w.address = $('#wAddr').value.trim();
      if (!w.slugEdited) w.slug = slugify(name);
      w.step = 2; draw();
    };
  }

  // 2. Page address
  function s2() {
    const host = isDemo ? 'slotlysrilanka.lk' : location.host;
    shell('Choose your page link', `
      <div class="field"><label for="wSlug">Your link</label>
       <div class="slug"><span>${esc(host)}/</span><input id="wSlug" type="text" maxlength="40" value="${esc(w.slug)}" autocapitalize="off" spellcheck="false" aria-describedby="slugMsg"></div>
       <small id="slugMsg" aria-live="polite"></small></div>
      <p class="muted">Customers open this link to book. Short and easy to say works best, like <b>glowkandy</b>.</p>`);
    let t;
    const check = async () => {
      const v = $('#wSlug').value.trim().toLowerCase(); w.slug = v; w.slugOkay = null;
      const m = $('#slugMsg');
      if (!slugOk(v)) { m.textContent = v.length < 3 ? 'At least 3 letters.' : 'Use only small letters, numbers and single dashes.'; m.className = 'bad'; w.slugOkay = false; return; }
      m.textContent = 'Checking…'; m.className = '';
      try { const ok = await store.slugAvailable(v); if (v !== w.slug) return; w.slugOkay = ok; m.textContent = ok ? '✓ Available' : 'Taken. Try another.'; m.className = ok ? 'ok' : 'bad'; }
      catch (e) { m.textContent = ''; }
    };
    $('#wSlug').oninput = () => { w.slugEdited = true; $('#wSlug').value = $('#wSlug').value.toLowerCase().replace(/[^a-z0-9-]/g, ''); clearTimeout(t); t = setTimeout(check, 350); };
    check();
    $('#wNext').onclick = async () => {
      if (w.slugOkay === null) await check();
      if (!w.slugOkay) return toast('Please choose an available link', 'bad');
      w.step = 3; draw();
    };
  }

  // 3. Services
  function s3() {
    shell('Your services and prices', `
      <p class="muted" style="margin-bottom:12px">Untick what you don't offer and fix the prices. You can change everything later.</p>
      <div id="svcList"></div>
      <button class="btn ghost sm" id="addRow" type="button" style="margin-top:12px">+ Add another service</button>`);
    const list = $('#svcList');
    const render = () => {
      list.innerHTML = w.services.map((s, i) => `<div class="wsvc ${s.on ? '' : 'off'}" data-i="${i}">
        <label class="tick"><input type="checkbox" ${s.on ? 'checked' : ''} aria-label="Offer ${esc(s.name || 'this service')}"></label>
        <input type="text" class="wn" maxlength="80" value="${esc(s.name)}" placeholder="Service name" aria-label="Service name">
        <div class="wp"><span>Rs</span><input type="number" class="wpr" min="0" step="50" inputmode="numeric" value="${esc(s.price)}" aria-label="Price"></div>
        <select class="wd" aria-label="Time it takes">${DURS.map(m => `<option value="${m}" ${m === s.duration_min ? 'selected' : ''}>${dur(m)}</option>`).join('')}</select>
      </div>`).join('');
      $$('.wsvc', list).forEach(r => {
        const s = w.services[+r.dataset.i];
        $('input[type=checkbox]', r).onchange = e => { s.on = e.target.checked; r.classList.toggle('off', !s.on); };
        $('.wn', r).oninput = e => s.name = e.target.value;
        $('.wpr', r).oninput = e => s.price = e.target.value === '' ? '' : Math.round(+e.target.value);
        $('.wd', r).onchange = e => s.duration_min = +e.target.value;
      });
    };
    render();
    $('#addRow').onclick = () => { w.services.push({ on: true, name: '', category: '', price: '', duration_min: 30 }); render(); $$('.wn', list).pop().focus(); };
    $('#wNext').onclick = () => {
      const on = w.services.filter(s => s.on);
      if (!on.length) return toast('Choose at least one service', 'bad');
      const bad = on.find(s => String(s.name).trim().length < 2 || s.price === '' || !(s.price >= 0));
      if (bad) return toast('Each ticked service needs a name and a price (0 is fine)', 'bad');
      w.step = 4; draw();
    };
  }

  // 4. Hours, then create everything
  function s4() {
    shell('When are you open?', `
      <div class="field"><label>Open on</label><div class="daypick">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button type="button" data-d="${d}" aria-pressed="${w.days.includes(d)}">${DAY_NAMES[d].slice(0, 3)}</button>`).join('')}</div></div>
      <div class="grid2">
       <div class="field"><label for="wOpen">Opens</label><input id="wOpen" type="time" value="${w.open}"></div>
       <div class="field"><label for="wClose">Closes</label><input id="wClose" type="time" value="${w.close}"></div>
      </div>
      <p class="muted">Different hours on some days? Change them later in the Hours tab.</p>`, 'Create my page');
    $$('[data-d]').forEach(b => b.onclick = () => { const d = +b.dataset.d; w.days = w.days.includes(d) ? w.days.filter(x => x !== d) : [...w.days, d]; b.setAttribute('aria-pressed', w.days.includes(d)); });
    $('#wNext').onclick = async () => {
      w.open = $('#wOpen').value; w.close = $('#wClose').value;
      if (!w.days.length) return toast('Choose at least one open day', 'bad');
      if (!w.open || !w.close || toMin(w.close) <= toMin(w.open)) return toast('Closing time must be after opening time', 'bad');
      const btn = $('#wNext'); btn.disabled = true; btn.textContent = 'Creating your page…';
      try {
        const biz = await store.createMyBusiness({ slug: w.slug, name: w.name, category: w.category, whatsapp: w.whatsapp });
        const hours = {}; for (let d = 0; d < 7; d++) hours[d] = w.days.includes(d) ? [w.open, w.close] : null;
        await store.updateBusiness(biz.id, { hours, address: w.address || null });
        let i = 0;
        for (const s of w.services.filter(x => x.on)) await store.saveService({ business_id: biz.id, name: s.name.trim(), category: s.category || null, price: +s.price, duration_min: s.duration_min, description: null, active: true, sort: ++i });
        done(biz);
      } catch (e) {
        btn.disabled = false; btn.textContent = 'Create my page';
        const m = String(e.message || '');
        if (/SLUG_TAKEN/.test(m)) { toast(errText(e), 'bad'); w.step = 2; w.slugOkay = null; return draw(); }
        if (/ALREADY_HAS_BUSINESS/.test(m)) return onDone();
        toast(/[A-Z_]{6,}/.test(m) ? errText(e) : m || 'Could not create your page', 'bad');
      }
    };
  }

  function done(biz) {
    const url = isDemo ? new URL(`b.html?s=${biz.slug}`, location.href).href : `${location.origin}/${biz.slug}`;
    const text = `Book your appointment at ${biz.name} online 👇\n${url}`;
    main.innerHTML = `<div class="setup">
      <div class="tickbig" aria-hidden="true">✓</div>
      <h1>Your page is live!</h1>
      <p class="muted" style="margin:6px 0 18px">Share this link and customers can start booking right away. Free for up to ${CONFIG.FREE_LIMIT} bookings a month.</p>
      <div class="card panel">
        <div class="share-url"><input type="text" id="doneUrl" value="${esc(url)}" readonly aria-label="Your page link"><button class="btn" id="doneCopy" type="button">Copy</button></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          <a class="btn ghost sm" href="${esc(url)}" target="_blank" rel="noopener">Open my page</a>
          <a class="btn ghost sm" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Share on WhatsApp</a>
        </div>
      </div>
      <h3 class="sub">Next steps</h3>
      <ul class="tips"><li>Add your logo and a cover photo in <b>My page</b>.</li><li>Put the link in your Instagram bio and WhatsApp Business profile.</li><li>Print the QR code from <b>Share</b> for your counter.</li></ul>
      <button class="btn" id="toDash" type="button" style="margin-top:14px">Go to my dashboard</button>
    </div>`;
    $('#doneCopy').onclick = async () => { try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch (e) { $('#doneUrl').select(); toast('Press and hold to copy'); } };
    $('#toDash').onclick = () => { location.hash = 'page'; onDone(); };
  }

  draw();
}
