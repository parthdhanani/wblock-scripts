// ==UserScript==
// @name         Reddit Reader for wBlock
// @namespace    local.parth.reddit-reader
// @version      1.3.0
// @description  A cleaner Reddit to read: one centred column, card feed, coloured comment threads, tap a comment to fold its thread, next/previous comment buttons, new-comment and OP highlights, muted subreddits and words, and no ads, promoted posts or sign-in nags. Settings: the gear button at the bottom right.
// @match        *://www.reddit.com/*
// @match        *://reddit.com/*
// @run-at       document-start
// @grant        GM.getValue
// @grant        GM.setValue
// @noframes
// @grant        GM_registerMenuCommand
// @grant        GM.registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        GM.unregisterMenuCommand
// ==/UserScript==
(() => {
  'use strict';

  // ---- Settings (GM storage, cached in localStorage so the page starts styled) ----

  const OPTIONS = [
    ['enabled', 'Reddit Reader', 'Everything below. Off = plain Reddit.'],
    ['clean', 'Hide ads and clutter', 'Ads, promoted posts and comments, community highlights, app and sign-in pop-ups.'],
    ['column', 'One centred column', 'Hides the right sidebar and centres posts and comments.'],
    ['cards', 'Card feed', 'Each post in its own rounded card.'],
    ['hideLeft', 'Hide the left menu', 'The signed-out panel is always hidden; this also hides the menu when signed in.'],
    ['colors', 'Coloured comment threads', 'Each reply level gets its own colour.'],
    ['tapFold', 'Tap a comment to fold it', 'Tap the text of a comment to fold its thread; tap the folded row to open it again.'],
    ['nextButton', 'Next and previous comment buttons', '⌄ jumps to the next top-level comment, ⌃ to the one before.'],
    ['newComments', 'Highlight new comments', 'Comments posted since you last opened the post get a blue edge.'],
    ['highlightOP', "Highlight the poster's comments", 'The original poster’s name in orange (Reddit adds its own OP tag).'],
    ['foldBots', 'Fold AutoModerator', 'AutoModerator comments start folded.'],
    ['dimRead', 'Dim posts you’ve opened', 'Posts you’ve already opened are faded in the feed.'],
    ['keys', 'j / k between comments', 'On a post, j jumps to the next top-level comment and k to the one before.'],
    ['foldReplies', 'Fold all replies', 'Posts open with only the top-level comments showing; tap a folded reply to open it.'],
    ['newTab', 'Open posts in a new tab', 'Clicking a post title in a feed opens it in a new tab.'],
    ['oldReddit', 'Use old Reddit', 'Sends you to old.reddit.com. To come back to this design, open www.reddit.com/?rr_new=1 and turn this off here.'],
    ['mute', 'Mute subreddits, words and users', 'Hides feed posts from the subreddits, with the words, or by the users below; folds those users’ comments.'],
  ];
  const TEXTS = [
    ['mutedSubs', 'Muted subreddits', 'e.g. politics, news'],
    ['mutedWords', 'Muted words in titles', 'e.g. spoiler, trump'],
    ['mutedUsers', 'Muted users', 'e.g. AutoModerator, some_user'],
  ];
  const OFF_BY_DEFAULT = ['hideLeft', 'foldReplies', 'newTab', 'oldReddit'];
  const DEFAULTS = { ...Object.fromEntries(OPTIONS.map(([k]) => [k, !OFF_BY_DEFAULT.includes(k)])), mutedSubs: '', mutedWords: '', mutedUsers: '' };
  const CACHE = 'reddit-reader:settings';
  const root = document.documentElement;
  let nextBtn = null; // Next comment button.
  let prevBtn = null; // Previous comment button.
  let panel = null; // Settings panel.

  let settings = { ...DEFAULTS };
  try {
    Object.assign(settings, JSON.parse(localStorage.getItem(CACHE) || '{}'));
  } catch {
    /* Defaults. */
  }

  // Old Reddit: leave before anything loads. ?rr_new=1 stays here (the way back).
  if (settings.enabled && settings.oldReddit && location.hostname !== 'old.reddit.com') {
    if (new URLSearchParams(location.search).has('rr_new')) {
      settings.oldReddit = false;
      try {
        localStorage.setItem(CACHE, JSON.stringify(settings));
        GM.setValue('settings', JSON.stringify(settings));
      } catch {
        /* Ignore. */
      }
    } else {
      location.replace(`https://old.reddit.com${location.pathname}${location.search}${location.hash}`);
      return;
    }
  }

  function applyClasses() {
    for (const [k] of OPTIONS) root.classList.toggle(`rr-${k}`, !!(settings.enabled && settings[k]));
    const showNav = !!(settings.enabled && settings.nextButton && isComments());
    if (nextBtn) nextBtn.hidden = !showNav;
    if (prevBtn) prevBtn.hidden = !showNav;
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
    fitGrid();
    rescan();
    queueMenu();
  }

  const MENU_LIST = OPTIONS.map(([k, label]) => [k, k === 'enabled' ? 'Reddit Reader (everything)' : label]);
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
      menuIds.push(reg.call(gm, '⚙  Open full settings…', () => document.getElementById('rr-gear')?.click()));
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
        settings = { ...DEFAULTS, ...JSON.parse(v) };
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

  const COLORS = ['#3d8bfd', '#20c997', '#f5b82e', '#fd7e14', '#e8505b', '#b073f5', '#6cc3f0', '#9bd162'];
  const depthCss = COLORS.map(
    (c, i) => `html.rr-colors shreddit-comment[depth="${i}"] { --rr-c: ${c}; --rr-n: ${COLORS[(i + 1) % COLORS.length]}; }`,
  ).join('\n');

  const css = `
/* Hide ads and clutter */
html.rr-clean shreddit-ad-post, html.rr-clean shreddit-comments-page-ad, html.rr-clean shreddit-sidebar-ad,
html.rr-clean shreddit-comment-tree-ad, html.rr-clean [data-testid="ad"], html.rr-clean ad-event-tracker,
html.rr-clean shreddit-gallery-carousel, html.rr-clean community-highlight-carousel,
html.rr-clean #credential_picker_container, html.rr-clean iframe[src*="accounts.google.com/gsi"],
html.rr-clean xpromo-app-selector, html.rr-clean #xpromo-bottom-sheet, html.rr-clean shreddit-experience-tree xpromo-nsfw-blocking-container,
html.rr-clean shreddit-async-loader[bundlename="bottom_bar_xpromo"] { display: none !important; }
html.rr-enabled #left-sidebar-container:has(auth-flow-sso-buttons),
html.rr-hideLeft #left-sidebar-container, html.rr-hideLeft [aria-label="Primary"] { display: none !important; }

/* One centred column */
html.rr-column #right-sidebar-container, html.rr-column #right-sidebar-contents { display: none !important; }
html.rr-column .main-container { grid-template-columns: minmax(0, 1fr) !important; max-width: 820px !important;
  margin-inline: auto !important; }

/* Card feed */
html.rr-cards shreddit-feed > hr, html.rr-cards shreddit-feed hr[class*="border"] { display: none !important; }
html.rr-cards shreddit-feed article { margin: 0 0 12px !important; }
html.rr-cards shreddit-feed shreddit-post { border-radius: 18px !important; overflow: hidden;
  background: color-mix(in srgb, currentColor 6%, transparent) !important; }
html.rr-cards shreddit-feed shreddit-post:hover { background: color-mix(in srgb, currentColor 9%, transparent) !important; }

/* Coloured comment threads */
${depthCss}
html.rr-colors shreddit-comment::after { border-color: var(--rr-c) !important; border-width: 0 0 2px 2px !important; }
html.rr-colors shreddit-comment .ssr-thread-line::before, html.rr-colors shreddit-comment [class*="threadline"] { background: var(--rr-n) !important; width: 2px !important; }
html.rr-colors shreddit-comment .branchline::before, html.rr-colors shreddit-comment faceplate-partial::after { border-color: var(--rr-n) !important; border-width: 0 0 2px 2px !important; }

/* Tap to fold */
html.rr-tapFold shreddit-comment [slot="comment"] { cursor: pointer; }
html.rr-tapFold shreddit-comment [slot="comment"] a { cursor: pointer; }

/* Buttons */
.rr-fab { position: fixed; right: 18px; z-index: 2147483000; width: 44px; height: 44px; border: 0; border-radius: 50%;
  display: grid; place-items: center; cursor: pointer; color: #fff; background: rgba(40, 40, 46, .88);
  box-shadow: 0 4px 16px rgba(0, 0, 0, .35); font: 600 18px/1 system-ui, sans-serif; -webkit-backdrop-filter: blur(10px); }
.rr-fab:hover { background: rgba(60, 60, 68, .95); }
.rr-fab[hidden] { display: none; }
#rr-gear { bottom: 18px; width: 34px; height: 34px; font-size: 16px; right: 23px; opacity: .7; }
#rr-gear:hover { opacity: 1; }
#rr-next { bottom: 62px; }
#rr-prev { bottom: 112px; width: 36px; height: 36px; right: 22px; font-size: 15px; }
#rr-panel textarea { box-sizing: border-box; width: calc(100% - 32px); margin: 0 16px 8px; min-height: 38px; resize: vertical;
  padding: 6px 8px; border-radius: 8px; border: 1px solid #44444c; color: #eee; background: #1b1b1f; font: 13px/1.3 system-ui, sans-serif; }
#rr-panel .rr-tlabel { display: block; margin: 4px 16px 4px; color: #bbb; font-size: 12px; }

/* Highlights */
html.rr-newComments shreddit-comment.rr-new > details > div > div > [slot="comment"] { box-shadow: inset 3px 0 0 #3d8bfd; border-radius: 6px; background: rgba(61, 139, 253, .1); padding-left: 8px !important; }
html.rr-highlightOP shreddit-comment.rr-op > details [slot="commentMeta"] .author-name-meta a { color: #ff8a3d !important; }
/* Reddit adds its own "OP" tag (sometimes after loading), so only the name is coloured: no second tag. */
html.rr-dimRead shreddit-post.rr-read { opacity: .5; }
html.rr-dimRead shreddit-post.rr-read:hover { opacity: .85; }
html.rr-mute article:has(> shreddit-post.rr-muted), html.rr-mute shreddit-post.rr-muted { display: none !important; }
#rr-panel { position: fixed; right: 18px; bottom: 62px; z-index: 2147483001; width: 330px; max-height: 80vh; overflow: auto;
  padding: 8px 0; border-radius: 16px; color: #eee; background: rgba(28, 28, 32, .97); box-shadow: 0 12px 40px rgba(0, 0, 0, .5);
  font: 14px/1.35 system-ui, sans-serif; }
#rr-panel[hidden] { display: none; }
#rr-panel, #rr-panel * { text-transform: none !important; letter-spacing: normal !important; }
#rr-panel input { appearance: auto !important; -webkit-appearance: checkbox !important; flex: none; }
#rr-panel h2 { margin: 6px 16px 8px; font: 700 15px system-ui, sans-serif; }
#rr-panel label { display: flex; gap: 12px; align-items: center; padding: 8px 16px; cursor: pointer; }
#rr-panel label:hover { background: rgba(255, 255, 255, .05); }
#rr-panel label span { flex: 1; }
#rr-panel small { display: block; color: #9a9aa2; font-size: 12px; margin-top: 2px; }
#rr-panel input { width: 18px; height: 18px; accent-color: #3d8bfd; }
#rr-panel .rr-sub { opacity: .45; pointer-events: none; }
`;

  function addStyle() {
    const s = document.createElement('style');
    s.id = 'reddit-reader-style';
    s.textContent = css;
    (document.head || root).append(s);
  }
  addStyle();
  applyClasses();

  // ---- Tap a comment to fold it ----

  document.addEventListener(
    'click',
    (e) => {
      if (!(settings.enabled && settings.tapFold)) return;
      const body = e.target.closest?.('shreddit-comment [slot="comment"]');
      if (!body || e.target.closest('a, button, summary, input, textarea, video, img, [contenteditable]')) return;
      if (String(getSelection()).length) return; // Selecting text, not tapping.
      const comment = body.closest('shreddit-comment');
      const details = comment && [...comment.children].find((c) => c.tagName === 'DETAILS');
      if (!details) return;
      e.preventDefault();
      details.open = false;
      const top = comment.getBoundingClientRect().top;
      if (top < 60) window.scrollBy({ top: top - 70 });
    },
    true,
  );

  // ---- j / k and new-tab posts ----

  document.addEventListener(
    'keydown',
    (e) => {
      if (!(settings.enabled && settings.keys) || !isComments() || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.composedPath().some((el) => el.matches?.('input, textarea, select, [contenteditable], [role="textbox"], shreddit-composer'))) return;
      if (e.key === 'j') nextComment();
      else if (e.key === 'k') prevComment();
      else return;
      e.preventDefault();
    },
    true,
  );

  document.addEventListener(
    'click',
    (e) => {
      if (!(settings.enabled && settings.newTab) || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const post = e.target.closest?.('shreddit-feed shreddit-post');
      if (!post) return;
      const link = e.target.closest('a[slot="full-post-link"], a[slot="title"], a[id^="post-title"]');
      if (!link) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      window.open(new URL(post.getAttribute('permalink') || link.getAttribute('href'), location.origin).href, '_blank', 'noopener');
    },
    true,
  );

  // ---- Next comment button and settings panel ----

  function isComments() {
    return /\/comments\//.test(location.pathname);
  }

  function nextComment() {
    const header = document.querySelector('reddit-header-large, header')?.getBoundingClientRect().bottom || 56;
    const all = document.querySelectorAll('shreddit-comment[depth="0"]');
    for (const c of all) {
      const top = c.getBoundingClientRect().top;
      if (top > header + 8) {
        window.scrollBy({ top: top - header - 8, behavior: 'smooth' });
        return;
      }
    }
    // None left on the page: go to the end, where Reddit loads more.
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
  }

  function prevComment() {
    const header = document.querySelector('reddit-header-large, header')?.getBoundingClientRect().bottom || 56;
    const all = [...document.querySelectorAll('shreddit-comment[depth="0"]')].reverse();
    for (const c of all) {
      const top = c.getBoundingClientRect().top;
      if (top < header - 4) {
        window.scrollBy({ top: top - header - 8, behavior: 'smooth' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---- Post and comment marks: new, OP, AutoModerator, opened, muted ----

  const VISITS = 'reddit-reader:visits';
  const MAXVISITS = 1000;
  const readJSON = (k) => {
    try {
      return JSON.parse(localStorage.getItem(k) || '{}') || {};
    } catch {
      return {};
    }
  };
  const writeJSON = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* Full or blocked. */
    }
  };
  const postIdFromPath = (path) => (path.match(/\/comments\/([a-z0-9]+)/i) || [])[1] || '';
  let visitFor = ''; // Post whose comments are being marked.
  let lastVisit = 0; // When you last opened it before now (0 = first time).

  /** Remembers when each post was opened; also what "opened" means for dimming. */
  function recordVisit() {
    const id = postIdFromPath(location.pathname);
    if (!id || id === visitFor) return;
    const visits = readJSON(VISITS);
    visitFor = id;
    lastVisit = visits[id] || 0;
    visits[id] = Date.now();
    const ids = Object.keys(visits);
    if (ids.length > MAXVISITS) {
      ids.sort((a, b) => visits[a] - visits[b]);
      for (const old of ids.slice(0, ids.length - MAXVISITS)) delete visits[old];
    }
    writeJSON(VISITS, visits);
  }

  const list = (text) => String(text || '').toLowerCase().split(/[,\n]/).map((w) => w.trim().replace(/^r\//, '')).filter(Boolean);

  function rescan() {
    for (const el of document.querySelectorAll('[data-rr-seen]')) delete el.dataset.rrSeen;
    scan();
  }

  function scan() {
    if (!settings.enabled) return;
    recordVisit();
    const subs = list(settings.mutedSubs);
    const words = list(settings.mutedWords);
    const users = settings.mute ? list(settings.mutedUsers).map((u) => u.replace(/^u\//, '')) : [];
    const visits = settings.dimRead ? readJSON(VISITS) : {};
    for (const p of document.querySelectorAll('shreddit-post:not([data-rr-seen])')) {
      p.dataset.rrSeen = '1';
      const id = (p.id || '').replace(/^t3_/, '');
      const inFeed = !isComments() || p.closest('shreddit-feed');
      p.classList.toggle('rr-read', !!(inFeed && visits[id]));
      const sub = (p.getAttribute('subreddit-name') || '').toLowerCase();
      const title = (p.getAttribute('post-title') || '').toLowerCase();
      const by = (p.getAttribute('author') || '').toLowerCase();
      p.classList.toggle('rr-muted', !!(inFeed && (subs.includes(sub) || words.some((w) => title.includes(w)) || users.includes(by))));
    }
    if (!isComments()) return;
    const op = document.querySelector('shreddit-post')?.getAttribute('author') || '';
    for (const c of document.querySelectorAll('shreddit-comment:not([data-rr-seen])')) {
      c.dataset.rrSeen = '1';
      const author = c.getAttribute('author') || '';
      c.classList.toggle('rr-op', !!op && author === op && author !== '[deleted]');
      const created = Date.parse(c.getAttribute('created') || '');
      c.classList.toggle('rr-new', !!(lastVisit && created > lastVisit));
      const muted = users.includes(author.toLowerCase());
      const foldReply = settings.foldReplies && c.getAttribute('depth') === '1';
      if ((muted || foldReply) && !c.dataset.rrFolded) {
        c.dataset.rrFolded = '1';
        const d = [...c.children].find((x) => x.tagName === 'DETAILS');
        if (d) d.open = false;
      }
      if (settings.foldBots && author === 'AutoModerator' && !c.dataset.rrFolded) {
        c.dataset.rrFolded = '1';
        const d = [...c.children].find((x) => x.tagName === 'DETAILS');
        if (d) d.open = false;
      }
    }
  }

  function renderPanel() {
    if (!panel) return;
    panel.replaceChildren();
    const h = document.createElement('h2');
    h.textContent = 'Reddit Reader';
    panel.append(h);
    for (const [k, name, desc] of OPTIONS) {
      const label = document.createElement('label');
      if (k !== 'enabled' && !settings.enabled) label.className = 'rr-sub';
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
    for (const [k, name, hint] of TEXTS) {
      const t = document.createElement('label');
      t.className = 'rr-tlabel' + (settings.enabled && settings.mute ? '' : ' rr-sub');
      t.textContent = `${name} (comma separated)`;
      const area = document.createElement('textarea');
      area.placeholder = hint;
      area.value = settings[k] || '';
      area.dataset.key = k;
      if (!(settings.enabled && settings.mute)) area.disabled = true;
      area.addEventListener('change', () => {
        settings[k] = area.value;
        save();
      });
      panel.append(t, area);
    }
  }

  function mount() {
    if (document.getElementById('rr-gear')) return;
    document.getElementById('rr-next')?.remove();
    document.getElementById('rr-prev')?.remove();
    document.getElementById('rr-panel')?.remove();
    nextBtn = document.createElement('button');
    nextBtn.id = 'rr-next';
    nextBtn.className = 'rr-fab';
    nextBtn.type = 'button';
    nextBtn.title = 'Next comment';
    nextBtn.textContent = '⌄';
    nextBtn.addEventListener('click', nextComment);
    prevBtn = document.createElement('button');
    prevBtn.id = 'rr-prev';
    prevBtn.className = 'rr-fab';
    prevBtn.type = 'button';
    prevBtn.title = 'Previous comment';
    prevBtn.textContent = '⌃';
    prevBtn.addEventListener('click', prevComment);

    const gear = document.createElement('button');
    gear.id = 'rr-gear';
    gear.className = 'rr-fab';
    gear.type = 'button';
    gear.title = 'Reddit Reader settings';
    gear.textContent = '⚙';

    panel = document.createElement('div');
    panel.id = 'rr-panel';
    panel.hidden = true;
    gear.addEventListener('click', (e) => {
      e.stopPropagation();
      panel.hidden = !panel.hidden;
      if (!panel.hidden) renderPanel();
    });
    document.body.append(prevBtn, nextBtn, gear, panel);
    applyClasses();
  }

  document.addEventListener('click', (e) => {
    if (panel && !panel.hidden && !panel.contains(e.target)) panel.hidden = true;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panel) panel.hidden = true;
  });

  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount);
  // Reddit's own (layered) styles outrank stylesheet !important, so the empty
  // left column is closed with an inline style while the left panel is hidden.
  function fitGrid() {
    const grid = document.querySelector('.grid-container');
    const left = grid && grid.querySelector(':scope > #left-sidebar-container');
    if (!left) return;
    const hide = getComputedStyle(left).display === 'none';
    if (hide && !grid.dataset.rrFit) {
      grid.style.setProperty('grid-template-columns', 'minmax(0, 1fr)', 'important');
      grid.dataset.rrFit = '1';
      grid.querySelector(':scope > #subgrid-container')?.style.setProperty('grid-column', '1 / -1', 'important');
    } else if (!hide && grid.dataset.rrFit) {
      grid.style.removeProperty('grid-template-columns');
      grid.querySelector(':scope > #subgrid-container')?.style.removeProperty('grid-column');
      delete grid.dataset.rrFit;
    }
  }

  // Reddit changes pages without reloading: show the next button only on comment pages.
  let lastPath = location.pathname;
  setInterval(() => {
    if (document.hidden) return; // Background tab: nothing to keep up with.
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      applyClasses();
      rescan();
    }
    if (!document.getElementById('reddit-reader-style')) addStyle();
    if (document.body && !document.getElementById('rr-gear')) mount();
    fitGrid();
    scan();
  }, 500);
})();
