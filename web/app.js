/* Spintelligence (Beyblade X Counter Picker) - browser UI.
 * Same data and the same matchup model as beycounter/engine.py (kept in sync by hand). */
(() => {
  'use strict';

  const DATA_URLS = ['data/beyblade_x.json', '../beycounter/data/beyblade_x.json'];
  const LS_KEY = 'beycounter.collection';
  const RECENT_KEY = 'spintelligence.recent';
  const PLAN_KEY = 'spintelligence.plan';
  const QUICK = ['DranSword 3-60F', 'DranBuster 1-60A', 'WizardRod 5-70DB', 'PhoenixWing 9-60GF', 'KnightShield 3-80N', 'HellsScythe 4-60T',
    'CobaltDragoon 2-60C', 'SharkEdge 3-60LF', 'UnicornSting 5-60GP', 'HellsChain 5-60HT', 'WizardArrow 4-80B', 'CobaltDrake 4-60F'];
  const VERSION = '1.2.0';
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
  const state = { opponent: null, pool: null, line: '', type: '', shown: 8, browseType: '' };   // pool: null until the person chooses
  let plan = loadPlan();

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

  const totalsOf = new WeakMap();   // the battle plan compares every pair, so add each model up once
  function totals(m, db = DB) {
    if (!totalsOf.has(m)) totalsOf.set(m, addUp(m, db));
    return totalsOf.get(m);
  }
  function addUp(m, db) {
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
  function reasons(r) {
    const { ct: c, ot: o, candidate: cm, opponent: om, off, thr } = r;
    const win = {
      'knock-out': () => `Knock it out: your ${f0(c.attack)} attack and ${f0(c.dash)} dash against its ${f0(o.defense)} defense.`,
      'burst': () => `Burst it: your ${f0(c.attack)} attack against its ${f0(o.burst_resistance)} burst resistance.`,
      'spin finish': () => `Outspin it: your ${f0(c.stamina)} stamina against its ${f0(o.stamina)}.`,
    };
    const lose = {
      'knock-out': () => `Getting knocked out: its ${f0(o.attack)} attack against your ${f0(c.defense)} defense.`,
      'burst': () => `Getting burst: its ${f0(o.attack)} attack against your ${f0(c.burst_resistance)} burst resistance.`,
      'spin finish': () => `Being outspun: its ${f0(o.stamina)} stamina against your ${f0(c.stamina)}.`,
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

  // ----------------------------------------------------------- battle plan
  // Which three of your Beyblades to bring: the set whose best answer to each rival is highest on average.
  // Without rivals it plans for every model on file. rule = the 3-on-3 deck rule: no part appears twice.
  function loadPlan() {
    try { const p = JSON.parse(localStorage.getItem(PLAN_KEY)); if (p && Array.isArray(p.rivals)) return { rivals: p.rivals, rule: p.rule !== false }; } catch (e) { /* private mode */ }
    return { rivals: [], rule: true };
  }
  function savePlan() { try { localStorage.setItem(PLAN_KEY, JSON.stringify(plan)); } catch (e) { /* private mode */ } }
  const rivals = () => plan.rivals.map(findModel).filter(Boolean);
  const shareParts = (a, b) => { const p = Object.values(a.parts); return Object.values(b.parts).some(x => p.includes(x)); };

  function pickTeam(mine, field, rule) {
    let cands = mine.map(m => {
      const scores = field.map(o => evaluate(m, o).score);
      return { m, scores, mean: scores.reduce((a, b) => a + b, 0) / scores.length };
    }).sort((a, b) => b.mean - a.mean);
    if (cands.length > 40) {         // every trio of 40 is quick; beyond that keep the all-rounders and each rival's best answer
      const keep = new Set(cands.slice(0, 30));
      if (field.length <= 40) field.forEach((_, i) => keep.add(cands.reduce((a, b) => b.scores[i] > a.scores[i] ? b : a)));
      cands = [...keep];
    }
    const clash = cands.map(a => cands.map(b => a !== b && rule && shareParts(a.m, b.m)));
    let best = null;
    const consider = ids => {
      let sum = 0;
      for (let r = 0; r < field.length; r++) { let top = 0; for (const i of ids) if (cands[i].scores[r] > top) top = cands[i].scores[r]; sum += top; }
      const value = sum / field.length + ids.reduce((a, i) => a + cands[i].mean, 0) / ids.length * 0.02;   // on a tie, the better all-rounder
      if (!best || ids.length > best.ids.length || (ids.length === best.ids.length && value > best.value)) best = { ids, value };
    };
    for (let a = 0; a < cands.length; a++) {
      consider([a]);
      for (let b = a + 1; b < cands.length; b++) {
        if (clash[a][b]) continue;
        consider([a, b]);
        for (let c = b + 1; c < cands.length; c++) if (!clash[a][c] && !clash[b][c]) consider([a, b, c]);
      }
    }
    const team = best.ids.map(i => cands[i]);
    const answers = field.map((o, i) => { const t = team.reduce((a, b) => b.scores[i] > a.scores[i] ? b : a); return evaluate(t.m, o); });
    return { team: team.map(t => t.m), answers };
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
  // announced to screen readers through ARIA. With `has`, picking ticks an entry on or off and the list stays open.
  function attachSearch(input, drop, getPool, onPick, has) {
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
        <div class="drop-item" role="option" id="${drop.id}-${i}" data-i="${i}"${has ? ` aria-checked="${has(m)}"` : ''}>
          ${photo(m)}
          <div><div class="n">${nameOf(m)}</div><div class="s">${esc(subtitle(m))}</div></div>
          ${typeTag(m.type)}${has ? '<i class="tick"></i>' : ''}
        </div>`).join('') + (has ? '<div class="drop-foot"><button class="btn primary" type="button">Done</button></div>' : '') : '<div class="drop-empty">Nothing on file by that name. Try one word, such as “wizard”.</div>';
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
    const pick = m => {
      if (!has) { input.value = ''; items = []; show(false); onPick(m); return; }
      onPick(m);
      $$('.drop-item', drop).forEach((el, i) => el.setAttribute('aria-checked', String(has(items[i]))));
      // the next name replaces this one; select() also focuses, which would bring back a keyboard scrolled away
      if (document.activeElement === input) input.select();
    };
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
    drop.addEventListener('click', e => {
      const it = e.target.closest('.drop-item');
      if (it) pick(items[+it.dataset.i]);
      else if (e.target.closest('.drop-foot button')) { input.value = ''; show(false); input.blur(); }
    });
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

  const removeButton = m => `<button class="own rm" data-own="${esc(m.id)}" aria-label="Remove ${esc(m.name)}">Remove</button>`;

  function modelCard(m, i, all, button = ownButton) {
    return `<article class="card">
        <button class="pick-btn" data-detail="${esc(m.id)}">${print(m)}<span class="n">${nameOf(m)}</span></button>
        <div class="s">${typeTag(m.type)}<span>${esc(m.product_code || (m.custom ? 'Custom' : lineOf(m)))}</span></div>
        ${button(m)}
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
        <button class="peek" data-detail="${esc(m.id)}" tabindex="-1" aria-hidden="true">${print(m, true)}</button>
        <div>
          <h2 class="name" id="targetName" tabindex="-1"><button class="peek" data-detail="${esc(m.id)}">${nameOf(m)}</button></h2>
          <div class="facts">${typeTag(m.type)}<span class="s">${esc(subtitle(m))}</span></div>
          <p class="weak">${beatenBy ? `Weak to ${beatenBy}.` : 'No type weakness.'}</p>
        </div>
        ${statBars(t)}
        <button class="btn" id="oppClear" aria-label="Change target">Change</button>
      </div>`;
  }

  // Nobody should need to know a name: offer the last targets and a few well-known models.
  function renderPicks() {
    const recent = loadRecent().map(findModel).filter(Boolean);
    const quick = QUICK.map(id => DB.models.get(id)).filter(m => m && !recent.includes(m)).slice(0, Math.max(3, 6 - recent.length));
    const thumb = (m, note) => `<button class="pick-btn" data-opponent="${esc(m.id)}">${print(m)}<span class="n">${nameOf(m)}</span>${note ? `<span class="s">${note}</span>` : ''}</button>`;
    $('#oppPicks').innerHTML = `
      <h3>Or tap one of these</h3>
      <div class="picks">${recent.map(m => thumb(m, 'Recent')).join('')}${quick.map(m => thumb(m)).join('')}</div>`;
  }

  function renderResults() {
    const box = $('#results');
    if (!state.opponent) { box.innerHTML = ''; return; }
    // people who told us what they own get an answer they can throw; everyone else gets the whole file
    const mine = (state.pool || (collection.entries.length ? 'mine' : 'all')) === 'mine';
    $$('#poolSeg button').forEach(b => { const on = (b.dataset.pool === 'mine') === mine; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
    const active = [state.type, state.line].filter(Boolean).length;
    $('#filterBtn').textContent = active ? `Filter (${active})` : 'Filter';
    $('#resultsTitle').textContent = mine ? 'Best from your arsenal' : 'Best counters';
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
    const better = mine && !active ? rank(state.opponent, DB.modelsList, 1)[0] : null;
    const tip = better && better.score >= top.score + 5 && !inCollection(better.candidate.id)
      ? `<p class="tip">Not in your arsenal: <button class="link" data-detail="${esc(better.candidate.id)}" data-vs="1">${nameOf(better.candidate)}</button> scores ${Math.round(better.score)} against it.</p>`
      : !mine && !collection.entries.length
        ? '<div class="note"><p>Tell the app what you own and it answers with a Beyblade you can throw right now.</p><button class="btn" data-goto="collection">Add my Beyblades</button></div>' : '';
    box.innerHTML = `
      <article class="best">
        ${print(top.candidate, true)}
        <div>
          <p class="muted">${top.score >= 55 ? 'Throw this one' : mine ? 'Closest you have, but it is not an advantage' : 'Closest match, but it is not an advantage'}</p>
          <h3 class="name" style="margin:4px 0 0">${nameOf(top.candidate)}</h3>
          <div class="facts">${typeTag(top.candidate.type)}<span class="s">${esc(subtitle(top.candidate))}</span></div>
          ${verdictBlock(top)}
        </div>
        <div class="rest" style="grid-column:1/-1">
          ${whyBlock(top)}
          <div class="actions"><button class="btn" data-detail="${esc(top.candidate.id)}" data-vs="1">Compare head to head</button>${mine ? '' : ownButton(top.candidate)}</div>
        </div>
      </article>
      ${tip}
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
    $('#colCards').innerHTML = ms.map(m => modelCard(m, 0, ms, removeButton)).join('');
    $('#colLead').hidden = !!ms.length;
    $('#colCount').textContent = ms.length;
  }

  function renderBrowse() {
    const q = $('#browseSearch').value, line = $('#browseLine').value;
    let ms = q.trim() ? searchModels(q, DB.modelsList) : byName(DB.modelsList);
    if (line) ms = ms.filter(m => (m.line || '') === line);
    if (state.browseType) ms = ms.filter(m => m.type === state.browseType);
    $('#browseCount').textContent = `${ms.length} ${ms.length === 1 ? 'file' : 'files'}`;
    $('#browseCards').innerHTML = ms.map(m => modelCard(m)).join('') || '<div class="note"><p>Nothing on file matches. Try one word of the name, or another type.</p></div>';
  }

  // ----------------------------------------------------------- battle plan
  function renderPlan() {
    const mine = collectionModels(), field = rivals();
    $('#planRivals').hidden = !mine.length;
    if (!mine.length) {
      $('#planTeam').innerHTML = `<h2>What should you bring?</h2>
        <p class="lead">Tell the app what you own. It picks the three to bring and what to throw at each rival.</p>
        <div class="actions"><button class="btn primary" data-goto="collection">Add my Beyblades</button></div>`;
      return;
    }
    const { team, answers } = pickTeam(mine, field.length ? field : DB.modelsList, plan.rule);
    const good = answers.filter(r => r.score >= 55), n = team.length;
    const job = m => {
      const won = answers.filter(r => r.candidate === m);
      return won.length ? `Best for ${won.length}${field.length ? ` of ${field.length}` : ''}` : 'In reserve';
    };
    const spare = n < 3 ? (mine.length > n ? '<p class="s">Your other Beyblades share a part with these. Turn the rule off to use them anyway.</p>' : `<p class="s">Add ${mine.length === 1 ? 'two more' : 'one more'} to your arsenal for a full three.</p>`) : '';
    $('#planTeam').innerHTML = `<h2>${['Bring this one', 'Bring these two', 'Bring these three'][n - 1]}</h2>
      <p class="lead">${field.length
        ? (good.length === field.length ? `You have a good answer to ${field.length === 1 ? 'your rival' : `all ${field.length} rivals`}.` : good.length ? `You have a good answer to ${good.length} of ${field.length} rivals.` : 'These are your best shot, but none has the advantage.')
        : `Your best all-round pick. A good answer to ${good.length} of ${DB.modelsList.length} Beyblades.`}</p>
      <div class="picks trio">${team.map(m => `<button class="pick-btn" data-detail="${esc(m.id)}">${print(m, true)}<span class="n">${nameOf(m)}</span><span class="s">${job(m)}</span></button>`).join('')}</div>
      ${spare}
      <label class="check"><input type="checkbox" id="planRule"${plan.rule ? ' checked' : ''}> No part used twice (3-on-3 rule)</label>`;

    $('#rivalLead').textContent = field.length ? '' : 'Tick the Beyblades you expect and the three above are picked for them.';
    const row = (r, own) => `<li class="row plan-row"><button class="open" data-answer="${esc(r.candidate.id)}" data-against="${esc(r.opponent.id)}" style="--c:${inkOf(r.verdict)}">
        ${photo(r.opponent)}<span><span class="n">${nameOf(r.opponent)}</span><span class="s"><span>Throw ${nameOf(r.candidate)}</span></span></span>
        <span class="res"><b>${Math.round(r.score)}</b><span>${cap(r.verdict)}</span></span></button>${own ? `<button class="drop-rival" data-unrival="${esc(r.opponent.id)}" aria-label="Remove ${esc(r.opponent.name)} from the plan"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>` : ''}</li>`;
    if (field.length) {
      const gap = [...answers].sort((a, b) => a.score - b.score)[0];
      const fix = gap.score < 55 ? rank(gap.opponent, DB.modelsList, 1)[0] : null;
      $('#planRows').innerHTML = `<ul class="rows">${answers.map(r => row(r, true)).join('')}</ul>
        ${fix && fix.score >= 55 && !inCollection(fix.candidate.id) ? `<p class="tip">Your gap is ${esc(gap.opponent.name)}. <button class="link" data-detail="${esc(fix.candidate.id)}">${nameOf(fix.candidate)}</button> would answer it with ${Math.round(fix.score)}.</p>` : ''}
        <button class="link" id="planClear">Clear the rivals</button>`;
      return;
    }
    const recent = loadRecent().map(findModel).filter(Boolean);
    const seen = new Set(), hard = [...answers].sort((a, b) => a.score - b.score).filter(r => { const b = bladeId(r.opponent); return !seen.has(b) && seen.add(b); }).slice(0, 3);
    $('#planRows').innerHTML = `${recent.length ? `<h3>Looked up lately</h3><div class="chips">${recent.map(m => `<button class="btn" data-rival="${esc(m.id)}"><span>${nameOf(m)}</span></button>`).join('')}</div>` : ''}
      <h3>Hardest for your three</h3><ul class="rows">${hard.map(r => row(r)).join('')}</ul>`;
    if (n < 3) $('#planRows h3:last-of-type').textContent = 'Hardest for you';
  }
  function toggleRival(id) {
    plan.rivals = plan.rivals.includes(id) ? plan.rivals.filter(x => x !== id) : [...plan.rivals, id];
    savePlan(); renderPlan();
  }
  function changePlan(fn, msg) {
    const before = plan.rivals;
    fn(); savePlan(); renderPlan();
    toast(msg, () => { plan.rivals = before; savePlan(); renderPlan(); });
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
    const ms = modelsWith(s.blade), forArsenal = here.tab === 'collection', forPlan = here.tab === 'plan';
    const others = s.result.top.filter(t => t.blade !== s.blade).slice(0, 6);
    const title = picked ? name(s.blade) : best.p >= SURE ? `It’s ${/^[AEIOU]/.test(name(s.blade)) ? 'an' : 'a'} ${name(s.blade)}` : `Not sure. Maybe ${name(s.blade)}?`;
    return `${head}
      <div class="evidence">${evidence}<div role="status">
        <p class="n">${title}</p>
        <p class="lead">${ms.length === 1 ? (forArsenal || forPlan ? 'There is one version on file.' : 'There is one version on file. Tap it to see what beats it.')
          : `The ratchet and bit are hidden from above, so ${forArsenal ? 'add the version you own.' : forPlan ? 'pick the version your rival has.' : 'pick the version you are facing.'}`}</p>
        <p class="s">Circle in the wrong place? Tap the Beyblade in the photo.</p></div></div>
      ${forArsenal ? `<div class="cards">${ms.map(m => modelCard(m)).join('')}</div>`
        : `<div class="picks">${ms.map(m => `<button class="pick-btn" data-${forPlan ? 'rival' : 'opponent'}="${esc(m.id)}">${print(m)}<span class="n">${nameOf(m)}</span><span class="s">${esc(subtitle(m))}</span></button>`).join('')}</div>`}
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
      if (state.opponent && next.tab === 'finder') saveRecent(state.opponent.id);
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
      if (next.tab === 'plan') renderPlan();
      if (next.tab === 'finder') { if (!state.opponent) renderPicks(); renderResults(); }
      window.scrollTo(0, newTarget ? 0 : scrollOf[next.tab] || 0);
    } else if (newTarget && next.tab === 'finder') window.scrollTo(0, 0);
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
    if (newTarget && !next.doc && state.opponent && next.tab === 'finder') $('#targetName').focus({ preventScroll: true });
  }

  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const buzz = ms => { if (!calm.matches && navigator.vibrate) navigator.vibrate(ms); };

  // The photo that was tapped becomes the clipped print in the file, and the phone taps back as the verdict is stamped.
  function setOpponent(m, from) {
    const move = () => go({ tab: 'finder', opp: m.id, doc: null, vs: false });
    const print = from && !here.doc && $('.print', from);
    setTimeout(() => buzz(18), 440);
    if (!print || calm.matches || !document.startViewTransition) { move(); return; }
    print.style.viewTransitionName = 'subject';
    document.startViewTransition(() => { print.style.viewTransitionName = ''; move(); });
  }
  const closeFile = () => { if (here.doc) history.back(); };

  // Adding and removing are one tap and can be undone, so nothing asks "are you sure?"
  function refreshOwned() {
    $('#colCount').textContent = collection.entries.length;
    $$('[data-own]').forEach(b => { const m = findModel(b.dataset.own); if (m && !b.classList.contains('rm')) b.outerHTML = ownButton(m); });
  }
  function changeCollection(fn, msg) {
    const before = [...collection.entries];
    fn(); saveCollection();
    const focusId = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.own : null;
    const refresh = () => {
      if (here.tab === 'collection') renderCollection();
      if (here.tab === 'plan') renderPlan();
      refreshOwned();
      if (here.tab === 'finder' && state.opponent && state.pool !== 'all') renderResults();
      const b = focusId && $$('[data-own]').find(x => x.dataset.own === focusId && x.offsetParent);
      if (b) b.focus({ preventScroll: true });
    };
    refresh();
    buzz(8);
    if (msg) toast(msg, () => { collection.entries = before; saveCollection(); refresh(); });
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
    attachSearch($('#colSearch'), $('#colDrop'), () => DB.modelsList,
      m => changeCollection(() => inCollection(m.id) ? removeFromCollection(m.id) : addToCollection(m)), m => inCollection(m.id));
    attachSearch($('#rivalSearch'), $('#rivalDrop'), () => DB.modelsList, m => toggleRival(m.id), m => plan.rivals.includes(m.id));

    const segment = (sel, attr, fn) => $(sel).addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      $$(`${sel} button`).forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      fn(b.dataset[attr]);
    });
    $('#filterBtn').addEventListener('click', () => { const f = $('#filters'); f.hidden = !f.hidden; $('#filterBtn').setAttribute('aria-expanded', String(!f.hidden)); });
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
      else if (d.opponent) { const m = findModel(d.opponent); if (m) setOpponent(m, b); }
      else if (d.answer) go({ opp: d.against, doc: d.answer, vs: true });
      else if (d.rival) {
        const m = findModel(d.rival), add = () => { if (!plan.rivals.includes(m.id)) changePlan(() => { plan.rivals = [...plan.rivals, m.id]; }, `Added ${m.name} to the plan`); };
        if (here.doc) { addEventListener('popstate', () => setTimeout(add), { once: true }); closeFile(); } else add();
      }
      else if (d.unrival) changePlan(() => { plan.rivals = plan.rivals.filter(x => x !== d.unrival); }, `Removed ${findModel(d.unrival).name}`);
      else if (b.id === 'planClear') changePlan(() => { plan.rivals = []; }, 'Rivals cleared');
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
    document.addEventListener('change', e => { if (e.target.id === 'planRule') { plan.rule = e.target.checked; savePlan(); renderPlan(); $('#planRule').focus(); } });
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
