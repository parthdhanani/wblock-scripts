// ==UserScript==
// @name         Little Helpers for wBlock
// @namespace    local.parth.little-helpers
// @version      1.3.0
// @description  Small fixes on every site: hover zoom (rest on an image to see it full size), picture-in-picture for any video (when you switch tab/app, when you scroll it away, or P), video speed keys (S slower, D faster, R reset, Z/X back/forward 10 s), and De-AMP. Finds videos inside players' shadow DOM (Reddit and others). Turn each on or off from the wBlock toolbar menu.
// @match        *://*/*
// @run-at       document-start
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM_registerMenuCommand
// @grant        GM.registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        GM.unregisterMenuCommand
// ==/UserScript==
(() => {
  'use strict';

  const DEFAULTS = { deAmp: true, speedKeys: true, rememberSpeed: true, pipSwitch: true, pipScroll: true, hoverZoom: true };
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
  ];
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
          toggle(k, MENU_LIST.find((m) => m[0] === k)[1]);
          buildMenu();
        }),
      );
      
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
})();
