// ==UserScript==
// @name         Peek (Arc-style shift+click preview)
// @description  Shift+click a link: floating preview over the page. Sites that forbid previews open in a small floating window. Click outside or Esc to close.
// @match        *://*/*
// @run-at       document-start
// @grant        GM.xmlHttpRequest
// @grant        GM.getValue
// @grant        GM.setValue
// @connect      *
// ==/UserScript==
(function () {
  'use strict';
  // GM is a local variable in some managers (Userscripts app) and window.GM in others (wBlock).
  const G = (typeof GM !== 'undefined' && GM) || window.GM || null;
  const FRAME = 'peek-frame', HOST_ID = '__peek_host__';
  const inPeek = window !== window.top && window.name === FRAME;
  const inPeekWindow = window === window.top && window.name === 'peek-window' && !!window.opener;
  if (inPeekWindow) {
    window.addEventListener('keydown', e => { if (e.key === 'Escape') window.close(); }, true);
  }

  // ---- Running INSIDE the peek iframe: Esc closes, shift+click navigates in place ----
  if (inPeek) {
    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') parent.postMessage({ peek: 'close' }, '*');
    }, true);
  }
  if (window !== window.top && !inPeek) return; // ignore other iframes

  const FILE_EXT = /\.(zip|rar|7z|tar|gz|tgz|iso|dmg|pkg|exe|msi|apk|torrent|nzb|mkv|mp4|avi|mov|m4v|mp3|flac|epub|csv|xlsx?|docx?|pptx?)$/i;
  // Find the link under the click, looking through shadow DOM (Reddit, YouTube etc).
  function linkFrom(e) {
    const path = e.composedPath ? e.composedPath() : [];
    for (const n of path) {
      if (n && n.nodeType === 1 && n.tagName && n.tagName.toLowerCase() === 'a' && n.href) return n;
    }
    return e.target.closest && e.target.closest('a[href]');
  }
  const openLink = url => { if (inPeek || inPeekWindow) location.href = url; else openPeek(url); };

  let precheckFn = null;   // set below on the top page
  document.addEventListener('mousedown', e => {
    const a = e.shiftKey && linkFrom(e);
    if (!a) return;
    e.preventDefault();
    if (precheckFn && /^https?:/i.test(a.href)) precheckFn(a.href);
  }, true);
  document.addEventListener('click', e => {
    if (!e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || e.button !== 0) return;
    const a = linkFrom(e);
    if (!a || !/^https?:/i.test(a.href)) return;
    if (a.hasAttribute('download') || FILE_EXT.test(a.pathname)) return; // real downloads: leave to Safari
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    openLink(a.href);
  }, true);

  // Pre-check while Shift is held over a link, so the click can act instantly.
  let hoverLink = null;
  document.addEventListener('mouseover', e => {
    const a = linkFrom(e);
    hoverLink = a && /^https?:/i.test(a.href) ? a : null;
    if (hoverLink && e.shiftKey && precheckFn) precheckFn(hoverLink.href);
  }, true);
  window.addEventListener('keydown', e => {
    if (e.key === 'Shift' && hoverLink && precheckFn) precheckFn(hoverLink.href);
  }, true);

  if (inPeek || inPeekWindow) return;

  // ---- Top page: the overlay ----
  let current = null;

  function parseHeaders(headers) {
    const h = {};
    String(headers || '').split(/\r?\n/).forEach(l => { const i = l.indexOf(':'); if (i > 0) h[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim().toLowerCase(); });
    return h;
  }
  function isDownload(h) {
    if (/attachment/.test(h['content-disposition'] || '')) return true;
    const t = h['content-type'];
    return !!t && !/^(text\/|application\/(xhtml|pdf)|image\/|video\/|audio\/)/.test(t);
  }
  // Bot checks (Amazon WAF, Cloudflare, etc.) can't finish inside a preview: Safari keeps
  // framed sites' cookies separate, so the check loops ("too many attempts"). Use a real window.
  function botCheck(h) {
    return !!(h['x-amzn-waf-action'] || h['cf-mitigated'] || h['x-datadome'] || h['x-sucuri-block']);
  }
  function blockedFromFraming(h, status) {
    if (botCheck(h)) return true;
    if (h['x-frame-options']) return true;
    const csp = h['content-security-policy'] || '';
    const m = csp.match(/frame-ancestors([^;]*)/);
    return !!(m && !/(^|\s)\*(\s|$)/.test(m[1]));
  }
  function gm(opts) {
    return new Promise((res, rej) => {
      if (!(G && G.xmlHttpRequest)) return rej(new Error('no GM'));
      G.xmlHttpRequest(Object.assign({ onload: res, onerror: rej, ontimeout: rej, timeout: 15000 }, opts));
    });
  }

  // ---- Sites that forbid previews: remember them, open them in a small floating window ----
  const hostOf = u => { try { return new URL(u).hostname; } catch (_) { return ''; } };
  let blockedHosts = new Set();
  // Big sites known to refuse previews or run bot checks: open as a window on the very first click.
  const KNOWN_BLOCKERS = ['imdb.com', 'reddit.com', 'github.com', 'google.com', 'youtube.com', 'x.com', 'twitter.com',
    'facebook.com', 'instagram.com', 'linkedin.com', 'amazon.com', 'amazon.in', 'amazon.co.uk', 'stackoverflow.com', 'chatgpt.com'];
  const isKnownBlocked = host => !!host && (blockedHosts.has(host) ||
    KNOWN_BLOCKERS.some(d => host === d || host.endsWith('.' + d)));
  const store = {
    get: () => (G && G.getValue) ? G.getValue('peekBlockedHosts', '[]') : Promise.resolve(localStorage.getItem('peekBlockedHosts') || '[]'),
    set: v => (G && G.setValue) ? G.setValue('peekBlockedHosts', v) : Promise.resolve(localStorage.setItem('peekBlockedHosts', v)),
  };
  Promise.resolve().then(store.get).then(v => { try { blockedHosts = new Set(JSON.parse(v)); } catch (_) {} }).catch(() => {});
  function rememberBlocked(url) {
    const h = hostOf(url);
    if (!h || blockedHosts.has(h)) return;
    blockedHosts.add(h);
    store.set(JSON.stringify([...blockedHosts])).catch(() => {});
  }

  let peekWin = null;
  function closePeekWindow() { if (peekWin && !peekWin.closed) peekWin.close(); peekWin = null; }
  function openWindow(url) {
    if (current) current.close(true);
    closePeekWindow();
    const w = Math.min(1180, Math.round(outerWidth * 0.78)), h = Math.round(outerHeight * 0.88);
    const left = Math.round(screenX + (outerWidth - w) / 2), top = Math.round(screenY + (outerHeight - h) / 2);
    peekWin = window.open(url, 'peek-window', `popup=yes,width=${w},height=${h},left=${left},top=${top}`);
    if (!peekWin) return false;           // Safari refused (no fresh click)
    const onBack = () => { window.removeEventListener('focus', onBack); closePeekWindow(); };
    setTimeout(() => window.addEventListener('focus', onBack), 400); // clicking back on this page closes it
    return true;
  }

  const checks = new Map();   // url -> { done, blocked, download, promise }
  function precheck(url) {
    if (checks.has(url)) return checks.get(url).promise;
    const c = { done: false, blocked: false, download: false };
    c.promise = gm({ method: 'HEAD', url }).then(r => {
      const h = parseHeaders(r.responseHeaders);
      c.download = isDownload(h); c.blocked = blockedFromFraming(h, r.status);
      if (c.blocked) rememberBlocked(url);
    }).catch(() => {}).then(() => { c.done = true; return c; });
    checks.set(url, c);
    return c.promise;
  }
  precheckFn = precheck;

  function openPeek(url) {
    if (isKnownBlocked(hostOf(url)) && openWindow(url)) return;  // known blocker: open instantly (still inside the click)
    const c = checks.get(url);
    if (c && c.done) {                                                 // pre-check finished: decide now, inside the click
      if (c.download) return void (location.href = url);
      if (c.blocked && openWindow(url)) return;
      return buildPeek(url, c.blocked);
    }
    gm({ method: 'HEAD', url }).then(r => {
      const h = parseHeaders(r.responseHeaders);
      if (isDownload(h)) return void (location.href = url); // behaves like a normal click
      const blocked = blockedFromFraming(h, r.status);
      if (blocked) { rememberBlocked(url); if (openWindow(url)) return; }
      buildPeek(url, blocked);
    }).catch(() => buildPeek(url, false));
  }

  function buildPeek(url, blocked) {
    if (current) current.close(true);
    const host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `
<style>
  *{box-sizing:border-box}
  .back{position:fixed;inset:0;background:rgba(0,0,0,.38);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);opacity:0;transition:opacity .18s ease}
  .panel{position:fixed;left:50%;top:50%;width:min(1180px,78vw);height:88vh;transform:translate(-50%,-48%) scale(.96);opacity:0;
    background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.45),0 0 0 1px rgba(0,0,0,.12);
    display:flex;flex-direction:column;transition:transform .2s cubic-bezier(.2,.9,.3,1.1),opacity .18s ease}
  .on .back{opacity:1}.on .panel{opacity:1;transform:translate(-50%,-50%) scale(1)}
  .bar{height:38px;flex:none;display:flex;align-items:center;gap:6px;padding:0 10px;background:#f4f4f6;border-bottom:1px solid #ddd;font:12px -apple-system,system-ui,sans-serif;color:#333}
  .url{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:center;opacity:.75}
  button{all:unset;cursor:pointer;padding:4px 9px;border-radius:6px;font:12px -apple-system,system-ui,sans-serif}
  button:hover{background:rgba(0,0,0,.09)}
  .prog{height:2px;flex:none;background:#0a84ff;width:0;transition:width .4s ease}
  .note{display:none;padding:6px 12px;background:#fff7e0;font:12px -apple-system,system-ui,sans-serif;color:#6b5200;border-bottom:1px solid #eadca8}
  iframe{flex:1;border:0;width:100%;background:#fff}
  @media (prefers-color-scheme:dark){.panel{background:#1c1c1e}.bar{background:#2a2a2c;border-color:#3a3a3c;color:#eee}iframe{background:#1c1c1e}}
</style>
<div class="wrap"><div class="back"></div>
<div class="panel"><div class="bar">
  <button data-a="close" title="Close (Esc)">✕</button>
  <span class="url"></span>
  <button data-a="win" title="Open in a floating window" style="display:none">Open as window ⧉</button>
  <button data-a="tab" title="Open in new tab">Open in tab ↗</button>
</div><div class="prog"></div><div class="note"></div>
<iframe name="${FRAME}" allow="clipboard-write; fullscreen"></iframe></div></div>`;
    const $ = s => root.querySelector(s);
    const wrap = $('.wrap'), frame = $('iframe'), prog = $('.prog'), note = $('.note');
    $('.url').textContent = url.replace(/^https?:\/\//, '');

    const prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    (document.body || document.documentElement).appendChild(host);
    requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('on')));

    function close(instant) {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('message', onMsg);
      document.documentElement.style.overflow = prevOverflow;
      current = null;
      if (instant) { host.remove(); return; }
      wrap.classList.remove('on'); setTimeout(() => host.remove(), 200);
    }
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    const onMsg = e => { if (e.data && e.data.peek === 'close') close(); };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('message', onMsg);
    $('.back').addEventListener('click', () => close());
    root.addEventListener('click', e => {
      const a = e.target.closest && e.target.closest('button');
      if (!a) return;
      if (a.dataset.a === 'close') close();
      if (a.dataset.a === 'tab') { window.open(url, '_blank'); close(); }
      if (a.dataset.a === 'win') { openWindow(url); }
    });
    current = { close };

    prog.style.width = '70%';
    frame.addEventListener('load', () => { prog.style.width = '100%'; setTimeout(() => prog.style.opacity = 0, 300); });

    // If the site forbids framing, render a static copy instead (no scripts, no logins).
    if (!blocked) { frame.src = url; return; }
    $('button[data-a="win"]').style.display = '';
    gm({ method: 'GET', url }).then(g => {
      const html = String(g.responseText || '');
      const base = `<base href="${(g.finalUrl || url).replace(/"/g, '&quot;')}" target="_top">`;
      frame.setAttribute('sandbox', 'allow-popups allow-forms');
      frame.srcdoc = base + html.replace(/<meta[^>]+http-equiv=["']?content-security-policy[^>]*>/ig, '');
      note.textContent = 'This site can\u2019t show inside a preview. Click \u201cOpen as window\u201d for the full page \u2014 from now on this site opens as a window automatically.';
      note.style.display = 'block';
    }).catch(() => { frame.src = url; });
  }
})();
