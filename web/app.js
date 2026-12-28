/* Spintelligence (Beyblade X Counter Picker) - browser UI.
 * Same data and the same matchup model as beycounter/engine.py (kept in sync by hand). */
(() => {
  'use strict';

  const DATA_URLS = ['data/beyblade_x.json', '../beycounter/data/beyblade_x.json'];
  const LS_KEY = 'beycounter.collection';
  const RECENT_KEY = 'spintelligence.recent';
  const QUICK = ['DranSword 3-60F', 'DranBuster 1-60A', 'WizardRod 5-70DB', 'PhoenixWing 9-60GF', 'KnightShield 3-80N', 'HellsScythe 4-60T',
    'CobaltDragoon 2-60C', 'SharkEdge 3-60LF', 'UnicornSting 5-60GP', 'HellsChain 5-60HT', 'WizardArrow 4-80B', 'CobaltDrake 4-60F'];
  const VERSION = '1.1.1';
  const SLOT_ORDER = ['blade', 'lock_chip', 'main_blade', 'assist_blade', 'assist_blade_2', 'ratchet', 'bit'];
  const BEATS = { Attack: 'Stamina', Stamina: 'Defense', Defense: 'Attack' };
  const K = { KO_SCALE: 25, BURST_SCALE: 30, SPIN_SCALE: 20, DASH_WEIGHT: 0.25, WEIGHT_PER_GRAM: 2.0, TYPE_BONUS: 1.1, MARGIN_GAIN: 3.0 };
  const PLACEHOLDER = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#f3f4f6"/>' +
    '<circle cx="50" cy="50" r="36" fill="none" stroke="#c7cad3" stroke-width="7"/><circle cx="50" cy="50" r="12" fill="#c7cad3"/></svg>');

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const sig = x => 1 / (1 + Math.exp(-x));
  const localImage = n => n ? n.replace(/[^A-Za-z0-9._-]/g, '_') : null;
  const lineOf = m => m.line || 'Hasbro';

  let DB = null;
  let collection = loadCollection();
  const state = { opponent: null, pool: 'all', line: '', type: '', shown: 8, browseType: '' };

  // ------------------------------------------------------------------ data
  function buildDb(data) {
    const parts = new Map(data.parts.map(p => [p.id, p]));
    const models = new Map(data.models.map(m => [m.id, { ...m, custom: false }]));
    const db = { meta: data.meta, parts, models, partsList: data.parts, modelsList: [...models.values()], avgs: {} };
    const sums = {};
    for (const p of data.parts) {
      if (p.attack == null) continue;
      for (const key of [`${p.classification}|${p.type || ''}`, `${p.classification}|`]) {
        const a = (sums[key] ||= [0, 0, 0, 0, 0, 0, 0]);
        a[0]++; a[1] += p.attack || 0; a[2] += p.defense || 0; a[3] += p.stamina || 0;
        a[4] += p.dash || 0; a[5] += p.burst_resistance || 0; a[6] += p.weight_g || 0;
      }
    }
    for (const [k, a] of Object.entries(sums)) db.avgs[k] = a.slice(1).map(v => v / a[0]);
    db.max = { attack: 1, defense: 1, stamina: 1, dash: 1, burst_resistance: 1 };
    for (const m of db.modelsList) {
      const t = totals(m, db);
      for (const k of Object.keys(db.max)) db.max[k] = Math.max(db.max[k], t[k]);
    }
    return db;
  }

  function akas(p) {
    return (p.aka || '').split(/<br\s*\/?>|,|\//).map(a => a.replace(/\(.*?\)/g, '').trim()).filter(Boolean);
  }

  function partStats(p, db = DB) {
    if (p.classification === 'Lock Chip') return { a: 0, d: 0, s: 0, da: 0, b: 0, w: p.weight_g ?? 1.7, est: p.weight_g == null };
    const avg = db.avgs[`${p.classification}|${p.type || ''}`] || db.avgs[`${p.classification}|`] || [0, 0, 0, 0, 0, 0];
    const raw = [p.attack, p.defense, p.stamina, p.dash, p.burst_resistance, p.weight_g];
    let est = !!p.estimated;
    const v = raw.map((x, i) => {
      if (x != null) return x;
      if ((i === 3 || i === 4) && p.classification !== 'Bit') return 0;
      est = true;
      return avg[i];
    });
    return { a: v[0], d: v[1], s: v[2], da: v[3], b: v[4], w: v[5], est };
  }

  function totals(m, db = DB) {
    const t = { attack: 0, defense: 0, stamina: 0, dash: 0, burst_resistance: 0, weight_g: 0, estimated: false };
    for (const [slot, pid] of Object.entries(m.parts)) {
      const p = db.parts.get(pid);
      if (!p) continue;
      const s = partStats(p, db);
      t.attack += s.a; t.defense += s.d; t.stamina += s.s; t.weight_g += s.w;
      t.estimated = t.estimated || s.est;
      if (slot === 'bit') { t.dash = s.da; t.burst_resistance = s.b; }
    }
    return t;
  }

  // ---------------------------------------------------------------- engine
  function typeAdvantage(mine, theirs) {
    if (BEATS[mine] === theirs) return 1;
    if (BEATS[theirs] === mine) return -1;
    return 0;
  }

  function pressure(me, them) {
    const ko = (me.attack + K.DASH_WEIGHT * me.dash) - them.defense + K.WEIGHT_PER_GRAM * (me.weight_g - them.weight_g) - 15;
    const burst = me.attack - them.burst_resistance - 25;
    const spin = me.stamina - them.stamina;
    const p = { ko: sig(ko / K.KO_SCALE), burst: sig(burst / K.BURST_SCALE), spin: sig(spin / K.SPIN_SCALE) };
    p.best = Math.max(p.ko, p.burst, p.spin);
    p.bestPath = p.best === p.ko ? 'knock-out' : p.best === p.burst ? 'burst' : 'spin finish';
    p.combined = 0.65 * p.best + 0.35 * (p.ko + p.burst + p.spin) / 3;
    return p;
  }

  function verdictOf(score) {
    if (score >= 70) return 'strong counter';
    if (score >= 55) return 'favourable';
    if (score >= 45) return 'even';
    if (score >= 30) return 'unfavourable';
    return 'bad matchup';
  }

  function evaluate(cand, opp) {
    const ct = totals(cand), ot = totals(opp);
    const off = pressure(ct, ot), thr = pressure(ot, ct);
    const adv = typeAdvantage(cand.type, opp.type);
    const score = Math.round(1000 * sig(K.MARGIN_GAIN * (off.combined - thr.combined) + K.TYPE_BONUS * adv)) / 10;
    return { candidate: cand, opponent: opp, ct, ot, off, thr, adv, score, verdict: verdictOf(score) };
  }

  // The reasons behind a score in plain words: [label, sentence].
  const f0 = x => Math.round(x).toString();
  const pct = x => `${Math.round(x * 100)}%`;
  function reasons(r) {
    const { ct: c, ot: o, candidate: cm, opponent: om, off, thr } = r;
    const win = {
      'knock-out': () => `Knock it out: ${f0(c.attack)} attack and ${f0(c.dash)} dash against ${f0(o.defense)} defense (${pct(off.ko)} pressure).`,
      'burst': () => `Burst it: ${f0(c.attack)} attack against ${f0(o.burst_resistance)} burst resistance (${pct(off.burst)} pressure).`,
      'spin finish': () => `Outspin it: ${f0(c.stamina)} stamina against ${f0(o.stamina)} (${pct(off.spin)} pressure).`,
    };
    const lose = {
      'knock-out': () => `Getting knocked out: its ${f0(o.attack)} attack against your ${f0(c.defense)} defense (${pct(thr.ko)}).`,
      'burst': () => `Getting burst: its ${f0(o.attack)} attack against your ${f0(c.burst_resistance)} burst resistance (${pct(thr.burst)}).`,
      'spin finish': () => `Being outspun: its ${f0(o.stamina)} stamina against your ${f0(c.stamina)} (${pct(thr.spin)}).`,
    };
    return [
      ['Best plan', win[off.bestPath]()],
      ['Watch for', lose[thr.bestPath]()],
      ['Type', r.adv > 0 ? `${cm.type} beats ${om.type}.` : r.adv < 0 ? `${om.type} beats ${cm.type}, so you start behind.` : `${cm.type} against ${om.type}: no advantage either way.`],
    ];
  }

  function rank(opp, pool, top) {
    const out = [];
    for (const c of pool) {
      if (!c.custom && c.id === opp.id) continue;
      out.push(evaluate(c, opp));
    }
    out.sort((a, b) => b.score - a.score || a.candidate.name.localeCompare(b.candidate.name));
    return top ? out.slice(0, top) : out;
  }

  // ------------------------------------------------------------ collection
  function loadCollection() {
    try { const raw = localStorage.getItem(LS_KEY); if (raw) return JSON.parse(raw); } catch (e) { /* private mode */ }
    return { entries: [] };
  }
  function saveCollection() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(collection)); } catch (e) { toast('Could not save (browser storage blocked).'); }
    $('#colCount').textContent = collection.entries.length;
  }
  function collectionModels() {
    return collection.entries
      .map(e => e.model ? DB.models.get(e.model) : (e.custom ? { ...e.custom, custom: true } : null))
      .filter(Boolean);
  }
  // the last targets, newest first
  function loadRecent() { try { const a = JSON.parse(localStorage.getItem(RECENT_KEY)); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function saveRecent(id) { try { localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...loadRecent().filter(x => x !== id)].slice(0, 6))); } catch (e) { /* private mode */ } }
  const inCollection = id => collectionModels().some(m => m.id === id);
  function addToCollection(m) {
    if (inCollection(m.id)) return false;
    collection.entries.push(m.custom ? { custom: { ...m } } : { model: m.id });
    saveCollection();
    return true;
  }
  function removeFromCollection(id) {
    collection.entries = collection.entries.filter(e => (e.model || (e.custom && e.custom.id)) !== id);
    saveCollection();
  }

  // ---------------------------------------------------------------- search
  const byName = pool => [...pool].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  function searchModels(text, pool) {
    const t = norm(text);
    if (!t) return [];
    const words = text.toLowerCase().split(/\s+/).map(norm).filter(Boolean);
    const scored = [];
    for (const m of pool) {
      let best = 0;
      for (const n of [m.name, m.hasbro_name || '', ...(m.aliases || []), m.product_code || '']) {
        const nn = norm(n);
        if (!nn) continue;
        if (nn === t) best = Math.max(best, 100);
        else if (nn.startsWith(t)) best = Math.max(best, 80);
        else if (nn.includes(t)) best = Math.max(best, 60);
        else if (words.length && words.every(w => nn.includes(w))) best = Math.max(best, 50);
      }
      if (best) scored.push([best, m]);
    }
    scored.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name));
    return scored.map(x => x[1]);
  }

  // Combobox: a click opens the whole list A to Z, typing narrows it. Arrows move, Enter picks, Esc closes;
  // announced to screen readers through ARIA.
  function attachSearch(input, drop, getPool, onPick) {
    let items = [], sel = -1;
    drop.setAttribute('role', 'listbox');
    for (const [k, v] of Object.entries({ role: 'combobox', 'aria-autocomplete': 'list', 'aria-controls': drop.id, 'aria-expanded': 'false' })) input.setAttribute(k, v);
    const show = on => {
      drop.classList.toggle('hidden', !on);
      input.setAttribute('aria-expanded', String(on));
      if (!on) input.removeAttribute('aria-activedescendant');
    };
    const mark = () => {
      $$('.drop-item', drop).forEach((el, i) => {
        el.classList.toggle('sel', i === sel);
        el.setAttribute('aria-selected', String(i === sel));
        if (i === sel) { input.setAttribute('aria-activedescendant', el.id); el.scrollIntoView({ block: 'nearest' }); }
      });
    };
    const render = () => {
      drop.innerHTML = items.length ? items.map((m, i) => `
        <div class="drop-item" role="option" id="${drop.id}-${i}" data-i="${i}">
          ${photo(m)}
          <div><div class="n">${nameOf(m)}</div><div class="s">${esc(subtitle(m))}</div></div>
          ${typeTag(m.type)}
        </div>`).join('') : '<div class="drop-empty">Nothing on file by that name. Try one word, such as “wizard”.</div>';
      show(true);
      drop.scrollTop = 0;
      input.removeAttribute('aria-activedescendant');
      mark();
    };
    // nothing is preselected in the full list, so a stray Enter cannot pick the first name
    const open = () => {
      const q = input.value.trim();
      items = q ? searchModels(q, getPool()) : byName(getPool());
      sel = q && items.length ? 0 : -1;
      render();
    };
    const closed = () => drop.classList.contains('hidden');
    const pick = m => { input.value = ''; items = []; show(false); onPick(m); };
    input.addEventListener('input', open);
    input.addEventListener('click', () => { if (closed()) open(); });
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' && closed()) { open(); sel = items.length ? 0 : -1; mark(); e.preventDefault(); }
      else if (e.key === 'ArrowDown' && items.length) { sel = Math.min(sel + 1, items.length - 1); mark(); e.preventDefault(); }
      else if (e.key === 'ArrowUp' && items.length) { sel = Math.max(sel - 1, 0); mark(); e.preventDefault(); }
      else if (e.key === 'Enter') { if (!closed() && items[sel]) pick(items[sel]); }
      else if (e.key === 'Escape' || e.key === 'Tab') show(false);
    });
    drop.addEventListener('mousedown', e => e.preventDefault());   // keep the focus in the box
    drop.addEventListener('touchmove', () => input.blur(), { passive: true });   // scrolling puts the phone keyboard away
    drop.addEventListener('click', e => { const it = e.target.closest('.drop-item'); if (it) pick(items[+it.dataset.i]); });
    document.addEventListener('click', e => { if (!drop.contains(e.target) && e.target !== input) show(false); });
  }

  // ------------------------------------------------------------- rendering
  function modelImage(m) {
    if (m.image) return 'img/models/' + localImage(m.image);
    for (const slot of ['blade', 'main_blade']) {
      const p = m.parts[slot] && DB.parts.get(m.parts[slot]);
      if (p && p.image) return 'img/parts/' + localImage(p.image);
    }
    return PLACEHOLDER;
  }
  function partImage(p) { return p.image ? 'img/parts/' + localImage(p.image) : PLACEHOLDER; }
  const img = src => `<img src="${src}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${PLACEHOLDER}'">`;
  const photo = m => img(modelImage(m));
  const print = (m, clip) => `<span class="print${clip ? ' clip' : ''}">${photo(m)}</span>`;
  const typeTag = t => `<span class="type ${esc(String(t).toLowerCase())}">${esc(t)}</span>`;

  // "WizardRod 5-70DB" may wrap between the blade and the part code, never inside the code
  const nameOf = m => esc(m.name).split(' ').map(w => w.includes('-') ? `<span class="nb">${w}</span>` : w).join(' ');

  function subtitle(m) {
    const bits = [];
    if (m.hasbro_name && m.hasbro_name !== m.name) bits.push(m.hasbro_name);
    if (m.product_code) bits.push(m.product_code);
    else if (m.custom) bits.push('Custom combo');
    return bits.join(', ');
  }

  const STATS = [['Attack', 'attack'], ['Defense', 'defense'], ['Stamina', 'stamina'], ['Dash', 'dash'], ['Burst resist', 'burst_resistance']];
  const EST_NOTE = '<p class="est">Some part stats were never published. Those are estimated from similar parts.</p>';

  function statBars(t) {
    return `<div class="stats">${STATS.map(([label, key]) => `
      <span>${label}</span>
      <span class="bar"><i style="width:${Math.min(100, 100 * t[key] / DB.max[key])}%"></i></span>
      <span class="val">${f0(t[key])}</span>`).join('')}
      <span>Weight</span><span class="val weight">${t.weight_g.toFixed(1)} g</span></div>${t.estimated ? EST_NOTE : ''}`;
  }

  // Target and counter back to back on one scale; the higher number of each pair is inked in.
  function versus(r) {
    const cell = (v, max, flip) => {
      const val = `<span class="val">${v}</span>`, bar = `<span class="bar"><i style="width:${Math.min(100, 100 * parseFloat(v) / max)}%"></i></span>`;
      return `<div class="cell">${flip ? bar + val : val + bar}</div>`;
    };
    const row = (label, o, c, max) => `<tr><td class="${parseFloat(o) >= parseFloat(c) ? 'up' : ''}">${cell(o, max, true)}</td><th scope="row">${label}</th><td class="${parseFloat(c) >= parseFloat(o) ? 'up' : ''}">${cell(c, max, false)}</td></tr>`;
    return `<table class="versus"><caption>Head to head</caption>
      <thead><tr><th scope="col">${nameOf(r.opponent)}</th><td></td><th scope="col">${nameOf(r.candidate)}</th></tr></thead><tbody>
      ${STATS.map(([label, k]) => row(label, f0(r.ot[k]), f0(r.ct[k]), DB.max[k])).join('')}
      ${row('Weight (g)', r.ot.weight_g.toFixed(1), r.ct.weight_g.toFixed(1), 70)}
      </tbody></table>`;
  }

  const inkOf = v => ({ 'strong counter': 'var(--good)', 'favourable': 'var(--ok)', 'even': 'var(--even)', 'unfavourable': 'var(--poor)', 'bad matchup': 'var(--bad)' }[v]);
  const cap = s => s[0].toUpperCase() + s.slice(1);
  const verdictBlock = r => `<div class="verdict" style="--c:${inkOf(r.verdict)}">
      <span class="score">${Math.round(r.score)}<small>/100</small></span><span class="stamp">${r.verdict}</span></div>`;
  const whyBlock = r => `<dl class="why">${reasons(r).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  const ownButton = m => {
    const on = inCollection(m.id);
    return `<button class="own${on ? ' on' : ''}" data-own="${esc(m.id)}" aria-pressed="${on}" aria-label="${esc(m.name)} in my arsenal">${on ? 'I own it' : 'Add to arsenal'}</button>`;
  };

  function modelCard(m) {
    return `<article class="card">
        <button class="pick-btn" data-detail="${esc(m.id)}">${print(m)}<span class="n">${nameOf(m)}</span></button>
        <div class="s">${typeTag(m.type)}<span>${esc(m.product_code || (m.custom ? 'Custom' : lineOf(m)))}</span></div>
        ${ownButton(m)}
      </article>`;
  }

  // --------------------------------------------------------- find a counter
  function renderOpponent() {
    const m = state.opponent;
    $('#finder').classList.toggle('has-target', !!m);
    $('#resultsCol').hidden = !m;
    if (!m) { $('#oppCard').innerHTML = ''; renderPicks(); return; }
    const t = totals(m);
    const beatenBy = Object.keys(BEATS).find(k => BEATS[k] === m.type);
    $('#oppCard').innerHTML = `<div class="target">
        ${print(m, true)}
        <div>
          <h2 class="name" id="targetName" tabindex="-1">${nameOf(m)}</h2>
          <div class="facts">${typeTag(m.type)}<span class="s">${esc(subtitle(m))}</span></div>
          <p class="weak">${beatenBy ? `Weak to ${beatenBy} types.` : 'Balance: no type weakness.'}</p>
        </div>
        ${statBars(t)}
        <div class="actions">
          <button class="btn" data-detail="${esc(m.id)}">Open its file</button>
          <button class="btn" id="oppClear">Change target</button>
        </div>
      </div>`;
  }

  // Nobody should need to know a name: offer the last targets, a few well-known models and the photo index.
  function renderPicks() {
    const recent = loadRecent().map(findModel).filter(Boolean);
    const quick = QUICK.map(id => DB.models.get(id)).filter(m => m && !recent.includes(m)).slice(0, Math.max(3, 6 - recent.length));
    const thumb = (m, note) => `<button class="pick-btn" data-opponent="${esc(m.id)}">${print(m)}<span class="n">${nameOf(m)}</span>${note ? `<span class="s">${note}</span>` : ''}</button>`;
    $('#oppPicks').innerHTML = `
      <h3>Or tap one of these</h3>
      <div class="picks">${recent.map(m => thumb(m, 'Recent')).join('')}${quick.map(m => thumb(m)).join('')}</div>
      <h3>Don’t know its name?</h3>
      <button class="btn" data-doc="photo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/></svg>Find it by photo</button>`;
  }

  function renderResults() {
    const box = $('#results');
    if (!state.opponent) { box.innerHTML = ''; return; }
    const mine = state.pool === 'mine';
    let pool = mine ? collectionModels() : DB.modelsList;
    if (mine && !pool.length) {
      box.innerHTML = '<div class="note"><p>You have not added any Beyblades yet.</p><button class="btn primary" data-goto="collection">Add the ones you own</button></div>';
      return;
    }
    if (state.line) pool = pool.filter(m => (m.line || '') === state.line);
    if (state.type) pool = pool.filter(m => m.type === state.type);
    const ranked = rank(state.opponent, pool, 0);
    if (!ranked.length) {
      box.innerHTML = '<div class="note"><p>Nothing on file matches these filters.</p><button class="btn" id="resetFilters">Clear filters</button></div>';
      return;
    }
    const [top, ...rest] = ranked;
    const shown = rest.slice(0, state.shown - 1);
    box.innerHTML = `
      <article class="best">
        ${print(top.candidate, true)}
        <div>
          <p class="muted">${top.score >= 55 ? 'Use this one' : 'Closest you have, but it is not an advantage'}</p>
          <h3 class="name" style="margin:4px 0 0">${nameOf(top.candidate)}</h3>
          <div class="facts">${typeTag(top.candidate.type)}<span class="s">${esc(subtitle(top.candidate))}</span></div>
          ${verdictBlock(top)}
        </div>
        <div class="rest" style="grid-column:1/-1">
          ${whyBlock(top)}
          <div class="actions"><button class="btn primary" data-detail="${esc(top.candidate.id)}" data-vs="1">Compare head to head</button>${top.candidate.custom ? '' : ownButton(top.candidate)}</div>
        </div>
      </article>
      ${shown.length ? `<h3>Also works</h3><ol class="rows" start="2">${shown.map((r, i) => `
        <li class="row"><button class="open" data-detail="${esc(r.candidate.id)}" data-vs="1" style="--c:${inkOf(r.verdict)}">
          <span class="rank">${i + 2}</span>${photo(r.candidate)}
          <span><span class="n">${nameOf(r.candidate)}</span><span class="s">${typeTag(r.candidate.type)}${inCollection(r.candidate.id) && !mine ? '<span>You own it</span>' : ''}</span></span>
          <span class="res"><b>${Math.round(r.score)}</b><span>${cap(r.verdict)}</span></span></button></li>`).join('')}</ol>` : ''}
      ${rest.length > shown.length ? `<button class="btn wide" id="moreBtn">Show more (${rest.length - shown.length} left)</button>` : ''}`;
    const also = $('#results > h3');
    if (also && shown[0].score < 55) also.textContent = 'The others';
  }

  // ---------------------------------------------------- arsenal, dossiers
  function renderCollection() {
    const ms = collectionModels();
    $('#colCards').innerHTML = ms.length ? ms.map(modelCard).join('')
      : '<div class="note"><p>Your arsenal is empty. Search above, take a photo of one, or tick them off in the dossiers.</p><button class="btn" data-goto="browse">Open the dossiers</button></div>';
    $('#colCount').textContent = ms.length;
  }

  function renderBrowse() {
    const q = $('#browseSearch').value, line = $('#browseLine').value;
    let ms = q.trim() ? searchModels(q, DB.modelsList) : byName(DB.modelsList);
    if (line) ms = ms.filter(m => (m.line || '') === line);
    if (state.browseType) ms = ms.filter(m => m.type === state.browseType);
    $('#browseCount').textContent = `${ms.length} ${ms.length === 1 ? 'file' : 'files'}`;
    $('#browseCards').innerHTML = ms.map(modelCard).join('') || '<div class="note"><p>Nothing on file matches. Try one word of the name, or another type.</p></div>';
  }

  // ------------------------------------------------------------- one file
  function fileHtml(m, vs) {
    const t = totals(m);
    const parts = SLOT_ORDER.filter(s => m.parts[s]).map(s => DB.parts.get(m.parts[s])).filter(Boolean);
    const r = vs && state.opponent && state.opponent.id !== m.id ? evaluate(m, state.opponent) : null;
    const partRow = p => {
      const s = partStats(p), bit = p.classification === 'Bit', lock = p.classification === 'Lock Chip';
      const hide = s.est && !lock ? '<span class="redacted"></span>' : '';
      const v = x => lock ? '' : f0(x);
      return `<tr><th scope="row"><span>${img(partImage(p))}<span>${esc(p.name)}<br><span class="s">${esc(p.classification)}${hide ? ` <span class="est">${hide}estimated</span>` : ''}</span></span></span></th>
        <td>${v(s.a)}</td><td>${v(s.d)}</td><td>${v(s.s)}</td><td>${bit ? f0(s.da) : ''}</td><td>${bit ? f0(s.b) : ''}</td><td>${s.w.toFixed(1)}</td></tr>`;
    };
    const record = [m.hasbro_name && m.hasbro_name !== m.name ? `Sold by Hasbro as ${m.hasbro_name}` : '', m.system, m.spin, m.release_jp ? `Released in Japan ${m.release_jp}` : ''].filter(Boolean).join('. ');
    return `
      <p class="marking">Top secret</p>
      <h2 id="modalTitle" tabindex="-1">${nameOf(m)}</h2>
      <div class="facts">${typeTag(m.type)}<span class="s">${esc(m.product_code || lineOf(m))}</span></div>
      <div class="detail">
        ${print(m, true)}
        <div>${r ? `<p class="muted">Against ${esc(r.opponent.name)}</p>${verdictBlock(r)}${whyBlock(r)}` : statBars(t)}
          <div class="actions">
            ${state.opponent && state.opponent.id === m.id ? '' : `<button class="btn${r ? '' : ' primary'}" data-opponent="${esc(m.id)}">${r ? 'What beats this one?' : 'Find what beats it'}</button>`}
            ${ownButton(m)}
          </div>
        </div>
      </div>
      ${r ? versus(r) + (r.ct.estimated || r.ot.estimated ? EST_NOTE : '') : ''}
      <h3>Parts</h3>
      <table class="parts"><thead><tr><th scope="col">Part</th><th scope="col">Atk</th><th scope="col">Def</th><th scope="col">Sta</th><th scope="col">Dash</th><th scope="col">Burst</th><th scope="col">g</th></tr></thead>
        <tbody>${parts.map(partRow).join('')}</tbody>
        <tfoot><tr><th scope="row">Total</th><td>${f0(t.attack)}</td><td>${f0(t.defense)}</td><td>${f0(t.stamina)}</td><td>${f0(t.dash)}</td><td>${f0(t.burst_resistance)}</td><td>${t.weight_g.toFixed(1)}</td></tr></tfoot></table>
      ${record || (m.aliases && m.aliases.length) ? `<h3>On record</h3>
      <p class="record">${esc(record)}${record ? '.' : ''}</p>
      ${m.aliases && m.aliases.length ? `<p class="record">Also known as ${esc(m.aliases.join(', '))}.</p>` : ''}` : ''}`;
  }

  function aboutHtml() {
    return `
      <p class="marking public">Unclassified</p>
      <div class="about">
        <h2 id="modalTitle" tabindex="-1">Spintelligence</h2>
        <p class="muted">Version ${VERSION}. Unofficial fan-made Beyblade X counter picker.</p>
        <h3>What the score means</h3>
        <p>It compares the published stats of both Beyblades in the three ways a battle ends (knock-out, burst, spin finish) and adds the official type triangle: Attack beats Stamina, Stamina beats Defense, Defense beats Attack. 70 and up is a strong counter, around 50 is even. It is not a win percentage, and launch skill, stadium and wear are not counted.</p>
        <h3>Not affiliated</h3>
        <p>Spintelligence is an independent fan project. It is not affiliated with, endorsed by or sponsored by Takara Tomy, Hasbro or the Beyblade franchise. Beyblade and Beyblade X are trademarks of their respective owners. Product names and photos appear only to identify the parts.</p>
        <h3>Data and licences</h3>
        <p>Part and product stats as published by Takara Tomy / Hasbro and transcribed by the <a href="https://beyblade.fandom.com" target="_blank" rel="noopener">Beyblade Wiki</a> (CC BY-SA 3.0): ${DB ? DB.modelsList.length : 0} models, ${DB ? DB.partsList.length : 0} parts.</p>
        <h3>Privacy</h3>
        <p>No account, no tracking, no server. Your arsenal and your photos stay on this device. <a href="privacy.html">Read the privacy policy.</a></p>
        <h3>Source</h3>
        <p><a href="https://github.com/chromechris/beyblade-counter" target="_blank" rel="noopener">github.com/chromechris/beyblade-counter</a></p>
      </div>`;
  }

  // ------------------------------------------------------- find it by photo
  // matcher/matcher.js names the blade in a photo, in a worker on this device. Nothing is uploaded or kept.
  let worker = null, jobs = new Map(), shot = null;   // shot: {canvas, busy, error, result, blade}
  function matcher(msg = {}) {
    if (!worker) {
      worker = new Worker('matcher/matcher.js');
      const fail = text => { for (const j of jobs.values()) j.reject(new Error(text)); jobs.clear(); worker = null; };
      worker.onmessage = ({ data: d }) => { const j = jobs.get(d.id); jobs.delete(d.id); if (j) d.error ? j.reject(new Error(d.error)) : j.resolve(d.result); };
      worker.onerror = e => fail(e.message || 'the matcher did not start');
    }
    return new Promise((resolve, reject) => { const id = Math.random(); jobs.set(id, { resolve, reject }); worker.postMessage({ id, ...msg }); });
  }
  const bladeId = m => m.parts.blade || m.parts.main_blade;
  const modelsWith = blade => byName(DB.modelsList.filter(m => bladeId(m) === blade));

  async function readPhoto(file) {
    const url = URL.createObjectURL(file), im = new Image();
    try {
      im.src = url;
      await im.decode();
      const k = Math.min(1, 1280 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.imageSmoothingQuality = 'high';
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(im, 0, 0, c.width, c.height);
      return c;
    } finally { URL.revokeObjectURL(url); }
  }

  async function identify(canvas, at) {
    const mine = shot = { canvas, at, busy: true };
    renderPhoto();
    try {
      const img = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      const result = await matcher({ img: { data: img.data, width: img.width, height: img.height }, at });
      if (shot !== mine) return;
      mine.result = result;
      if (result.found >= FOUND) mine.blade = result.top[0].blade;
    } catch (e) { console.error(e); mine.error = 'The matcher could not start on this device. You can still look through the dossiers.'; }
    mine.busy = false;
    if (shot === mine) renderPhoto(true);
  }

  async function takePhoto(file) {
    try { await identify(await readPhoto(file)); }
    catch (e) { shot = { error: 'That file could not be opened as a photo. Try another one.' }; renderPhoto(true); }
  }

  const FOUND = 0.4, SURE = 0.4;   // set with tools/photo/calibrate.py; below FOUND: no Beyblade in the photo; from SURE on: say its name without "maybe"
  const canTake = matchMedia('(pointer: coarse)').matches;
  const shutter = (first, again) => `<div class="actions">
      ${canTake ? `<label class="btn${first ? ' primary' : ''}" tabindex="0" role="button">${again ? 'Take another photo' : 'Take a photo'}<input type="file" accept="image/*" capture="environment" data-photo hidden></label>` : ''}
      <label class="btn${first && !canTake ? ' primary' : ''}" tabindex="0" role="button">${again && !canTake ? 'Choose another photo' : 'Choose a photo'}<input type="file" accept="image/*" data-photo hidden></label></div>`;

  function photoHtml() {
    const s = shot, head = `<p class="marking">Top secret</p><h2 id="modalTitle" tabindex="-1">Find it by photo</h2>`;
    const dossiers = '<p class="other"><button class="link" data-goto="browse">Look through the dossiers instead</button></p>';
    if (!s) return `${head}
      <p class="lead">Take a photo from straight above, with one Beyblade filling most of the picture. Good light helps; strong glare does not.</p>
      ${shutter(true)}
      <p class="lead">The photo is checked on this device. It is not uploaded or kept.</p>${dossiers}`;
    const evidence = s.canvas ? '<div class="shot"><span class="print clip" id="shotPrint"></span></div>' : '';
    if (s.busy) return `${head}<div class="evidence">${evidence}<div role="status"><p class="n">Checking the files…</p></div></div>`;
    if (s.error) return `${head}<div class="note" role="status"><p>${esc(s.error)}</p></div>${shutter(true, true)}${dossiers}`;
    if (!s.blade) return `${head}<div class="evidence">${evidence}<div role="status">
        <p class="n">No Beyblade found in this photo</p>
        <p class="lead">Try again from straight above and closer. Or tap the Beyblade in the photo and it will look there.</p></div></div>${shutter(true, true)}${dossiers}`;
    const best = s.result.top[0], name = b => esc(DB.parts.get(b).name), picked = s.blade !== best.blade;
    const ms = modelsWith(s.blade), forArsenal = here.tab === 'collection';
    const others = s.result.top.filter(t => t.blade !== s.blade).slice(0, 6);
    const title = picked ? name(s.blade) : best.p >= SURE ? `It’s ${/^[AEIOU]/.test(name(s.blade)) ? 'an' : 'a'} ${name(s.blade)}` : `Not sure. Maybe ${name(s.blade)}?`;
    return `${head}
      <div class="evidence">${evidence}<div role="status">
        <p class="n">${title}</p>
        <p class="lead">${ms.length === 1 ? (forArsenal ? 'There is one version on file.' : 'There is one version on file. Tap it to see what beats it.')
          : `The ratchet and bit are hidden from above, so ${forArsenal ? 'add the version you own.' : 'pick the version you are facing.'}`}</p>
        <p class="s">Circle in the wrong place? Tap the Beyblade in the photo.</p></div></div>
      ${forArsenal ? `<div class="cards">${ms.map(modelCard).join('')}</div>`
        : `<div class="picks">${ms.map(m => `<button class="pick-btn" data-opponent="${esc(m.id)}">${print(m)}<span class="n">${nameOf(m)}</span><span class="s">${esc(subtitle(m))}</span></button>`).join('')}</div>`}
      <h3>Not this one? It could be</h3>
      <div class="picks others">${others.map(t => { const m = modelsWith(t.blade)[0]; return `<button class="pick-btn" data-blade="${esc(t.blade)}"><span class="print">${img(bladeImage(t.blade, m))}</span><span class="n">${name(t.blade)}</span></button>`; }).join('')}</div>
      ${shutter(false, true)}${dossiers}`;
  }
  const bladeImage = (b, m) => { const p = DB.parts.get(b); return p.image ? partImage(p) : modelImage(m); };

  function renderPhoto(focus) {
    if (here.doc !== 'photo') return;
    $('#modalBody').innerHTML = photoHtml();
    const holder = $('#shotPrint');
    if (holder) {
      const c = shot.canvas, v = document.createElement('canvas'), g = v.getContext('2d'), side = Math.max(c.width, c.height);
      v.width = c.width; v.height = c.height; g.drawImage(c, 0, 0);
      if (shot.blade) {                     // ring what was looked at, like a grease pencil on a print
        const { x, y, r } = shot.result.circle, px = (x + 1) / 2 * side - (side - c.width) / 2, py = (y + 1) / 2 * side - (side - c.height) / 2;
        for (const [color, width] of [['#fff', .02], ['#b3261e', .011]]) { g.strokeStyle = color; g.lineWidth = side * width; g.beginPath(); g.arc(px, py, r * side / 2 * 1.06, 0, 7); g.stroke(); }
      }
      v.setAttribute('role', 'img'); v.setAttribute('aria-label', 'Your photo');
      if (!shot.busy) v.addEventListener('click', e => {
        const b = v.getBoundingClientRect(), px = (e.clientX - b.left) / b.width * c.width, py = (e.clientY - b.top) / b.height * c.height;
        identify(c, { x: (px + (side - c.width) / 2) / side * 2 - 1, y: (py + (side - c.height) / 2) / side * 2 - 1 });
      });
      holder.append(v);
    }
    if (focus) { $('#modal').scrollTop = 0; $('#modalTitle').focus({ preventScroll: true }); }
  }

  function findModel(id) { return DB.models.get(id) || collectionModels().find(m => m.id === id) || null; }

  let toastTimer = null, undoFn = null;
  function toast(msg, undo) {
    const t = $('#toast'), b = $('button', t), dlg = $('#modal');
    (dlg.open ? dlg : document.body).append(t);   // an open file covers the page, so the message goes on top of it
    $('span', t).textContent = msg;
    undoFn = undo || null;
    b.classList.toggle('hidden', !undo);
    t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.add('hidden'), undo ? 7000 : 3000);
  }

  // ------------------------------------------------------------ navigation
  // Where you are is {tab, opp, doc, vs}. Every step is a history entry, so the browser's and the
  // phone's back button close a file or return to the previous target instead of leaving the app.
  let here = { tab: 'finder', opp: null, doc: null, vs: false };
  const scrollOf = {};

  function go(change) {
    const next = { ...here, ...change };
    if (JSON.stringify(next) === JSON.stringify(here)) return;
    history.pushState(next, '');
    show(next);
  }

  function show(next) {
    const prev = here;
    here = next;
    const newTarget = next.opp !== prev.opp;
    if (newTarget) {
      state.opponent = next.opp ? findModel(next.opp) : null;
      state.shown = 8;
      if (state.opponent) saveRecent(state.opponent.id);
      renderOpponent(); renderResults();
      const f = $('#finder');
      f.classList.remove('filed'); void f.offsetWidth; f.classList.toggle('filed', !!state.opponent);
    }
    if (next.tab !== prev.tab) {
      scrollOf[prev.tab] = window.scrollY;
      $$('.tab').forEach(b => { const on = b.dataset.tab === next.tab; b.classList.toggle('active', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
      $$('.tab-panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + next.tab));
      if (next.tab === 'collection') renderCollection();
      if (next.tab === 'browse') renderBrowse();
      if (next.tab === 'finder') { if (!state.opponent) renderPicks(); renderResults(); }
      window.scrollTo(0, newTarget ? 0 : scrollOf[next.tab] || 0);
    } else if (newTarget) window.scrollTo(0, 0);
    const dlg = $('#modal');
    if (next.doc !== prev.doc || next.vs !== prev.vs) {
      const page = { about: aboutHtml, photo: photoHtml }[next.doc], m = next.doc && !page ? findModel(next.doc) : null;
      if (m || page) {
        if (next.doc === 'photo') { matcher().catch(() => {}); renderPhoto(); }   // have it ready by the time the photo is taken
        else $('#modalBody').innerHTML = m ? fileHtml(m, next.vs) : page();
        if (!dlg.open) dlg.showModal ? dlg.showModal() : dlg.setAttribute('open', '');
        dlg.scrollTop = 0;
        $('#modalTitle').focus({ preventScroll: true });
      } else if (dlg.open) {
        document.body.append($('#toast'));
        dlg.close ? dlg.close() : dlg.removeAttribute('open');
      }
    }
    if (newTarget && !next.doc && state.opponent) $('#targetName').focus({ preventScroll: true });
  }

  const setOpponent = m => go({ tab: 'finder', opp: m.id, doc: null, vs: false });
  const closeFile = () => { if (here.doc) history.back(); };

  // Adding and removing are one tap and can be undone, so nothing asks "are you sure?"
  function refreshOwned() {
    $('#colCount').textContent = collection.entries.length;
    $$('[data-own]').forEach(b => { const m = findModel(b.dataset.own); if (m) b.outerHTML = ownButton(m); });
  }
  function changeCollection(fn, msg) {
    const before = [...collection.entries];
    fn(); saveCollection();
    const focusId = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.own : null;
    const refresh = () => {
      if (here.tab === 'collection') renderCollection();
      refreshOwned();
      if (here.tab === 'finder' && state.opponent && state.pool === 'mine') renderResults();
      const b = focusId && $$('[data-own]').find(x => x.dataset.own === focusId && x.offsetParent);
      if (b) b.focus({ preventScroll: true });
    };
    refresh();
    toast(msg, () => { collection.entries = before; saveCollection(); refresh(); });
  }

  // ------------------------------------------------------- custom builder
  function fillBuilder() {
    const opt = (p, label) => `<option value="${esc(p.id)}">${esc(label || p.name)}</option>`;
    const blades = DB.partsList.filter(p => p.classification === 'Blade').sort((a, b) => a.name.localeCompare(b.name));
    const mains = DB.partsList.filter(p => p.classification === 'Main Blade').sort((a, b) => a.name.localeCompare(b.name));
    $('#cbBlade').innerHTML = `<optgroup label="Blades (BX / UX)">${blades.map(p => opt(p, `${p.name}${p.type ? ' (' + p.type + ')' : ''}`)).join('')}</optgroup>` +
      `<optgroup label="Custom Line main blades (CX)">${mains.map(p => opt(p, `${p.name}${p.type ? ' (' + p.type + ')' : ''}`)).join('')}</optgroup>`;
    const sortedOf = cls => DB.partsList.filter(p => p.classification === cls).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    $('#cbLock').innerHTML = '<option value="">(none)</option>' + sortedOf('Lock Chip').map(p => opt(p)).join('');
    $('#cbAssist').innerHTML = sortedOf('Assist Blade').map(p => opt(p, `${p.name}${p.type ? ' (' + p.type + ')' : ''}`)).join('');
    $('#cbAssist2').innerHTML = '<option value="">(none)</option>' + sortedOf('Assist Blade').map(p => opt(p)).join('');
    $('#cbRatchet').innerHTML = sortedOf('Ratchet').map(p => opt(p)).join('');
    $('#cbBit').innerHTML = sortedOf('Bit').map(p => opt(p, `${p.name} (${akas(p)[0] || '?'}${p.type ? ', ' + p.type : ''})`)).join('');
    $$('#builder select').forEach(s => s.addEventListener('change', previewCustom));
    previewCustom();
  }

  function makeCustom() {
    const head = DB.parts.get($('#cbBlade').value);
    const ratchet = DB.parts.get($('#cbRatchet').value);
    const bit = DB.parts.get($('#cbBit').value);
    if (!head || !ratchet || !bit) return null;
    const parts = {};
    let base;
    if (head.classification === 'Blade') {
      parts.blade = head.id; base = head.name;
    } else {
      const assist = DB.parts.get($('#cbAssist').value);
      const assist2 = DB.parts.get($('#cbAssist2').value);
      const lock = DB.parts.get($('#cbLock').value);
      if (!assist) return null;
      parts.main_blade = head.id; parts.assist_blade = assist.id;
      if (assist2 && assist2.id !== assist.id) parts.assist_blade_2 = assist2.id;
      if (lock) parts.lock_chip = lock.id;
      base = `${lock ? lock.name : ''}${head.name} ${assist.name[0]}${assist2 && assist2.id !== assist.id ? assist2.name[0] : ''}`;
    }
    parts.ratchet = ratchet.id; parts.bit = bit.id;
    let type = bit.type || head.type || 'Balance';
    if (bit.type === 'Balance' && head.type) type = head.type;
    const name = `${base}${base.endsWith(' ') ? '' : ' '}${ratchet.name}${akas(bit)[0] || bit.name}`.replace(/\s+/g, ' ').trim();
    return { id: name, name, type, spin: head.spin, system: head.system, line: 'Custom', product_code: null,
             hasbro_name: null, release_jp: null, parts, aliases: [], source: 'custom combo', image: null, custom: true };
  }

  function previewCustom() {
    const head = DB.parts.get($('#cbBlade').value);
    const cx = head && head.classification === 'Main Blade';
    $('#cbLockWrap').classList.toggle('hidden', !cx);
    $('#cbAssistWrap').classList.toggle('hidden', !cx);
    $('#cbAssist2Wrap').classList.toggle('hidden', !cx);
    const m = makeCustom();
    if (!m) { $('#cbPreview').innerHTML = ''; return; }
    const t = totals(m);
    $('#cbPreview').innerHTML = `<div class="n">${nameOf(m)}</div><div class="facts">${typeTag(m.type)}</div>${statBars(t)}`;
  }

  // --------------------------------------------------------- import/export
  function exportCollection() {
    const blob = new Blob([JSON.stringify(collection, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'spintelligence_arsenal.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function importCollection(file) {
    const rd = new FileReader();
    rd.onload = () => {
      try {
        const data = JSON.parse(rd.result);
        if (!data || !Array.isArray(data.entries)) throw new Error('bad format');
        let added = 0;
        for (const e of data.entries) {
          if (e.model && DB.models.has(e.model) && !inCollection(e.model)) { collection.entries.push({ model: e.model }); added++; }
          else if (e.custom && e.custom.id && !inCollection(e.custom.id)) { collection.entries.push({ custom: e.custom }); added++; }
        }
        saveCollection(); renderCollection();
        toast(`Added ${added} Beyblade${added === 1 ? '' : 's'} from the file.`);
      } catch (err) { toast('That file is not an arsenal export.'); }
    };
    rd.readAsText(file);
  }

  // ------------------------------------------------------------------ init
  async function loadData() {
    for (const url of DATA_URLS) {
      try {
        const res = await fetch(url);
        if (res.ok) return await res.json();
      } catch (e) { /* try the next location */ }
    }
    throw new Error('database not found');
  }

  // Installable web app: register the service worker (HTTPS, or localhost for testing).
  // Inside the Capacitor app the files are already local, so it is skipped there.
  function setupOffline() {
    const secure = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
    if (!('serviceWorker' in navigator) || !secure || window.Capacitor) return;
    navigator.serviceWorker.addEventListener('message', e => {
      const m = e.data || {};
      if (m.type === 'precache-done' && m.added) toast('Ready to use offline.');
    });
    navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(reg => {
      if (!reg.active || !DB) return;
      const urls = new Set();
      for (const m of DB.modelsList) if (m.image) urls.add(new URL(modelImage(m), location.href).href);
      for (const p of DB.partsList) if (p.image) urls.add(new URL(partImage(p), location.href).href);
      reg.active.postMessage({ type: 'precache-images', urls: [...urls] });
    }).catch(() => {});
  }

  async function init() {
    DB = buildDb(await loadData());
    setupOffline();
    $('#tagline').textContent = `${DB.modelsList.length} files`;
    $('#colCount').textContent = collection.entries.length;

    attachSearch($('#oppSearch'), $('#oppDrop'), () => DB.modelsList, setOpponent);
    attachSearch($('#colSearch'), $('#colDrop'), () => DB.modelsList, m => {
      if (inCollection(m.id)) toast(`${m.name} is already in your arsenal`);
      else changeCollection(() => addToCollection(m), `Added ${m.name}`);
    });

    const segment = (sel, attr, fn) => $(sel).addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      $$(`${sel} button`).forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      fn(b.dataset[attr]);
    });
    segment('#poolSeg', 'pool', v => { state.pool = v; state.shown = 8; renderResults(); });
    segment('#browseType', 'type', v => { state.browseType = v; renderBrowse(); });
    $('#lineFilter').addEventListener('change', e => { state.line = e.target.value; renderResults(); });
    $('#typeFilter').addEventListener('change', e => { state.type = e.target.value; renderResults(); });
    ['browseSearch', 'browseLine'].forEach(id => $('#' + id).addEventListener('input', renderBrowse));

    // one delegated click handler for every button that carries data
    document.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = b.dataset;
      if (d.tab || d.goto) go({ tab: d.tab || d.goto, doc: null, vs: false });
      else if (d.doc) { shot = null; go({ doc: d.doc, vs: false }); }
      else if (d.blade) { shot.blade = d.blade; renderPhoto(true); }
      else if (d.own) {
        const m = findModel(d.own);
        if (!m) return;
        if (inCollection(m.id)) changeCollection(() => removeFromCollection(m.id), `Removed ${m.name}`);
        else changeCollection(() => addToCollection(m), `Added ${m.name}`);
      }
      else if (d.opponent) { const m = findModel(d.opponent); if (m) setOpponent(m); }
      else if (d.detail) go({ doc: d.detail, vs: !!d.vs });
      else if (b.id === 'oppClear') { go({ opp: null }); $('#oppSearch').focus(); }
      else if (b.id === 'moreBtn') {
        const from = state.shown;
        state.shown += 15; renderResults();
        const next = $$('#results .open')[from - 1];
        if (next) next.focus({ preventScroll: true });
      }
      else if (b.id === 'resetFilters') { state.line = state.type = ''; $('#lineFilter').value = $('#typeFilter').value = ''; renderResults(); }
    });
    $('#aboutBtn').addEventListener('click', () => go({ doc: 'about', vs: false }));
    $('#modalClose').addEventListener('click', closeFile);
    $('#modal').addEventListener('cancel', e => { e.preventDefault(); closeFile(); });
    $('#modal').addEventListener('click', e => {   // a click on the backdrop lands on the dialog, outside its box
      if (e.target.id !== 'modal') return;
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeFile();
    });
    // photo buttons are labels around a file input; both are redrawn with the dialog, so listen on the document
    document.addEventListener('change', e => { if ('photo' in e.target.dataset && e.target.files[0]) takePhoto(e.target.files[0]); });
    document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('label[role=button]')) { e.preventDefault(); $('input', e.target).click(); } });
    $('#toast button').addEventListener('click', () => { const f = undoFn; $('#toast').classList.add('hidden'); if (f) f(); });
    window.addEventListener('popstate', e => show(e.state || { tab: 'finder', opp: null, doc: null, vs: false }));

    fillBuilder();
    $('#cbAdd').addEventListener('click', () => {
      const m = makeCustom();
      if (!m) { toast('Pick a blade, ratchet and bit, plus an assist blade for Custom Line.'); return; }
      if (inCollection(m.id)) toast(`${m.name} is already in your arsenal`);
      else changeCollection(() => addToCollection(m), `Added ${m.name}`);
    });
    $('#exportBtn').addEventListener('click', exportCollection);
    $('#importFile').addEventListener('change', e => { if (e.target.files[0]) importCollection(e.target.files[0]); e.target.value = ''; });
    $('#clearBtn').addEventListener('click', () => {
      if (collection.entries.length) changeCollection(() => { collection.entries = []; }, 'Arsenal wiped');
      else toast('Your arsenal is already empty.');
    });

    history.replaceState(here, '');
    renderOpponent(); renderCollection();
  }

  init().catch(err => {
    $('#tagline').textContent = 'Could not open the files. Run python serve.py instead of opening this page directly.';
    console.error(err);
  });
})();
