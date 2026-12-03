// ==UserScript==
// @name         Better Google for wBlock
// @namespace    local.parth.better-google
// @version      1.5.0
// @description  Google, calmer and more useful: normal "All" results (no jump to Web), no sponsored results, optional AI Overview / People also ask / shopping boxes, block sites from results, site-age trust badges, quick time/verbatim/Reddit filters, j/k keyboard navigation and a minimal home page. Settings: the gear at the bottom right.
// @match        *://www.google.com/*
// @match        *://www.google.co.in/*
// @match        *://www.google.co.uk/*
// @match        *://google.com/*
// @run-at       document-start
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.xmlHttpRequest
// @connect      rdap.org
// @connect      *
// @noframes
// @grant        GM_registerMenuCommand
// @grant        GM.registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        GM.unregisterMenuCommand
// ==/UserScript==
// The GM grants make wBlock run this in its isolated world: Google's page security
// policy blocks scripts injected into the page itself.
(() => {
  'use strict';

  const isSearch = location.pathname === '/search';
  const isHome = location.pathname === '/' || location.pathname === '/webhp';
  if (!isSearch && !isHome) return;

  // ---- Settings ----

  const OPTIONS = [
    ['enabled', 'Better Google', 'Everything below. Off = plain Google.', true],
    ['noAds', 'Hide sponsored results', 'Sponsored links at the top, middle and bottom, and sponsored products.', true],
    ['hideAI', 'Hide AI Overview', 'Off = the AI Overview stays.', false],
    ['hideShopping', 'Hide shopping boxes', '"Popular products" and similar product carousels.', true],
    ['hidePAA', 'Hide "People also ask"', 'The expanding question box.', false],
    ['hideShorts', 'Hide short videos', 'The "Short videos" strip (TikTok, Shorts, Reels).', false],
    ['filters', 'Quick filters', 'A row above the results: past day, week, month, year, verbatim and Reddit.', true],
    ['blockSites', 'Block sites', 'Blocked sites never show again. Block from the site chip next to a result’s address (list below).', true],
    ['siteAge', 'Site age', 'Shows how old each result’s website is next to its address: amber under 2 years, red under 6 months (scam sites are usually new). From public domain records (rdap.org).', true],
    ['pinSites', 'Pin sites', 'Pinned sites move to the top with a ★. Pin from the site chip next to a result’s address (list below).', true],
    ['moreResults', 'More results as you scroll', 'The next page of results loads at the bottom by itself (up to 5 pages).', true],
    ['newTab', 'Open results in a new tab', 'Result links open in a new tab instead of replacing Google.', false],
    ['keys', 'Keyboard navigation', 'j / k move between results, Enter opens, Cmd+Enter opens in a new tab.', true],
    ['minimalHome', 'Minimal home page', 'google.com shows only the logo and the search box.', true],
  ];
  const DEFAULTS = { ...Object.fromEntries(OPTIONS.map(([k, , , d]) => [k, d])), blocked: '', pinned: '' };
  const CACHE = 'better-google:settings';
  const root = document.documentElement;
  let panel = null;

  let settings = { ...DEFAULTS };
  try {
    Object.assign(settings, JSON.parse(localStorage.getItem(CACHE) || '{}'));
  } catch {
    /* Defaults. */
  }
  const on = (k) => !!(settings.enabled && settings[k]);

  function applyClasses() {
    for (const [k] of OPTIONS) root.classList.toggle(`bg-${k}`, on(k));
    root.classList.toggle('bg-home', isHome);
  }

  function save() {
    try {
      localStorage.setItem(CACHE, JSON.stringify(settings));
    } catch {
      /* Blocked. */
    }
    try {
      GM.setValue('settings', JSON.stringify(settings));
    } catch {
      /* No GM. */
    }
    applyClasses();
    rescan();
    queueMenu();
  }

  const MENU_LIST = OPTIONS.map(([k, label]) => [k, k === 'enabled' ? 'Better Google (everything)' : label]);
  // ---- wBlock toolbar menu: every switch with its state (✓ on, ○ off), plus the full settings ----
  // wBlock gives each command a new id, so the menu is rebuilt (in order) only when a state changes.
  let menuIds = [];
  let menuSig = '';
  let menuTimer = 0;
  function buildMenu() {
    menuTimer = 0;
    if (window.top !== window) return; // Embedded frames would list everything twice.
    const gm = globalThis.GM;
    const reg = typeof GM_registerMenuCommand === 'function' ? GM_registerMenuCommand : gm?.registerMenuCommand;
    const unreg = typeof GM_unregisterMenuCommand === 'function' ? GM_unregisterMenuCommand : gm?.unregisterMenuCommand;
    if (!reg) return;
    const sig = MENU_LIST.map(([k]) => (settings[k] ? 1 : 0)).join('');
    if (sig === menuSig) return;
    menuSig = sig;
    try {
      for (const id of menuIds) if (id != null) unreg?.call(gm, id);
      menuIds = MENU_LIST.map(([k, label]) =>
        reg.call(gm, `${settings[k] ? '✓' : '○'}  ${label}`, () => {
          settings[k] = !settings[k];
          save();
          renderPanel();
          buildMenu();
        }),
      );
      menuIds.push(reg.call(gm, '⚙  Open full settings…', () => document.getElementById('bg-gear')?.click()));
    } catch {
      /* Menu not offered. */
    }
  }
  const queueMenu = () => {
    if (!menuTimer) menuTimer = setTimeout(buildMenu, 0);
  };
  queueMenu();

  try {
    GM.getValue('settings').then((v) => {
      if (!v) return;
      try {
        const stored = JSON.parse(v);
        if (JSON.stringify({ ...DEFAULTS, ...stored }) === JSON.stringify(settings)) return;
        settings = { ...DEFAULTS, ...stored };
        save();
        renderPanel();
      } catch {
        /* Ignore. */
      }
    });
  } catch {
    /* No GM. */
  }

  // ---- Styles ----

  const css = `
/* Sponsored */
html.bg-noAds #tvcap, html.bg-noAds #tads, html.bg-noAds #bottomads, html.bg-noAds #atvcap,
html.bg-noAds [data-text-ad], html.bg-noAds .commercial-unit-desktop-top, html.bg-noAds .commercial-unit-desktop-rhs,
html.bg-noAds .bg-ad { display: none !important; }

/* Optional blocks (marked by scan()) */
html.bg-hideAI .bg-ai, html.bg-hideShopping .bg-shopping, html.bg-hidePAA .bg-paa,
html.bg-hideShorts .bg-shorts { display: none !important; }

/* Blocked sites */
html.bg-blockSites .bg-blocked { display: none !important; }
html.bg-blockSites.bg-show-blocked .bg-blocked { display: block !important; opacity: .45; }
.bg-result { position: relative; }
html.bg-pinSites .bg-pinned { box-shadow: inset 3px 0 0 #fbbc04; padding-left: 10px; border-radius: 4px; }
html.bg-pinSites .bg-pinned h3::before { content: "★ "; color: #f9ab00; }
.bg-page-sep { margin: 18px 0 14px; padding-top: 10px; border-top: 1px solid rgba(128, 128, 128, .3); color: #70757a;
  font: 500 12px/1 system-ui, sans-serif; }
#bg-blocked-note { margin: 4px 0 12px; font: 13px/1.4 system-ui, sans-serif; color: #70757a; }
#bg-blocked-note button { border: 0; background: none; padding: 0; color: #1a0dab; cursor: pointer; font: inherit; text-decoration: underline; }
html:not(.bg-blockSites) #bg-blocked-note { display: none; }

/* Site chip (age · click for details, Pin, Block) */
.bg-chip { position: relative; z-index: 1; display: inline-flex; align-items: center; gap: 5px; margin-left: 8px; padding: 1px 8px 1px 7px; vertical-align: middle;
  border: 1px solid transparent; border-radius: 999px; background: rgba(60, 64, 67, .07); color: #5f6368; cursor: pointer;
  font: 500 11.5px/18px system-ui, sans-serif; white-space: nowrap; transition: background .15s, border-color .15s; }
.bg-chip::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: #9aa0a6; flex: none; }
.bg-chip:hover, .bg-chip[aria-expanded="true"] { background: rgba(60, 64, 67, .12); border-color: rgba(60, 64, 67, .18); }
.bg-chip:focus-visible { outline: 2px solid #1a73e8; outline-offset: 1px; }
.bg-chip.bg-ok::before { background: #34a853; }
.bg-chip.bg-young { color: #8a5a00; background: #fef3d6; } .bg-chip.bg-young::before { background: #f9ab00; }
.bg-chip.bg-new { color: #fff; background: #d93025; } .bg-chip.bg-new::before { background: #fff; }
.bg-chip.bg-new:hover { background: #c5221f; }
html.bg-dark .bg-chip { color: #bdc1c6; background: rgba(255, 255, 255, .08); }
html.bg-dark .bg-chip.bg-young { color: #fdd663; background: rgba(253, 214, 99, .14); }
html.bg-dark .bg-chip.bg-new { color: #fff; background: #d93025; }

#bg-card { position: fixed; z-index: 2147483002; width: 280px; padding: 14px 16px 12px; border-radius: 14px;
  color: #202124; background: #fff; box-shadow: 0 10px 34px rgba(0, 0, 0, .22), 0 0 0 1px rgba(0, 0, 0, .04);
  font: 12.5px/1.45 system-ui, sans-serif; }
#bg-card[hidden] { display: none; }
#bg-card .bg-site { display: block; font-size: 14px; font-weight: 600; margin-bottom: 1px; overflow: hidden; text-overflow: ellipsis; }
#bg-card .bg-verdict { margin: 0 0 10px; font-weight: 600; }
#bg-card .bg-verdict.bg-new { color: #d93025; } #bg-card .bg-verdict.bg-young { color: #b06000; }
#bg-card .bg-verdict.bg-ok { color: #188038; } #bg-card .bg-verdict.bg-none { color: #5f6368; font-weight: 500; }
#bg-card dl { display: grid; grid-template-columns: auto 1fr; gap: 3px 12px; margin: 0; }
#bg-card dt { color: #5f6368; } #bg-card dd { margin: 0; }
#bg-card .bg-actions { display: flex; gap: 8px; margin-top: 12px; padding-top: 12px; border-top: 1px solid rgba(60, 64, 67, .12); }
#bg-card .bg-actions button { flex: 1; padding: 7px 0; border-radius: 8px; border: 1px solid #dadce0; background: transparent;
  color: #3c4043; font: 600 12.5px/1 system-ui, sans-serif; cursor: pointer; }
#bg-card .bg-actions button:hover { background: rgba(60, 64, 67, .06); }
#bg-card .bg-actions .bg-pin.bg-on { color: #b06000; border-color: #fbbc04; background: #fef7e0; }
#bg-card .bg-actions .bg-block:hover { color: #d93025; border-color: #f6aea9; background: #fce8e6; }
#bg-card small { display: block; margin-top: 10px; color: #80868b; font-size: 11px; }
html.bg-dark #bg-card { color: #e8eaed; background: #303134; box-shadow: 0 10px 34px rgba(0, 0, 0, .5); }
html.bg-dark #bg-card dt, html.bg-dark #bg-card small { color: #9aa0a6; }
html.bg-dark #bg-card .bg-actions { border-color: rgba(255, 255, 255, .12); }
html.bg-dark #bg-card .bg-actions button { color: #e8eaed; border-color: #5f6368; }

/* Quick filters */
#bg-filters { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0 14px; font: 500 13px/1 system-ui, sans-serif; }
#bg-filters a { padding: 7px 12px; border-radius: 16px; border: 1px solid #dadce0; color: #3c4043 !important; text-decoration: none; }
#bg-filters a:hover { background: rgba(60, 64, 67, .06); }
#bg-filters a.bg-on { background: #e8f0fe; border-color: #d2e3fc; color: #174ea6 !important; }
html:not(.bg-filters) #bg-filters { display: none; }

/* Keyboard focus */
.bg-kfocus { outline: 2px solid #8ab4f8; outline-offset: 6px; border-radius: 8px; }

/* Minimal home page */
html.bg-home.bg-minimalHome [role="contentinfo"], html.bg-home.bg-minimalHome #SIvCob,
html.bg-home.bg-minimalHome body > div > div[role="navigation"], html.bg-home.bg-minimalHome .acUsEb > [role="navigation"],
html.bg-home.bg-minimalHome header#gb a[href*="mail.google"], html.bg-home.bg-minimalHome header#gb a[href*="imghp"],
html.bg-home.bg-minimalHome input[name="btnK"], html.bg-home.bg-minimalHome input[name="btnI"],
html.bg-home.bg-minimalHome .FPdoLc { display: none !important; }

/* Gear and panel */
#bg-gear { position: fixed; right: 18px; bottom: 18px; z-index: 2147483000; width: 34px; height: 34px; border: 0; border-radius: 50%;
  display: grid; place-items: center; cursor: pointer; color: #fff; background: rgba(60, 64, 67, .75); opacity: .55;
  font: 16px/1 system-ui, sans-serif; box-shadow: 0 2px 10px rgba(0, 0, 0, .25); }
#bg-gear:hover { opacity: 1; }
#bg-panel { position: fixed; right: 18px; bottom: 62px; z-index: 2147483001; width: 340px; max-height: 80vh; overflow: auto;
  padding: 8px 0; border-radius: 16px; color: #202124; background: #fff; box-shadow: 0 12px 40px rgba(0, 0, 0, .25);
  font: 14px/1.35 system-ui, sans-serif; text-align: left; }
#bg-panel[hidden] { display: none; }
#bg-panel h2 { margin: 6px 16px 8px; font: 700 15px system-ui, sans-serif; }
#bg-panel label { display: flex; gap: 12px; align-items: center; padding: 8px 16px; cursor: pointer; }
#bg-panel label:hover { background: rgba(60, 64, 67, .05); }
#bg-panel label span { flex: 1; }
#bg-panel small { display: block; color: #5f6368; font-size: 12px; margin-top: 2px; }
#bg-panel input[type="checkbox"] { width: 18px; height: 18px; flex: none; accent-color: #1a73e8; }
#bg-panel .bg-sub { opacity: .45; pointer-events: none; }
#bg-panel .bg-tlabel { display: block; margin: 6px 16px 4px; color: #5f6368; font-size: 12px; }
#bg-panel textarea { box-sizing: border-box; width: calc(100% - 32px); margin: 0 16px 10px; min-height: 54px; resize: vertical;
  padding: 6px 8px; border-radius: 8px; border: 1px solid #dadce0; font: 13px/1.3 system-ui, sans-serif; }
html.bg-dark #bg-panel { color: #e8eaed; background: #2d2e31; }
html.bg-dark #bg-panel small, html.bg-dark #bg-panel .bg-tlabel { color: #9aa0a6; }
html.bg-dark #bg-panel textarea { color: #e8eaed; background: #202124; border-color: #5f6368; }
html.bg-dark #bg-filters a { color: #e8eaed !important; border-color: #5f6368; }
html.bg-dark #bg-filters a.bg-on { background: #394457; border-color: #394457; color: #d2e3fc !important; }
html.bg-dark #bg-blocked-note button { color: #8ab4f8; }
`;

  function addStyle() {
    const s = document.createElement('style');
    s.id = 'better-google-style';
    s.textContent = css;
    (document.head || root).append(s);
  }
  addStyle();
  applyClasses();

  // ---- Finding Google's blocks (its class names change, so go by headings) ----

  const HEADINGS = {
    'AI Overview': 'bg-ai',
    'People also ask': 'bg-paa',
    'Popular products': 'bg-shopping',
    'Sponsored products': 'bg-ad',
    'Shop for': 'bg-shopping',
    'In shops nearby': 'bg-shopping',
    'Short videos': 'bg-shorts',
  };

  /** Climbs from a heading to its whole block: the last ancestor before the result list. */
  // Also stops before taking in a normal result: Google sometimes groups a box and results in one wrapper.
  const titles = (e) => e.querySelectorAll('a h3').length;
  function blockOf(el) {
    const rso = document.getElementById('rso');
    let e = el;
    while (e.parentElement) {
      const p = e.parentElement;
      if (['rso', 'center_col', 'rcnt', 'botstuff', 'search', 'cnt', 'main'].includes(p.id)) return e;
      if (rso && p !== rso && p.contains(rso)) return e;
      if (p === document.body) return null;
      if (titles(p) > titles(e)) return e;
      e = p;
    }
    return null;
  }

  function markBlocks() {
    const area = document.getElementById('rcnt') || document.getElementById('center_col');
    if (!area) return;
    for (const el of area.querySelectorAll('div, span, h2')) {
      if (el.children.length > 1) continue;
      const text = el.textContent.trim();
      if (text.length > 30) continue;
      const cls = HEADINGS[text];
      if (cls) {
        const block = blockOf(el);
        // First heading wins: "AI Overview" inside a People-also-ask answer stays People also ask.
        const taken = block && [...Object.values(HEADINGS), 'bg-ad'].some((c) => block.classList.contains(c));
        if (block && !taken && !block.contains(document.getElementById('rso'))) block.classList.add(cls);
      } else if (/^Sponsored( results)?$/.test(text)) {
        // Sponsored groups hold Google's text-ad markers; hide just that group.
        let e = el;
        while (e && e !== area && !e.querySelector('[data-text-ad], [data-pla]')) e = e.parentElement;
        const ad = e && e !== area ? e : el.closest('[data-hveid]');
        // Never a container that also holds the AI Overview or the results.
        const safe = ad && !ad.contains(document.getElementById('rso')) && !ad.querySelector('.bg-ai, #rso') && !/AI Overview/.test(ad.textContent);
        if (safe) ad.classList.add('bg-ad');
      }
    }
  }

  // ---- Results: blocking sites, tracking, keyboard ----

  /** The result's site. Many links go through google.com/goto, so prefer the address Google shows. */
  const host = (a, r) => {
    const shown = (r.querySelector('cite')?.textContent || '').trim().split(/\s/)[0];
    for (const u of [shown, a.href]) {
      try {
        const h = new URL(/^https?:/.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, '').toLowerCase();
        if (h && h.includes('.') && !/^google\.[a-z.]+$/.test(h)) return h;
      } catch {
        /* Next. */
      }
    }
    return '';
  };
  const list = (text) =>
    String(text || '')
      .toLowerCase()
      .split(/[\s,]+/)
      .map((d) => d.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, ''))
      .filter(Boolean);
  const blockedList = () =>
    String(settings.blocked || '')
      .toLowerCase()
      .split(/[\s,]+/)
      .map((d) => d.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, ''))
      .filter(Boolean);
  const isBlocked = (h, list) => list.some((d) => h === d || h.endsWith(`.${d}`));

  /** Organic results: the block around each result title link. */
  function results() {
    const out = [];
    for (const h3 of document.querySelectorAll('#rso a h3, #botstuff a h3')) {
      const a = h3.closest('a');
      const r = h3.closest('.MjjYud') || h3.closest('[data-rpos]') || h3.closest('[data-hveid]');
      if (!a || !r || out.some((x) => x.r === r)) continue;
      if (r.closest('.bg-ai, .bg-ad, [data-text-ad], #tads, #bottomads')) continue;
      out.push({ r, a });
    }
    return out;
  }

  function markResults() {
    const blockList = blockedList();
    const pins = on('pinSites') ? list(settings.pinned) : [];
    let hidden = 0;
    for (const { r, a } of results()) {
      const h = host(a, r);
      if (!h) continue;
      r.classList.add('bg-result');
      markChip(r, h, isBlocked(h, pins));
      const blocked = isBlocked(h, blockList);
      r.classList.toggle('bg-blocked', blocked);
      if (blocked) hidden++;
      const pinned = isBlocked(h, pins);
      r.classList.toggle('bg-pinned', pinned);
      const rsoEl = document.getElementById('rso');
      if (pinned && on('pinSites') && rsoEl?.contains(r) && !r.dataset.bgMoved) {
        r.dataset.bgMoved = '1';
        rsoEl.insertBefore(r, [...rsoEl.children].find((c) => c !== r && !c.classList.contains('bg-pinned')) || null);
      }
      if (on('newTab') && a.target !== '_blank') {
        a.target = '_blank';
        a.rel = 'noopener';
      }
    }
    // A quiet note so hidden results are never a mystery.
    let note = document.getElementById('bg-blocked-note');
    const rso = document.getElementById('rso');
    if (hidden && rso) {
      if (!note) {
        note = document.createElement('div');
        note.id = 'bg-blocked-note';
        rso.before(note);
      }
      const showing = root.classList.contains('bg-show-blocked');
      const key = `${hidden}:${showing}`;
      if (note.dataset.key === key) return;
      note.dataset.key = key;
      note.textContent = `${hidden} result${hidden > 1 ? 's' : ''} from blocked sites hidden. `;
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = showing ? 'Hide them' : 'Show them';
      b.addEventListener('click', () => {
        root.classList.toggle('bg-show-blocked');
        markResults();
      });
      note.append(b);
    } else note?.remove();
  }

  // ---- Site age (public RDAP domain records; no key, no account) ----

  const AGE_KEY = 'better-google:ages';
  const TWO_LEVEL = /\.(co|com|net|org|gov|ac|edu|ltd|plc|gen|firm|ind|res)\.[a-z]{2}$/;
  const siteOf = (h) => h.split('.').slice(TWO_LEVEL.test(h) ? -3 : -2).join('.');
  let ages = null;
  const ageQueue = [];
  let ageBusy = 0;

  function readAges() {
    if (!ages) {
      try {
        ages = JSON.parse(localStorage.getItem(AGE_KEY) || '{}') || {};
      } catch {
        ages = {};
      }
    }
    return ages;
  }

  // Lookups go through wBlock (GM.xmlHttpRequest), which makes them in its own extension process:
  // a direct fetch from the page cost the Google tab ~60-100 MB in testing. fetch is only a fallback.
  function gmJSON(url) {
    return new Promise((resolve, reject) => {
      try {
        GM.xmlHttpRequest({
          method: 'GET',
          url,
          timeout: 15000,
          onload: (r) => {
            try {
              resolve(r.status === 200 ? JSON.parse(r.responseText) : null);
            } catch {
              resolve(null);
            }
          },
          onerror: reject,
          ontimeout: () => resolve(null),
        });
      } catch (e) {
        reject(e);
      }
    });
  }

  function getJSON(url) {
    return gmJSON(url).catch(() =>
      fetch(url, { credentials: 'omit' })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    );
  }

  function pumpAges() {
    while (ageBusy < 4 && ageQueue.length) {
      const site = ageQueue.shift();
      ageBusy++;
      getJSON(`https://rdap.org/domain/${site}`).then((d) => {
        ageBusy--;
        const ev = (name) => d?.events?.find((e) => e.eventAction === name)?.eventDate || null;
        const registrar = d?.entities?.find((e) => e.roles?.includes('registrar'))?.vcardArray?.[1]?.find((x) => x[0] === 'fn')?.[3] || '';
        const store = readAges();
        store[site] = {
          v: 2,
          r: ev('registration'),
          e: ev('expiration'),
          u: ev('last changed'),
          g: registrar,
          l: !!d?.status?.some((x) => /transfer prohibited/.test(x)),
          at: Date.now(),
        };
        const keys = Object.keys(store);
        if (keys.length > 2000) for (const k of keys.sort((a, b) => store[a].at - store[b].at).slice(0, 500)) delete store[k];
        try {
          localStorage.setItem(AGE_KEY, JSON.stringify(store));
        } catch {
          /* Full. */
        }
        for (const b of document.querySelectorAll(`.bg-chip[data-site="${CSS.escape(site)}"]`)) paintAge(b, store[site]);
        pumpAges();
      });
    }
  }

  const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  const ago = (months) =>
    months < 1 ? 'under a month' : months < 12 ? `${Math.floor(months)} month${months >= 2 ? 's' : ''}` : `${Math.floor(months / 12)} year${months >= 24 ? 's' : ''}`;

  const ageOf = (rec) => {
    const t = rec && rec.r ? Date.parse(rec.r) : NaN;
    return Number.isFinite(t) ? { t, months: (Date.now() - t) / (30.44 * 864e5) } : null;
  };
  const kindOf = (months) => (months < 6 ? 'bg-new' : months < 24 ? 'bg-young' : 'bg-ok');
  const short = (m) => (m < 1 ? '<1 mo' : m < 12 ? `${Math.floor(m)} mo` : `${Math.floor(m / 12)} yr${m >= 24 ? 's' : ''}`);

  /** The chip's text and colour. Changes the page only when something differs (see scan). */
  function paintAge(b, rec) {
    const age = on('siteAge') ? ageOf(rec) : null;
    const kind = age ? kindOf(age.months) : '';
    const text = age ? (kind === 'bg-new' ? `New · ${short(age.months)}` : short(age.months)) : 'Site'; // Pinned shows ★ on the title, not here too.
    if (b.textContent !== text) b.textContent = text;
    for (const k of ['bg-new', 'bg-young', 'bg-ok']) if (b.classList.contains(k) !== (k === kind)) b.classList.toggle(k);
    const tip = age ? `${b.dataset.site}: ${ago(age.months)} old. Click for details, Pin or Block.` : `${b.dataset.site}: click to Pin or Block.`;
    if (b.title !== tip) b.title = tip;
  }

  // One shared card, opened by clicking a chip (or Enter on it); Esc, a click elsewhere or scrolling closes it.
  let card = null;
  let cardFor = null;
  function closeCard() {
    if (!card || card.hidden) return;
    card.hidden = true;
    cardFor?.setAttribute('aria-expanded', 'false');
    cardFor = null;
  }

  function openCard(b) {
    if (cardFor === b) return closeCard();
    closeCard();
    if (!card) {
      card = document.createElement('div');
      card.id = 'bg-card';
      card.setAttribute('role', 'dialog');
      card.addEventListener('click', (e) => e.stopPropagation());
      document.body.append(card);
    }
    const site = b.dataset.site;
    const h = b.dataset.host;
    const rec = readAges()[site];
    const age = ageOf(rec);
    const add = (tag, text, cls) => {
      const el = document.createElement(tag);
      el.textContent = text;
      if (cls) el.className = cls;
      return el;
    };
    card.replaceChildren(add('span', site, 'bg-site'));
    if (age) {
      const kind = kindOf(age.months);
      card.append(add('div', { 'bg-new': 'New website: be careful', 'bg-young': 'Fairly new website', 'bg-ok': 'Established website' }[kind], `bg-verdict ${kind}`));
      const dl = document.createElement('dl');
      const row = (k, v) => v && dl.append(add('dt', k), add('dd', v));
      row('Age', ago(age.months));
      row('Registered', fmtDate(age.t));
      if (rec.e) row('Paid until', `${fmtDate(rec.e)}${(Date.parse(rec.e) - Date.now()) / (30.44 * 864e5) < 3 ? ' (soon)' : ''}`);
      if (rec.u) row('Last changed', fmtDate(rec.u));
      row('Registrar', rec.g);
      if (rec.l) row('Lock', 'Protected against transfer');
      card.append(dl);
    } else {
      card.append(add('div', on('siteAge') ? 'No public age record for this site.' : 'Site age is off in settings.', 'bg-verdict bg-none'));
    }
    const actions = document.createElement('div');
    actions.className = 'bg-actions';
    const act = (label, cls, run) => {
      const btn = add('button', label, cls);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        run();
        closeCard();
        save();
        renderPanel();
      });
      actions.append(btn);
    };
    if (on('pinSites')) {
      const pinned = list(settings.pinned).includes(h);
      act(pinned ? '★ Pinned' : '☆ Pin', `bg-pin${pinned ? ' bg-on' : ''}`, () => {
        const cur = list(settings.pinned);
        settings.pinned = (cur.includes(h) ? cur.filter((d) => d !== h) : [...cur, h]).join('\n');
        for (const r of document.querySelectorAll('.bg-result')) delete r.dataset.bgMoved;
      });
    }
    if (on('blockSites')) {
      act('Block site', 'bg-block', () => {
        const cur = blockedList();
        if (!cur.includes(h)) settings.blocked = [...cur, h].join('\n');
      });
    }
    if (actions.children.length) card.append(actions);
    if (age) card.append(add('small', 'Age from public domain records (RDAP): a hint, not a guarantee.'));
    card.hidden = false;
    cardFor = b;
    b.setAttribute('aria-expanded', 'true');
    const r = b.getBoundingClientRect();
    card.style.left = `${Math.max(8, Math.min(innerWidth - 288, r.left - 8))}px`;
    const ch = card.offsetHeight;
    card.style.top = `${r.bottom + 8 + ch > innerHeight ? Math.max(8, r.top - ch - 8) : r.bottom + 8}px`;
    actions.querySelector('button')?.focus({ preventScroll: true });
  }
  document.addEventListener(
    'click',
    (e) => {
      const b = e.target.closest?.('.bg-chip');
      if (b) {
        e.preventDefault();
        e.stopPropagation();
        openCard(b);
      } else closeCard();
    },
    true,
  );
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeCard());
  window.addEventListener('scroll', closeCard, { passive: true });

  /** One chip after the result's address: age (if on), ★ if pinned; click for details, Pin and Block. */
  function markChip(r, h, pinned) {
    const wanted = on('siteAge') || on('pinSites') || on('blockSites');
    let b = r.querySelector('.bg-chip');
    if (!wanted) {
      b?.remove();
      return;
    }
    // Beside the bold site name (Google puts its ⋮ menu right after the address line); the address as a fallback.
    const anchor = r.querySelector('.VuuXrf') || r.querySelector('cite');
    if (!anchor) return;
    const site = siteOf(h);
    if (!b) {
      b = document.createElement('button');
      b.type = 'button';
      b.className = 'bg-chip';
      b.dataset.site = site;
      b.dataset.host = h;
      b.setAttribute('aria-haspopup', 'dialog');
      b.setAttribute('aria-expanded', 'false');
      if (anchor.tagName === 'CITE') anchor.after(b);
      else anchor.append(b); // Inside the name, so it stays on the same line.
    }
    const p = pinned && on('pinSites') ? '1' : '0';
    if (b.dataset.pinned !== p) b.dataset.pinned = p;
    const rec = readAges()[site];
    paintAge(b, rec);
    const fresh = rec && rec.v === 2 && Date.now() - rec.at < (rec.r ? 30 : 1) * 864e5;
    if (on('siteAge') && !fresh && !ageQueue.includes(site) && !b.dataset.asked) {
      b.dataset.asked = '1';
      ageQueue.push(site);
      pumpAges();
    }
  }

  // ---- Quick filters ----

  function filterBar() {
    if (!isSearch || document.getElementById('bg-filters')) return;
    const rso = document.getElementById('rso');
    const center = document.getElementById('center_col');
    if (!rso || !center) return;
    const url = new URL(location.href);
    const q = url.searchParams.get('q') || '';
    const tbs = url.searchParams.get('tbs') || '';
    if (url.searchParams.get('udm') && url.searchParams.get('udm') !== '14') return; // Images, Videos… have their own tools.
    const parts = tbs.split(',').filter(Boolean);
    const bar = document.createElement('div');
    bar.id = 'bg-filters';
    const link = (label, active, make) => {
      const a = document.createElement('a');
      a.textContent = label;
      a.className = active ? 'bg-on' : '';
      const u = new URL(location.href);
      make(u);
      u.searchParams.delete('start');
      a.href = u.pathname + u.search;
      bar.append(a);
    };
    const setTbs = (u, next) => (next.length ? u.searchParams.set('tbs', next.join(',')) : u.searchParams.delete('tbs'));
    for (const [label, code] of [['Past day', 'qdr:d'], ['Past week', 'qdr:w'], ['Past month', 'qdr:m'], ['Past year', 'qdr:y']]) {
      const active = parts.includes(code);
      link(label, active, (u) => setTbs(u, active ? parts.filter((p) => p !== code) : [...parts.filter((p) => !p.startsWith('qdr:')), code]));
    }
    const verb = parts.includes('li:1');
    link('Verbatim', verb, (u) => setTbs(u, verb ? parts.filter((p) => p !== 'li:1') : [...parts, 'li:1']));
    const reddit = /\bsite:reddit\.com\b/i.test(q);
    link('Reddit', reddit, (u) =>
      u.searchParams.set('q', reddit ? q.replace(/\s*\bsite:reddit\.com\b/i, '').trim() : `${q} site:reddit.com`),
    );
    const firstBlock = [...center.children].find((c) => c.offsetHeight > 0) || rso;
    (document.getElementById('bg-blocked-note') ? rso : firstBlock).parentElement.insertBefore(bar, center.contains(firstBlock) ? firstBlock : rso);
  }

  // ---- More results as you scroll ----

  let page = 0; // Extra pages added.
  let loading = false;
  let sentinel = null;
  const moreObserver = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) loadMore();
  }, { rootMargin: '600px' });

  function watchBottom() {
    if (!on('moreResults') || page >= 5 || loading) return;
    const rso = document.getElementById('rso');
    if (!rso || (sentinel && sentinel.isConnected)) return;
    const url = new URL(location.href);
    if (url.searchParams.get('udm') && url.searchParams.get('udm') !== '14') return; // Images, Videos… scroll on their own.
    sentinel = document.createElement('div');
    sentinel.className = 'bg-sentinel';
    rso.after(sentinel);
    moreObserver.observe(sentinel);
  }

  async function loadMore() {
    if (loading || page >= 5 || !on('moreResults')) return;
    loading = true;
    try {
      const url = new URL(location.href);
      const start = Number(url.searchParams.get('start') || 0) + (page + 1) * 10;
      url.searchParams.set('start', String(start));
      const html = await (await fetch(url.href, { credentials: 'include' })).text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const rso = document.getElementById('rso');
      // Google repeats a result across pages now and then: skip ones already shown.
      const key = (n) => [...n.querySelectorAll('a h3')].map((h) => h.textContent.trim()).join('|');
      const seen = new Set([...(rso?.querySelectorAll('a h3') || [])].map((h) => h.textContent.trim()));
      const items = [...(doc.getElementById('rso')?.children || [])].filter((c) => {
        const k = key(c);
        return k && !k.split('|').every((t) => seen.has(t));
      });
      if (!items.length || !rso) {
        page = 5; // Nothing more: stop asking.
        return;
      }
      page++;
      const sep = document.createElement('div');
      sep.className = 'bg-page-sep';
      sep.textContent = `Page ${Math.floor(start / 10) + 1}`;
      rso.append(sep, ...items.map((n) => document.importNode(n, true)));
    } catch {
      page = 5;
    } finally {
      loading = false;
      if (sentinel) {
        moreObserver.unobserve(sentinel);
        sentinel.remove();
        sentinel = null;
      }
    }
  }

  // ---- Keyboard navigation ----

  let kIndex = -1;
  document.addEventListener('keydown', (e) => {
    if (!on('keys') || !isSearch || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t.closest?.('input, textarea, select, [contenteditable="true"], [role="combobox"]')) return;
    if (e.key !== 'j' && e.key !== 'k') return;
    const items = results().filter(({ r }) => r.offsetHeight > 0);
    if (!items.length) return;
    e.preventDefault();
    for (const el of document.querySelectorAll('.bg-kfocus')) el.classList.remove('bg-kfocus');
    kIndex = Math.max(0, Math.min(items.length - 1, kIndex + (e.key === 'j' ? 1 : -1)));
    const { r, a } = items[kIndex];
    r.classList.add('bg-kfocus');
    a.focus({ preventScroll: true });
    r.scrollIntoView({ block: 'center', behavior: 'smooth' });
  });

  // ---- Settings panel ----

  function renderPanel() {
    if (!panel) return;
    panel.replaceChildren();
    const h = document.createElement('h2');
    h.textContent = 'Better Google';
    panel.append(h);
    for (const [k, name, desc] of OPTIONS) {
      const label = document.createElement('label');
      if (k !== 'enabled' && !settings.enabled) label.className = 'bg-sub';
      const text = document.createElement('span');
      text.textContent = name;
      const small = document.createElement('small');
      small.textContent = desc;
      text.append(small);
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = !!settings[k];
      box.dataset.key = k;
      box.addEventListener('change', () => {
        settings[k] = box.checked;
        save();
        renderPanel();
      });
      label.append(text, box);
      panel.append(label);
    }
    const t = document.createElement('label');
    t.className = 'bg-tlabel' + (on('blockSites') ? '' : ' bg-sub');
    t.textContent = 'Blocked sites (one per line)';
    const area = document.createElement('textarea');
    area.placeholder = 'e.g. pinterest.com';
    area.value = settings.blocked || '';
    area.disabled = !on('blockSites');
    area.addEventListener('change', () => {
      settings.blocked = area.value;
      save();
    });
    panel.append(t, area);
    const t2 = document.createElement('label');
    t2.className = 'bg-tlabel' + (on('pinSites') ? '' : ' bg-sub');
    t2.textContent = 'Pinned sites (one per line)';
    const area2 = document.createElement('textarea');
    area2.placeholder = 'e.g. wikipedia.org';
    area2.value = settings.pinned || '';
    area2.disabled = !on('pinSites');
    area2.addEventListener('change', () => {
      settings.pinned = area2.value;
      save();
    });
    panel.append(t2, area2);
  }

  function mount() {
    if (!document.body || document.getElementById('bg-gear')) return;
    document.getElementById('bg-panel')?.remove();
    const gear = document.createElement('button');
    gear.id = 'bg-gear';
    gear.type = 'button';
    gear.title = 'Better Google settings';
    gear.textContent = '⚙';
    panel = document.createElement('div');
    panel.id = 'bg-panel';
    panel.hidden = true;
    gear.addEventListener('click', (e) => {
      e.stopPropagation();
      panel.hidden = !panel.hidden;
      if (!panel.hidden) renderPanel();
    });
    document.body.append(gear, panel);
  }
  document.addEventListener('click', (e) => {
    if (panel && !panel.hidden && !panel.contains(e.target)) panel.hidden = true;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panel) panel.hidden = true;
  });

  // ---- Run ----

  function rescan() {
    document.getElementById('bg-filters')?.remove();
    scan();
  }

  function scan() {
    if (!document.getElementById('better-google-style')) addStyle();
    mount();
    // Follow Google's own theme (it can differ from the Mac's).
    if (document.body) {
      const m = getComputedStyle(document.body).backgroundColor.match(/\d+/g);
      root.classList.toggle('bg-dark', !!m && +m[0] + +m[1] + +m[2] < 300 && m[3] !== '0');
    }
    if (!isSearch || !settings.enabled) return;
    markBlocks();
    markResults();
    filterBar();
    watchBottom();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan);
  else scan();
  // Google adds results and boxes after load (and as you scroll).
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      scan();
    }, 250);
  }).observe(root, { childList: true, subtree: true });
})();
