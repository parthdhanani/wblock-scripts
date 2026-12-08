// ==UserScript==
// @name         Little Helpers for wBlock
// @namespace    local.parth.little-helpers
// @version      1.6.0
// @description  Small fixes on every site: hover zoom (rest on an image to see it full size), picture-in-picture for any video (when you switch tab/app, when you scroll it away, or P), video speed keys (S slower, D faster, R reset, Z/X back/forward 10 s), De-AMP, independent wikis instead of Fandom (data from Indie Wiki Buddy), automatic "Reject all" on cookie pop-ups, and a floating RSS button on pages with feeds. Finds videos inside players' shadow DOM (Reddit and others). Turn each on or off from the wBlock toolbar menu.
// @match        *://*/*
// @run-at       document-start
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.xmlHttpRequest
// @connect      raw.githubusercontent.com
// @grant        GM_registerMenuCommand
// @grant        GM.registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        GM.unregisterMenuCommand
// ==/UserScript==
(() => {
  'use strict';

  const DEFAULTS = { deAmp: true, speedKeys: true, rememberSpeed: true, pipSwitch: true, pipScroll: true, hoverZoom: true, indieWikis: true, cookieReject: true, feeds: true, localTimes: true, drawPage: true, playMpv: true };
  const CACHE = 'little-helpers:settings';
  let settings = { ...DEFAULTS };
  try {
    Object.assign(settings, JSON.parse(localStorage.getItem(CACHE) || '{}'));
  } catch {
    /* Defaults (some sites block storage). */
  }
  // The real copy lives in GM storage (shared by all sites); localStorage is this site's fast cache.
  try {
    GM.getValue('settings').then((v) => {
      if (!v) return;
      try {
        settings = { ...DEFAULTS, ...JSON.parse(v) };
        localStorage.setItem(CACHE, v);
      } catch {
        /* Ignore. */
      }
      queueMenu();
    });
  } catch {
    /* No GM. */
  }

  function toggle(key, label) {
    settings[key] = !settings[key];
    const v = JSON.stringify(settings);
    try {
      localStorage.setItem(CACHE, v);
    } catch {
      /* Blocked. */
    }
    try {
      GM.setValue('settings', v);
    } catch {
      /* No GM. */
    }
    flash(`${label}: ${settings[key] ? 'on' : 'off'}`);
  }

  const MENU_LIST = [
    ['hoverZoom', 'Hover zoom on images'],
    ['pipSwitch', 'PiP when you switch tab or app'],
    ['pipScroll', 'PiP when you scroll a video away'],
    ['speedKeys', 'Video speed keys (S / D / R / Z / X, P for PiP)'],
    ['rememberSpeed', 'Remember video speed per site'],
    ['deAmp', 'De-AMP (open the real page)'],
    ['indieWikis', 'Independent wikis instead of Fandom'],
    ['cookieReject', 'Reject cookie pop-ups automatically'],
    ['feeds', 'RSS button when a page has feeds'],
    ['localTimes', 'Times like “3 pm EST” in your time zone (point at them)'],
    ['drawPage', 'Draw on the page (⌥D)'],
    ['playMpv', 'Play in mpv: magnet links, and videos Safari can’t play'],
  ];
  let feeds = []; // RSS/Atom feeds found on this page: [{ url, name }].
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
    const sig = MENU_LIST.map(([k]) => (settings[k] ? 1 : 0)).join('') + feeds.length;
    if (sig === menuSig) return;
    menuSig = sig;
    try {
      for (const id of menuIds) if (id != null) unreg?.call(gm, id);
      menuIds = MENU_LIST.map(([k, label]) =>
        reg.call(gm, `${settings[k] ? '✓' : '○'}  ${label}`, () => {
          toggle(k, MENU_LIST.find((m) => m[0] === k)[1]);
          buildMenu();
        }),
      );
      if (settings.drawPage) menuIds.push(reg.call(gm, '✏️  Draw on this page (⌥D)', () => drawOnPage()));
      if (settings.feeds && feeds.length) {
        menuIds.push(reg.call(gm, `📡  ${feeds.length} feed${feeds.length > 1 ? 's' : ''} on this page…`, () => showFeeds()));
      }
    } catch {
      /* Menu not offered. */
    }
  }
  const queueMenu = () => {
    if (!menuTimer) menuTimer = setTimeout(buildMenu, 0);
  };
  buildMenu();

  // ---- De-AMP: AMP copies → the real page ----

  const LOOP = 'little-helpers:deamp';
  function leaveAmp(target) {
    try {
      const u = new URL(target, location.href);
      if (!/^https?:$/.test(u.protocol) || u.href === location.href) return;
      if (sessionStorage.getItem(LOOP) === u.href) return; // We already sent you there once and came back.
      sessionStorage.setItem(LOOP, u.href);
      location.replace(u.href);
    } catch {
      /* Bad URL. */
    }
  }

  if (settings.deAmp) {
    // Google's AMP viewer: google.com/amp/s/example.com/page → https://example.com/page
    const g = location.pathname.match(/^\/amp\/(s\/)?(.+)$/);
    if (/^(www\.)?google\.[a-z.]+$/.test(location.hostname) && g) leaveAmp(`${g[1] ? 'https' : 'http'}://${decodeURIComponent(g[2])}`);
    // An AMP page that names its normal version.
    document.addEventListener('DOMContentLoaded', () => {
      if (!settings.deAmp) return;
      const html = document.documentElement;
      if (!(html.hasAttribute('amp') || html.hasAttribute('⚡'))) return;
      const canon = document.querySelector('link[rel="canonical"]')?.href;
      if (canon && new URL(canon).href !== location.href) leaveAmp(canon);
    });
  }

  // ---- Video speed keys ----

  const STEP = 0.25;
  const SPEED_KEY = 'little-helpers:speed';
  let label = null;
  let labelTimer = 0;

  function flash(text, video) {
    if (!document.body) return;
    if (!label) {
      label = document.createElement('div');
      label.style.cssText =
        'position:fixed;z-index:2147483647;padding:6px 10px;border-radius:8px;background:rgba(0,0,0,.75);color:#fff;font:600 14px/1 system-ui,sans-serif;pointer-events:none;transition:opacity .2s;';
    }
    const r = video?.getBoundingClientRect();
    const top = r && r.height > 40 ? Math.max(8, r.top + 12) : 16;
    const left = r && r.width > 80 ? Math.max(8, r.left + 12) : 16;
    label.style.top = `${top}px`;
    label.style.left = `${left}px`;
    label.textContent = text;
    label.style.opacity = '1';
    (document.fullscreenElement || document.body).append(label);
    clearTimeout(labelTimer);
    labelTimer = setTimeout(() => (label.style.opacity = '0'), 900);
  }

  /** Every <video>, including ones inside players' open shadow roots (Reddit's player keeps it there). */
  function allVideos() {
    const out = [...document.querySelectorAll('video')];
    const walk = (root) => {
      for (const el of root.querySelectorAll('*')) {
        if (el.shadowRoot) {
          out.push(...el.shadowRoot.querySelectorAll('video'));
          walk(el.shadowRoot);
        }
      }
    };
    walk(document);
    return out;
  }

  /** The video you're most likely watching: playing and largest on screen. */
  function currentVideo() {
    let best = null;
    let bestScore = 0;
    for (const v of allVideos()) {
      const r = v.getBoundingClientRect();
      const area = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
      const score = area * (v.paused ? 1 : 4);
      if (score > bestScore) {
        best = v;
        bestScore = score;
      }
    }
    return best;
  }

  function savedSpeed() {
    try {
      return Number(localStorage.getItem(SPEED_KEY)) || 1;
    } catch {
      return 1;
    }
  }

  function setSpeed(v, rate) {
    rate = Math.min(16, Math.max(0.25, Math.round(rate * 100) / 100));
    v.playbackRate = rate;
    v.dataset.lhRate = String(rate);
    if (settings.rememberSpeed) {
      try {
        localStorage.setItem(SPEED_KEY, String(rate));
      } catch {
        /* Blocked. */
      }
    }
    flash(`${rate}×`, v);
  }

  document.addEventListener(
    'keydown',
    (e) => {
      if (!settings.speedKeys || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const t = e.target;
      if (t?.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="combobox"]')) return;
      const k = e.key.toLowerCase();
      if (!['s', 'd', 'r', 'z', 'x', 'p'].includes(k)) return;
      if (k === 'p' && !settings.pipSwitch && !settings.pipScroll) return;
      const v = currentVideo();
      if (!v) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (k === 'p') {
        if (inPiP(v)) leavePiP(v);
        else enterPiP(v);
        pipOurs = null; // You chose this one: auto-PiP leaves it alone.
        return;
      }
      if (k === 's') setSpeed(v, v.playbackRate - STEP);
      else if (k === 'd') setSpeed(v, v.playbackRate + STEP);
      else if (k === 'r') setSpeed(v, v.playbackRate === 1 ? savedSpeed() : 1);
      else {
        v.currentTime = Math.max(0, v.currentTime + (k === 'x' ? 10 : -10));
        flash(k === 'x' ? '+10 s' : '−10 s', v);
      }
    },
    true,
  );

  // Remembered speed: apply to new videos on this site, and keep it if the site resets it on its own.
  document.addEventListener(
    'playing',
    (e) => {
      const v = e.target;
      if (!(v instanceof HTMLVideoElement) || !settings.speedKeys || !settings.rememberSpeed) return;
      const want = Number(v.dataset.lhRate) || savedSpeed();
      if (want !== 1 && Math.abs(v.playbackRate - want) > 0.01) {
        v.playbackRate = want;
        v.dataset.lhRate = String(want);
      }
    },
    true,
  );
  // ---- Picture-in-picture for any video ----
  // Only PiP this script opened is closed by it; PiP you opened yourself stays yours.

  const isYouTube = /(^|\.)youtube\.com$/.test(location.hostname); // JustTube handles scroll-PiP there.
  let pipOurs = null; // The video we put into PiP.
  let watched = null; // The video you're watching (playing, big, with sound or after you used the page).

  function inPiP(v) {
    return !!v && (v.webkitPresentationMode === 'picture-in-picture' || document.pictureInPictureElement === v);
  }

  function enterPiP(v) {
    try {
      if (v.disablePictureInPicture) v.disablePictureInPicture = false;
      if (typeof v.webkitSetPresentationMode === 'function') {
        v.webkitSetPresentationMode('picture-in-picture');
        return true;
      }
      if (typeof v.requestPictureInPicture === 'function') {
        v.requestPictureInPicture().catch(() => {});
        return true;
      }
    } catch {
      /* Refused. */
    }
    return false;
  }

  function leavePiP(v) {
    try {
      if (typeof v.webkitSetPresentationMode === 'function' && v.webkitPresentationMode === 'picture-in-picture') v.webkitSetPresentationMode('inline');
      else if (document.pictureInPictureElement === v) document.exitPictureInPicture().catch(() => {});
    } catch {
      /* Already inline. */
    }
  }

  /** A video you're actually watching: playing, big enough, and not a muted autoplay preview before you touched the page. */
  function findWatched(withSound = false) {
    const touched = !navigator.userActivation || navigator.userActivation.hasBeenActive;
    let best = null;
    let bestArea = 0;
    for (const v of allVideos()) {
      if (v.paused || v.ended || v.readyState <= 2) continue;
      if ((v.muted || v.volume === 0) && (withSound || !touched)) continue; // Feeds autoplay muted previews: skip those.
      const r = v.getBoundingClientRect();
      if (r.width < 200 || r.height < 120) continue;
      if (r.width * r.height > bestArea) {
        best = v;
        bestArea = r.width * r.height;
      }
    }
    return best;
  }

  // Sleep detection (from the Auto PiP script): Date.now() keeps counting while the Mac sleeps,
  // performance.now() doesn't. After waking, don't pop anything out, and keep a video we popped out paused.
  const startWall = Date.now();
  const startMono = performance.now();
  const slept = () => Date.now() - startWall - (performance.now() - startMono);
  let lastSlept = slept();
  let ignoreUntil = 0;

  function onSwitch() {
    if (!settings.pipSwitch) return;
    const s2 = slept();
    if (s2 - lastSlept > 3000) {
      lastSlept = s2;
      ignoreUntil = Date.now() + 3000;
      if (pipOurs && inPiP(pipOurs)) {
        pipOurs.pause();
        leavePiP(pipOurs);
      }
      pipOurs = null;
      return;
    }
    lastSlept = s2;
    if (Date.now() < ignoreUntil) return;
    if (document.hidden || !document.hasFocus()) {
      const v = findWatched();
      if (v && !inPiP(v) && enterPiP(v)) pipOurs = v;
    } else if (pipOurs && inPiP(pipOurs) && (!settings.pipScroll || onScreen(pipOurs))) {
      leavePiP(pipOurs);
      pipOurs = null;
    }
  }
  document.addEventListener('visibilitychange', onSwitch);
  window.addEventListener('blur', onSwitch);
  window.addEventListener('focus', onSwitch);

  function shown(v) {
    const r = v.getBoundingClientRect();
    if (!r.width || !r.height) return 0;
    const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    return (w * h) / (r.width * r.height);
  }
  /** At least 10% of the video is in the window. */
  const onScreen = (v) => shown(v) >= 0.1;

  // Many sites (Reddit's feed, for one) pause a video as it scrolls out of view. A pause during a scroll,
  // with the video mostly gone, is the site's doing, not yours: float it in PiP and keep it playing.
  let lastScrollAt = 0;
  function watch(v) {
    watched = v;
    if (!v || v.dataset.lhWatched) return;
    v.dataset.lhWatched = '1';
    let resumes = 0;
    v.addEventListener('pause', () => {
      if (!settings.pipScroll || watched !== v) return;
      // Already floating and the site paused it again while it's off screen: resume, a few times at most.
      if (inPiP(v)) {
        if (pipOurs === v && !onScreen(v) && Date.now() - lastScrollAt < 3000 && resumes++ < 3) setTimeout(() => v.play().catch(() => {}), 50);
        return;
      }
      if (Date.now() - lastScrollAt > 1200 || shown(v) > 0.6) return;
      if (enterPiP(v)) {
        pipOurs = v;
        resumes = 0;
        v.play().catch(() => {});
      }
    });
  }

  // Scroll away: checked at most every 300 ms while scrolling, and only for a video you were watching.
  let scrollTimer = 0;
  function onScroll() {
    if (!settings.pipScroll || isYouTube || scrollTimer) return;
    // First movement of a scroll: the video is still on screen, so note it now (a fast flick can take it off within 300 ms).
    lastScrollAt = Date.now();
    if (!watched || !watched.isConnected) watch(findWatched(true));
    scrollTimer = setTimeout(() => {
      scrollTimer = 0;
      if (document.hidden) return;
      if (watched && (!watched.isConnected || watched.ended || (watched.paused && pipOurs !== watched && onScreen(watched)))) watched = null;
      const visible = watched && onScreen(watched);
      if (!watched || visible) {
        const v = findWatched(true); // With sound: you chose to watch it.
        if (v && onScreen(v)) watch(v);
      }
      if (watched && !onScreen(watched) && !inPiP(watched) && !(watched.muted || watched.volume === 0)) {
        if (enterPiP(watched)) pipOurs = watched;
      } else if (pipOurs && inPiP(pipOurs) && onScreen(pipOurs)) {
        leavePiP(pipOurs);
        pipOurs = null;
      }
    }, 300);
  }
  window.addEventListener('scroll', onScroll, { passive: true, capture: true });
  // ---- Hover zoom ----
  // Rest the pointer on an image (or a link to one) and the full-size version appears, only when it's
  // noticeably bigger than what's shown. Moving away, scrolling, a click or Esc closes it.

  const IMG_LINK = /\.(jpe?g|png|gif|webp|avif)(\?|#|$)/i;
  let zoomBox = null;
  let zoomTimer = 0;
  let zoomFor = null;

  /** The best full-size address for an image or image link, or '' when there's nothing bigger. */
  function fullSource(el) {
    const img = el.tagName === 'IMG' ? el : el.querySelector?.('img');
    const link = el.closest?.('a[href]');
    const candidates = [];
    if (link && IMG_LINK.test(link.href)) candidates.push({ url: link.href, w: Infinity });
    if (img) {
      for (const part of (img.srcset || '').split(',')) {
        const [url, size] = part.trim().split(/\s+/);
        if (!url) continue;
        // "800w" is pixels; "2x" is a multiple of the shown size.
        const w = /x$/.test(size || '') ? parseFloat(size) * (img.naturalWidth || img.width) : parseInt(size, 10) || 0;
        candidates.push({ url: new URL(url, location.href).href, w });
      }
      const src = img.currentSrc || img.src;
      // Reddit: preview.redd.it/<name>?width=… is a scaled copy of i.redd.it/<name>.
      const m = src && src.match(/^https:\/\/(?:preview|external-preview)\.redd\.it\/([^?]+)/);
      if (m && src.includes('preview.redd.it')) candidates.push({ url: `https://i.redd.it/${m[1].replace(/^.*-/, '')}`, w: Infinity, guess: true });
      // Wikipedia/Wikimedia: …/thumb/a/ab/Name.jpg/250px-Name.jpg is a scaled copy of …/a/ab/Name.jpg.
      const wm = src && src.match(/^(https:\/\/upload\.wikimedia\.org\/.+?)\/thumb(\/.+?)\/[^/]+$/);
      if (wm && !/\.svg$/i.test(wm[2])) candidates.push({ url: wm[1] + wm[2], w: Infinity, guess: true });
      if (src) candidates.push({ url: src, w: img.naturalWidth || 0 });
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => b.w - a.w);
    const best = candidates[0];
    const shownW = (img || el).getBoundingClientRect().width;
    if (best.w !== Infinity && best.w < shownW * 1.3) return null; // Already about full size.
    return { url: best.url, fallback: candidates.find((c) => !c.guess && c !== best)?.url || (img && (img.currentSrc || img.src)) };
  }

  function hideZoom() {
    clearTimeout(zoomTimer);
    zoomFor = null;
    if (zoomBox) zoomBox.hidden = true;
  }

  function showZoom(el, src, x, y) {
    if (!zoomBox) {
      zoomBox = document.createElement('div');
      zoomBox.style.cssText =
        'position:fixed;z-index:2147483646;pointer-events:none;padding:4px;border-radius:12px;background:rgba(20,20,20,.92);box-shadow:0 12px 40px rgba(0,0,0,.45);';
      const im = document.createElement('img');
      im.style.cssText = 'display:block;max-width:calc(100vw - 48px);max-height:calc(100vh - 48px);border-radius:9px;object-fit:contain;';
      zoomBox.append(im);
    }
    const im = zoomBox.firstChild;
    im.onerror = () => {
      if (src.fallback && im.src !== src.fallback) im.src = src.fallback;
      else hideZoom();
    };
    im.onload = () => {
      if (zoomFor !== el) return;
      if (im.naturalWidth < 40) return hideZoom();
      zoomBox.hidden = false;
      place(x, y);
    };
    zoomBox.hidden = true;
    (document.fullscreenElement || document.body).append(zoomBox);
    im.src = src.url;
  }

  /** Beside the pointer, on whichever side has more room; centred vertically on it. */
  function place(x, y) {
    if (!zoomBox || zoomBox.hidden) return;
    const w = zoomBox.offsetWidth;
    const h = zoomBox.offsetHeight;
    const left = x > innerWidth / 2 ? Math.max(8, x - w - 24) : Math.min(innerWidth - w - 8, x + 24);
    zoomBox.style.left = `${left}px`;
    zoomBox.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, y - h / 2))}px`;
  }

  document.addEventListener(
    'mouseover',
    (e) => {
      if (!settings.hoverZoom) return;
      const el = e.target.closest?.('img, a[href]');
      if (!el || el === zoomFor) return;
      if (el.tagName === 'A' && !IMG_LINK.test(el.href) && !el.querySelector('img')) return;
      hideZoom();
      zoomFor = el;
      const { clientX: x, clientY: y } = e;
      zoomTimer = setTimeout(() => {
        if (zoomFor !== el) return;
        const src = fullSource(el);
        if (src) showZoom(el, src, x, y);
      }, 450);
    },
    true,
  );
  document.addEventListener('mousemove', (e) => place(e.clientX, e.clientY), { passive: true, capture: true });
  document.addEventListener(
    'mouseout',
    (e) => {
      if (zoomFor && !zoomFor.contains(e.relatedTarget)) hideZoom();
    },
    true,
  );
  window.addEventListener('scroll', hideZoom, { passive: true, capture: true });
  document.addEventListener('mousedown', hideZoom, true);
  document.addEventListener('keydown', (e) => e.key === 'Escape' && hideZoom(), true);
  // ---- Independent wikis instead of Fandom, Fextralife and Neoseeker ----
  // The list of wikis is Indie Wiki Buddy's (MIT, github.com/KevinPayravi/indie-wiki-buddy), fetched once a
  // week and kept in wBlock's storage. Add ?lh_stay=1 to a wiki address to stay on the original.

  const WIKI_HOSTS = /(^|\.)(fandom\.com|fextralife\.com|neoseeker\.com)$/;
  const WIKI_DATA = 'https://raw.githubusercontent.com/KevinPayravi/indie-wiki-buddy/main/data/data.json';

  function fetchText(url) {
    return new Promise((resolve) => {
      try {
        const req = globalThis.GM?.xmlHttpRequest || (typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : null);
        if (!req) return resolve('');
        const r = req({
          method: 'GET',
          url,
          timeout: 20000,
          onload: (res) => resolve(res.status === 200 ? res.responseText : ''),
          onerror: () => resolve(''),
          ontimeout: () => resolve(''),
        });
        if (r && typeof r.then === 'function') r.then((res) => resolve(res?.status === 200 ? res.responseText : ''), () => resolve(''));
      } catch {
        resolve('');
      }
    });
  }

  /** [[origin site (host + path prefix), its content path, destination URL + content path, origin main page, destination main page]] */
  async function wikiList() {
    let cached = null;
    try {
      cached = JSON.parse((await GM.getValue('indieWikis')) || 'null');
    } catch {
      /* None yet. */
    }
    if (cached && cached.v === 1 && Date.now() - cached.at < 7 * 864e5) return cached.list;
    const text = await fetchText(WIKI_DATA);
    try {
      const list = [];
      for (const site of JSON.parse(text).sites) {
        const to = `https://${site.destination_base_url}${site.destination_content_path}`;
        for (const o of site.origins || []) {
          list.push([o.origin_base_url.toLowerCase(), o.origin_content_path, to, o.origin_main_page || '', site.destination_main_page || '']);
        }
      }
      if (list.length) {
        GM.setValue('indieWikis', JSON.stringify({ v: 1, at: Date.now(), list }));
        return list;
      }
    } catch {
      /* Fetch failed: use what we had. */
    }
    return cached && cached.v === 1 ? cached.list : [];
  }

  /** Where this wiki page lives on the independent wiki, or null. */
  function indieTarget(list) {
    const host = location.hostname.toLowerCase();
    const path = location.pathname;
    for (const [base, contentPath, to, fromMain, toMain] of list) {
      const slash = base.indexOf('/');
      const baseHost = slash === -1 ? base : base.slice(0, slash);
      const prefix = slash === -1 ? '' : base.slice(slash); // e.g. "/ca" for a language edition.
      if (host !== baseHost) continue;
      const full = prefix + contentPath;
      if (path.toLowerCase().startsWith(full.toLowerCase())) {
        const article = path.slice(full.length);
        return !article || article === fromMain ? to + toMain : to + article + location.hash;
      }
      if (path === '/' + prefix.replace(/^\//, '') || path === prefix + '/' || (path === '/' && !prefix)) return to + toMain;
    }
    return null;
  }

  if (settings.indieWikis && window.top === window && WIKI_HOSTS.test(location.hostname) && !new URLSearchParams(location.search).has('lh_stay')) {
    wikiList().then((list) => {
      const target = settings.indieWikis && indieTarget(list);
      if (target) location.replace(target);
    });
  }

  // ---- Reject cookie pop-ups ----
  // Clicks "Reject all" in the common consent tools (OneTrust, Cookiebot, Didomi, Quantcast, Usercentrics,
  // Sourcepoint, Google's own…), once per page, for up to 20 s after it loads. Hidden banners still get the
  // click, so wBlock's Cookie Notices list can hide them while this says no.

  const REJECT = [
    '#onetrust-reject-all-handler',
    '#CybotCookiebotDialogBodyButtonDecline',
    '#CybotCookiebotDialogBodyLevelButtonLevelOptinDeclineAll',
    '#didomi-notice-disagree-button',
    '.qc-cmp2-summary-buttons button[mode="secondary"]',
    '[data-testid="uc-deny-all-button"]',
    '.sp_choice_type_13',
    '.fc-cta-do-not-consent',
    '#truste-consent-required',
    '.cmplz-btn.cmplz-deny',
    '.osano-cm-denyAll',
    '.cky-btn-reject',
    '.iubenda-cs-reject-btn',
    '.cm-btn-decline',
    '[data-tid="banner-decline"]',
    '#cookiescript_reject',
    '.cmpboxbtnno',
    '#W0wltc', // Google search's own "Reject all".
  ];
  let rejected = false;
  let rejectTimer = 0;
  function tryReject() {
    rejectTimer = 0;
    if (rejected || !settings.cookieReject) return;
    const roots = [document];
    const uc = document.getElementById('usercentrics-root') || document.getElementById('usercentrics-cmp-ui');
    if (uc?.shadowRoot) roots.push(uc.shadowRoot);
    for (const root of roots) {
      for (const sel of REJECT) {
        const b = root.querySelector(sel);
        if (b && !b.disabled) {
          rejected = true;
          b.click();
          return;
        }
      }
    }
    // Google's and YouTube's consent pages.
    if (/^consent\.(google|youtube)\./.test(location.hostname)) {
      const b = [...document.querySelectorAll('button, input[type=submit]')].find((x) => /^reject all$/i.test((x.getAttribute('aria-label') || x.value || x.textContent || '').trim()));
      if (b) {
        rejected = true;
        b.click();
      }
    }
  }
  if (settings.cookieReject) {
    const obs = new MutationObserver(() => {
      if (!rejectTimer && !rejected) rejectTimer = setTimeout(tryReject, 400);
    });
    const start = () => {
      tryReject();
      if (rejected) return;
      obs.observe(document.documentElement, { childList: true, subtree: true });
      setTimeout(() => obs.disconnect(), 20000);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
  }

  // ---- RSS feeds on this page ----
  // The page's own feed links, plus the feeds YouTube channels, subreddits and GitHub repositories have.

  function findFeeds() {
    const out = new Map();
    const add = (url, name) => {
      try {
        const u = new URL(url, location.href).href;
        if (!out.has(u)) out.set(u, name);
      } catch {
        /* Bad URL. */
      }
    };
    for (const l of document.querySelectorAll('link[rel~="alternate"][href]')) {
      const type = (l.type || '').toLowerCase();
      if (/(rss|atom)\+xml|feed\+json/.test(type)) add(l.href, l.title || (type.includes('atom') ? 'Atom feed' : 'RSS feed'));
    }
    const h = location.hostname;
    const path = location.pathname.split('/').filter(Boolean);
    if (/(^|\.)youtube\.com$/.test(h)) {
      const id = document.querySelector('meta[itemprop="channelId"], meta[itemprop="identifier"]')?.content || (path[0] === 'channel' ? path[1] : '');
      if (/^UC[\w-]{20,}$/.test(id || '')) add(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, 'Channel videos');
    }
    if (/(^|\.)reddit\.com$/.test(h) && ['r', 'user', 'u'].includes(path[0]) && path[1]) {
      add(`https://www.reddit.com/${path[0] === 'u' ? 'user' : path[0]}/${path[1]}/.rss`, `${path[0] === 'r' ? 'r/' : 'u/'}${path[1]}`);
    }
    if (h === 'github.com' && path.length >= 2 && !['settings', 'orgs', 'marketplace', 'features', 'topics', 'search'].includes(path[0])) {
      const repo = `https://github.com/${path[0]}/${path[1]}`;
      add(`${repo}/releases.atom`, 'Releases');
      add(`${repo}/commits.atom`, 'Commits');
      add(`${repo}/tags.atom`, 'Tags');
    }
    return [...out].map(([url, name]) => ({ url, name }));
  }

  let feedsHref = '';
  function updateFeeds() {
    if (!settings.feeds || window.top !== window || document.hidden || feedsHref === location.href) return;
    feedsHref = location.href;
    const next = findFeeds();
    if (next.map((f) => f.url).join() === feeds.map((f) => f.url).join()) return;
    feeds = next;
    menuSig = ''; // The menu shows the count.
    queueMenu();
    renderFeedButton();
  }
  if (window.top === window) {
    document.addEventListener('DOMContentLoaded', () => setTimeout(updateFeeds, 800), { once: true });
    setInterval(() => {
      updateFeeds(); // Pages that change address without loading (YouTube, Reddit, GitHub).
      if (feeds.length && feedHost && !feedHost.isConnected) renderFeedButton(); // The site rebuilt the page.
    }, 2000);
  }

  // Floating RSS button: bottom left, only on pages with feeds. Faint until you point at it, then shows the count.
  // Its own shadow root keeps site styles out. "Hide on this site" remembers per site.
  const FEED_HIDE = 'little-helpers:feeds-hidden';
  const siteHidesFeeds = () => {
    try {
      return localStorage.getItem(FEED_HIDE) === '1';
    } catch {
      return false;
    }
  };
  const RSS_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="18" r="2.2" fill="currentColor"/><path d="M4 10.5a9.5 9.5 0 0 1 9.5 9.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M4 4a16 16 0 0 1 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';
  const FEED_CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.b, .p { --bg: rgba(255, 255, 255, .9); --fg: #1d1d1f; --sub: #6e6e73; --line: rgba(0, 0, 0, .08); --chip: rgba(0, 0, 0, .06); --chip-h: rgba(0, 0, 0, .1);
  font: 500 12.5px/1.35 -apple-system, BlinkMacSystemFont, system-ui, sans-serif; color: var(--fg); background: var(--bg);
  -webkit-backdrop-filter: blur(18px) saturate(1.7); backdrop-filter: blur(18px) saturate(1.7);
  border: 1px solid var(--line); box-shadow: 0 8px 28px rgba(0, 0, 0, .14), 0 1px 2px rgba(0, 0, 0, .06); }
@media (prefers-color-scheme: dark) {
  .b, .p { --bg: rgba(30, 30, 32, .9); --fg: #f5f5f7; --sub: #a1a1a6; --line: rgba(255, 255, 255, .1); --chip: rgba(255, 255, 255, .1); --chip-h: rgba(255, 255, 255, .16); }
}
.b { position: fixed; left: 16px; bottom: 16px; z-index: 2147483000; display: flex; align-items: center; height: 34px; padding: 0 9px;
  border-radius: 17px; cursor: pointer; opacity: .5; transition: opacity .2s, transform .2s; }
.b:hover, .b:focus-visible, .b.open { opacity: 1; }
.b:active { transform: scale(.96); }
.b:focus-visible { outline: 2px solid #ff8a3d; outline-offset: 2px; }
.b svg { width: 16px; height: 16px; color: #ff8a3d; flex: none; }
.n { max-width: 0; overflow: hidden; white-space: nowrap; transition: max-width .25s ease, margin .25s ease; }
.b:hover .n, .b:focus-visible .n, .b.open .n { max-width: 120px; margin-left: 7px; }
.p { position: fixed; left: 16px; bottom: 58px; z-index: 2147483001; width: min(380px, calc(100vw - 32px)); max-height: min(60vh, 420px);
  overflow: auto; padding: 6px; border-radius: 16px; animation: up .16s ease-out; }
@keyframes up { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
.p[hidden] { display: none; }
.h { display: flex; align-items: center; gap: 7px; padding: 8px 10px 6px; font-weight: 600; font-size: 13px; }
.h svg { width: 14px; height: 14px; color: #ff8a3d; }
.r { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 10px; }
.r:hover { background: var(--chip); }
.t { flex: 1; min-width: 0; }
.u { color: var(--sub); font-size: 11.5px; font-weight: 400; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
button.a { border: 0; border-radius: 8px; padding: 5px 10px; background: var(--chip); color: var(--fg); font: inherit; cursor: pointer; }
button.a:hover { background: var(--chip-h); }
.f { display: flex; justify-content: flex-end; padding: 4px 10px 6px; border-top: 1px solid var(--line); margin-top: 4px; }
button.x { border: 0; background: none; color: var(--sub); font: 400 11.5px/1.6 -apple-system, system-ui, sans-serif; cursor: pointer; padding: 2px 0; }
button.x:hover { color: var(--fg); text-decoration: underline; }
`;
  let feedHost = null;
  let feedBtn = null;
  let feedPanel = null;

  function renderFeedButton() {
    const want = settings.feeds && window.top === window && feeds.length > 0 && !siteHidesFeeds() && document.body;
    if (!want) {
      feedHost?.remove();
      feedHost = feedBtn = feedPanel = null;
      return;
    }
    if (!feedHost || !feedHost.isConnected) {
      feedHost = document.createElement('div');
      feedHost.id = 'little-helpers-feeds';
      const root = feedHost.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = FEED_CSS;
      feedBtn = document.createElement('button');
      feedBtn.type = 'button';
      feedBtn.className = 'b';
      feedBtn.innerHTML = `${RSS_ICON}<span class="n"></span>`;
      feedBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        showFeeds();
      });
      feedPanel = document.createElement('div');
      feedPanel.className = 'p';
      feedPanel.hidden = true;
      feedPanel.setAttribute('role', 'dialog');
      feedPanel.addEventListener('mousedown', (e) => e.stopPropagation());
      root.append(style, feedBtn, feedPanel);
      document.body.append(feedHost);
    }
    const text = `${feeds.length} feed${feeds.length > 1 ? 's' : ''}`;
    const n = feedBtn.querySelector('.n');
    if (n.textContent !== text) n.textContent = text;
    feedBtn.title = `RSS: ${text} on this page`;
    feedBtn.setAttribute('aria-label', feedBtn.title);
  }

  function closeFeeds() {
    if (!feedPanel || feedPanel.hidden) return;
    feedPanel.hidden = true;
    feedBtn?.classList.remove('open');
  }

  function showFeeds() {
    renderFeedButton();
    if (!feedPanel) return;
    if (!feedPanel.hidden) return closeFeeds();
    const el = (tag, cls, text) => {
      const e = document.createElement(tag);
      if (cls) e.className = cls;
      if (text != null) e.textContent = text;
      return e;
    };
    const head = el('div', 'h');
    head.innerHTML = RSS_ICON;
    head.append(el('span', '', 'Feeds on this page'));
    const rows = feeds.map((f) => {
      const row = el('div', 'r');
      const t = el('div', 't');
      t.append(el('div', '', f.name), el('div', 'u', f.url));
      const copy = el('button', 'a', 'Copy');
      copy.type = 'button';
      copy.addEventListener('click', () => {
        navigator.clipboard?.writeText(f.url).then(
          () => {
            copy.textContent = 'Copied';
            setTimeout(() => (copy.textContent = 'Copy'), 1500);
          },
          () => {},
        );
      });
      const open = el('button', 'a', 'Open');
      open.type = 'button';
      open.addEventListener('click', () => window.open(f.url, '_blank', 'noopener'));
      row.append(t, copy, open);
      return row;
    });
    const foot = el('div', 'f');
    const hide = el('button', 'x', 'Hide on this site');
    hide.type = 'button';
    hide.addEventListener('click', () => {
      try {
        localStorage.setItem(FEED_HIDE, '1');
      } catch {
        /* Storage blocked. */
      }
      renderFeedButton();
    });
    foot.append(hide);
    feedPanel.replaceChildren(head, ...rows, foot);
    feedPanel.hidden = false;
    feedBtn.classList.add('open');
  }
  document.addEventListener('mousedown', closeFeeds, true);
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeFeeds(), true);
  // ---- Times in your time zone ----
  // "3 pm EST", "10:30 PT", "14:00 UTC", "9am GMT+1": dotted underline, point at it to see your own time.
  // Assumes today's date, so the day shown is only a guide. Times already in your zone are left alone.
  const ZONES = { UTC: 0, GMT: 0, BST: 60, IST: 330, CET: 60, CEST: 120, EET: 120, EEST: 180, WET: 0, WEST: 60, MSK: 180, PKT: 300, SGT: 480, HKT: 480, JST: 540, KST: 540, AEST: 600, AEDT: 660, ACST: 570, AWST: 480, NZST: 720, NZDT: 780, EST: -300, EDT: -240, CST: -360, CDT: -300, MST: -420, MDT: -360, PST: -480, PDT: -420, AKST: -540, HST: -600, ET: 'America/New_York', CT: 'America/Chicago', MT: 'America/Denver', PT: 'America/Los_Angeles' };
  const TIME_RE = new RegExp(String.raw`\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)?\s*\(?(` + Object.keys(ZONES).join('|') + String.raw`)\)?(?:\s*([+-])\s*(\d{1,2})(?::?(\d{2}))?)?(?![\w])`, 'g');
  function zoneOffset(z, at) { // minutes ahead of UTC, now (summer time included for ET, PT…)
    const v = ZONES[z];
    if (typeof v === 'number') return v;
    const f = (tz) => new Date(at.toLocaleString('en-US', { timeZone: tz }));
    return Math.round((f(v) - f('UTC')) / 60000);
  }
  function asLocal(m, now = new Date()) {
    const [, h0, mi = '00', ap, z, sign, oh, om] = m;
    let h = +h0;
    if (!ap && !/:\d{2}/.test(m[0])) return null; // "5 PT" or "2.10 PT" could be anything: needs am/pm or hh:mm
    if (h > 23 || +mi > 59 || (ap && (h < 1 || h > 12))) return null;
    if (ap) h = (h % 12) + (/^p/i.test(ap) ? 12 : 0);
    let off = zoneOffset(z.toUpperCase(), now);
    if (sign && /^(UTC|GMT)$/i.test(z)) off = (sign === '-' ? -1 : 1) * (+oh * 60 + +(om || 0));
    if (off === -now.getTimezoneOffset()) return null; // already your time
    const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), h, +mi) - off * 60000);
    const dd = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 864e5);
    return `${t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} your time${dd > 0 ? ' (the next day)' : dd < 0 ? ' (the day before)' : ''}`;
  }
  // The page is never edited (sites like Gmail or GitHub break when their text changes under them):
  // Safari draws the underline from a list of ranges (CSS highlights), and a small label follows the pointer.
  const timesDone = new WeakSet();
  const timeHits = typeof Highlight === 'function' && CSS.highlights ? new Highlight() : null;
  function markTimes(root) {
    if (!settings.localTimes || !root || !timeHits) return;
    const skip = 'script,style,textarea,input,code,pre,[contenteditable]';
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (timesDone.has(n) || !/\d/.test(n.data) || n.parentElement?.closest(skip) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
    let seen = 0;
    for (let n = walk.nextNode(); n && seen < 5000; n = walk.nextNode(), seen++) {
      timesDone.add(n);
      for (const m of n.data.matchAll(TIME_RE)) {
        if (!asLocal(m)) continue;
        const r = new Range(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); timeHits.add(r);
      }
    }
  }
  function timeAt(x, y) { // the time under the pointer, if there is one
    const c = document.caretRangeFromPoint?.(x, y), n = c?.startContainer;
    if (!n || n.nodeType !== 3) return null;
    for (const m of n.data.matchAll(TIME_RE)) if (c.startOffset >= m.index && c.startOffset <= m.index + m[0].length) return asLocal(m);
    return null;
  }
  if (settings.localTimes && timeHits && window.top === window) {
    CSS.highlights.set('lh-time', timeHits);
    const css = document.createElement('style');
    css.textContent = '::highlight(lh-time){text-decoration:underline dotted;text-underline-offset:2px}';
    let tip = null, tTimer = 0, moveAt = 0;
    const later = () => { if (!tTimer) tTimer = setTimeout(() => { tTimer = 0; markTimes(document.body); }, 1200); };
    const start = () => {
      (document.head || document.documentElement).append(css);
      markTimes(document.body);
      new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
    };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
    addEventListener('mousemove', (e) => {
      if (e.timeStamp - moveAt < 120) return;
      moveAt = e.timeStamp;
      const t = timeHits.size ? timeAt(e.clientX, e.clientY) : null;
      if (!t) { tip?.remove(); return; }
      if (!tip) {
        tip = document.createElement('div');
        tip.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;background:rgba(20,20,20,.9);color:#fff;font:500 12px -apple-system,system-ui,sans-serif;padding:4px 8px;border-radius:6px;white-space:nowrap';
      }
      tip.textContent = '= ' + t;
      tip.style.left = Math.min(e.clientX + 12, innerWidth - 220) + 'px';
      tip.style.top = e.clientY + 18 + 'px';
      if (!tip.isConnected) document.documentElement.append(tip);
    }, { passive: true });
  }

  // ---- Draw on the page: ⌥D or the wBlock menu. 1–5 colour, [ ] size, ⇧ straight, Z undo, C clear, Esc done ----
  function drawOnPage() {
    if (document.getElementById('lh-draw')) return;
    const dpr = devicePixelRatio || 1, c = document.createElement('canvas'), colours = ['#ff3b30', '#ffcc00', '#34c759', '#0a84ff', '#ffffff'];
    c.id = 'lh-draw'; c.width = innerWidth * dpr; c.height = innerHeight * dpr;
    c.style.cssText = `position:fixed;inset:0;width:${innerWidth}px;height:${innerHeight}px;z-index:2147483646;cursor:crosshair;touch-action:none`;
    const x = c.getContext('2d'), strokes = [];
    let cur = null, colour = colours[0], size = 4;
    const tip = document.createElement('div');
    tip.textContent = '1–5 colour   [ ] size   ⇧ straight   Z undo   C clear   Esc done';
    tip.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;background:rgba(20,20,20,.85);color:#fff;font:500 13px -apple-system,system-ui,sans-serif;padding:8px 16px;border-radius:16px;pointer-events:none';
    const paint = () => {
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, innerWidth, innerHeight); x.lineCap = x.lineJoin = 'round';
      for (const s of cur ? [...strokes, cur] : strokes) {
        x.strokeStyle = s.c; x.lineWidth = s.w; x.beginPath();
        s.p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
        x.stroke();
      }
    };
    c.addEventListener('pointerdown', (e) => { cur = { c: colour, w: size, p: [[e.clientX, e.clientY]] }; c.setPointerCapture(e.pointerId); tip.remove(); });
    c.addEventListener('pointermove', (e) => { if (!cur) return; if (e.shiftKey) cur.p = [cur.p[0], [e.clientX, e.clientY]]; else cur.p.push([e.clientX, e.clientY]); paint(); });
    c.addEventListener('pointerup', () => { if (cur) strokes.push(cur); cur = null; paint(); });
    const keys = (e) => {
      const k = e.key.toLowerCase();
      e.stopPropagation(); e.preventDefault();
      if (k === 'escape') { c.remove(); tip.remove(); removeEventListener('keydown', keys, true); return; }
      if (colours[+k - 1]) colour = colours[+k - 1];
      else if (k === 'z') strokes.pop();
      else if (k === 'c' || k === 'backspace') strokes.length = 0;
      else if (k === ']') size = Math.min(24, size + 2);
      else if (k === '[') size = Math.max(2, size - 2);
      paint();
    };
    addEventListener('keydown', keys, true);
    document.documentElement.append(c, tip);
  }
  addEventListener('keydown', (e) => {
    if (!settings.drawPage || !e.altKey || e.metaKey || e.ctrlKey || e.code !== 'KeyD' || window.top !== window) return;
    if (e.target.closest?.('input,textarea,select,[contenteditable=""],[contenteditable="true"]')) return; // ⌥D types ∂ there
    e.preventDefault();
    drawOnPage();
  }, true);
  // ---- Play in mpv: videos Safari cannot play (mkv, some debrid and AIOStreams links) and magnet links ----
  // Hands the link to Alfred (Home's play: mpv, torrents through Torrent Play). Safari asks once whether this site may open Alfred.
  // ⌥-click a magnet link to open it the usual way.
  const toMpv = (link) => { location.href = 'alfred://runtrigger/com.parth.home/play/?argument=' + encodeURIComponent(link); };
  let mpvBar = null;
  function offerMpv(link) {
    if (!settings.playMpv || !/^https?:|^magnet:/i.test(link) || window.top !== window) return;
    mpvBar?.remove();
    mpvBar = document.createElement('div');
    mpvBar.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483647;display:flex;gap:8px;align-items:center;background:rgba(20,20,20,.92);color:#fff;font:500 13px -apple-system,system-ui,sans-serif;padding:8px 8px 8px 14px;border-radius:14px;box-shadow:0 6px 24px rgba(0,0,0,.35)';
    const say = document.createElement('span'); say.textContent = 'Safari can’t play this video';
    const go = document.createElement('button'); go.type = 'button'; go.textContent = '▶ Play in mpv';
    go.style.cssText = 'border:0;border-radius:9px;padding:6px 12px;background:#0a84ff;color:#fff;font:600 13px -apple-system,system-ui,sans-serif;cursor:pointer';
    const x = document.createElement('button'); x.type = 'button'; x.textContent = '×'; x.title = 'Hide';
    x.style.cssText = 'border:0;background:none;color:#bbb;font:18px -apple-system,system-ui,sans-serif;cursor:pointer;padding:0 6px';
    go.addEventListener('click', () => { toMpv(link); mpvBar.remove(); });
    x.addEventListener('click', () => mpvBar.remove());
    mpvBar.append(say, go, x);
    document.documentElement.append(mpvBar);
  }
  // A video or its <source> fails to load: errors do not bubble, so listen on the way down.
  addEventListener('error', (e) => {
    const t = e.target, v = t?.tagName === 'VIDEO' ? t : t?.tagName === 'SOURCE' ? t.closest('video') : null;
    if (!v) return;
    const link = v.currentSrc || v.src || t.src || v.querySelector('source')?.src || '';
    if (link && !link.startsWith('blob:') && (!v.error || v.error.code === 4 || v.error.code === 3 || t.tagName === 'SOURCE')) offerMpv(link);
  }, true);
  addEventListener('click', (e) => {
    if (!settings.playMpv || e.button !== 0 || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const a = e.target.closest?.('a[href^="magnet:"]');
    if (!a) return;
    e.preventDefault(); e.stopPropagation();
    toMpv(a.href);
  }, true);
})();
