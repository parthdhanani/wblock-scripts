# wBlock Scripts

Small userscripts for Safari on the Mac, run by [wBlock](https://github.com/0xCUB3/wBlock).

## Why

The goal is a minimal Safari setup with nothing important missing.
Instead of one extension per job (a Google cleaner, a Reddit theme, a PiP extension, an image zoomer, a speed controller…), there is one content blocker, **wBlock**, and a few scripts it runs:

- **Fewer moving parts.** No extra apps, no background processes, no extension permissions for every site. Each script is a single readable file.
- **Nothing important given up.** Ad and tracker blocking, picture-in-picture, hover zoom, Reddit and Google clean-ups: what the separate extensions offered is here.
- **Light.** Scripts do work only when the page changes. They don't poll in hidden tabs, and they write to the page only when something actually changed. Measured in WebKit: Better Google adds about 6 MB per Google tab and no meaningful CPU at rest; the others make no measurable difference.
- **Your settings, your switches.** Every feature can be turned on or off. Settings are saved in wBlock and shared by all tabs.

## Install

1. Install **wBlock** from the Mac App Store and turn on its Safari extensions (Safari → Settings → Extensions).
2. Download a script from [`scripts/`](scripts) (open the file, then **Raw**, then save it).
3. In wBlock: **Userscripts** → **+** → **File** → choose the `.user.js` file → **Add**.
4. Reload the tabs where it should run.

To update, add the new file the same way; wBlock replaces the old version.

## Changing settings

Every script has two ways in:

- **wBlock toolbar button** → the script's name → each switch shows **✓** (on) or **○** (off). Click to flip it. The menu only lists scripts that run on the page you're on.
- **Full settings** (Better Google and Reddit Reader): the **⚙** button at the bottom right of the page, or **⚙ Open full settings…** in the toolbar menu. This is also where lists live (blocked sites, muted words and so on).

## The scripts

### Better Google — [`better-google.user.js`](scripts/better-google.user.js)

Google search without the clutter, still working like normal Google (no forced "Web" view).

| Feature | On by default | What it does |
|---|---|---|
| Hide sponsored results | ✓ | Sponsored links at the top, middle and bottom, and sponsored products. |
| Hide AI Overview | ○ | Off means the AI Overview stays. |
| Hide shopping boxes | ✓ | "Popular products" and similar carousels. |
| Hide "People also ask" | ○ | The expanding question box. |
| Hide short videos | ○ | The "Short videos" strip (TikTok, Shorts, Reels). |
| Quick filters | ✓ | One row above the results: past day, week, month, year, verbatim, Reddit. |
| Site age | ✓ | A small chip beside each site name showing how old the website is: amber under 2 years, red under 6 months (scam sites are usually new). From public domain records ([rdap.org](https://rdap.org)). |
| Pin sites | ✓ | Pinned sites move to the top with a ★. |
| Block sites | ✓ | Blocked sites never show again (a note says how many were hidden, with a way to show them). |
| More results as you scroll | ✓ | The next page loads at the bottom by itself, up to 5 pages. |
| Open results in a new tab | ○ | |
| Keyboard navigation | ✓ | **j** / **k** move between results, **Enter** opens, **Cmd+Enter** opens in a new tab. |
| Minimal home page | ✓ | google.com shows only the logo and the search box. |

**Usage:** click a result's site chip (or Tab to it and press Enter) to see the site's details (age, registration and expiry dates, registrar) and to **Pin** or **Block** it. Esc, a click elsewhere or scrolling closes it.

### Reddit Reader — [`reddit-reader.user.js`](scripts/reddit-reader.user.js)

A calmer Reddit for reading, with ideas from Apollo and Sink It.

| Feature | On by default | What it does |
|---|---|---|
| Hide ads and clutter | ✓ | Ads, promoted posts and comments, app and sign-in pop-ups. |
| One centred column | ✓ | No right sidebar; posts and comments centred. |
| Card feed | ✓ | Each post in its own rounded card. |
| Hide the left menu | ○ | Also when signed in. |
| Coloured comment threads | ✓ | Each reply level has its own colour. |
| Tap a comment to fold it | ✓ | Tap the text to fold its thread; tap again to open. |
| Next and previous comment buttons | ✓ | **⌄** / **⌃** jump between top-level comments. |
| Highlight new comments | ✓ | Comments since your last visit get a blue edge. |
| Highlight the poster's comments | ✓ | The original poster's name in orange. |
| Fold AutoModerator | ✓ | |
| Dim posts you've opened | ✓ | |
| j / k between comments | ✓ | |
| Fold all replies | ○ | Only top-level comments at first. |
| Open posts in a new tab | ○ | |
| Use old Reddit | ○ | Sends you to old.reddit.com. Way back: open `www.reddit.com/?rr_new=1`. |
| Mute subreddits, words and users | ✓ | Lists in full settings. |

### Little Helpers — [`little-helpers.user.js`](scripts/little-helpers.user.js)

Small fixes that work on every site.

| Feature | On by default | Usage |
|---|---|---|
| Hover zoom | ✓ | Rest the pointer on an image for half a second and the full-size version appears beside it. Only when a bigger version exists (Reddit, Wikipedia, image links and most sites that offer larger sizes). Move away, scroll, click or press Esc to close. |
| PiP when you switch tab or app | ✓ | A playing video floats in picture-in-picture when you leave the tab and comes back when you return. Never pops out after the Mac wakes. |
| PiP when you scroll a video away | ✓ | For a video you're watching with sound; back when you scroll up. Skipped on YouTube, where a YouTube script usually handles it. |
| Video speed keys | ✓ | **S** slower, **D** faster, **R** reset, **Z** / **X** back / forward 10 s, **P** picture-in-picture on or off. |
| Remember speed per site | ✓ | |
| De-AMP | ✓ | Opens the real page instead of Google's AMP copy. |
| Independent wikis | ✓ | Fandom, Fextralife and Neoseeker pages open on the community's independent wiki instead (875 wikis, list from [Indie Wiki Buddy](https://github.com/KevinPayravi/indie-wiki-buddy), refreshed weekly). Add `?lh_stay=1` to an address to stay on the original. |
| Reject cookie pop-ups | ✓ | Clicks **Reject all** in the common consent tools (OneTrust, Cookiebot, Didomi, Quantcast, Usercentrics, Sourcepoint, Google's own and more). Works together with wBlock's Cookie Notices list, which hides the banners. |
| RSS feed button | ✓ | On pages with feeds, a small frosted RSS button sits at the bottom left (faint until you point at it, then it shows the count). Click it for each feed with **Copy** and **Open**, or **Hide on this site**. Also finds the feeds of YouTube channels, subreddits and GitHub repositories (releases, commits, tags). |

It finds videos inside players' hidden structures (shadow DOM), so PiP and speed keys also work on Reddit's player.
Reddit's feed stops a video once it scrolls off screen, so PiP holds the frame there; on a post page it keeps playing.

### Peek — [`peek.user.js`](scripts/peek.user.js)

**Shift+click** a link to preview it in a floating panel over the page. Sites that refuse to be shown inside another page open in a small floating window instead. Click outside or press Esc to close.

## Replacing popular extensions

| Extension | Covered by |
|---|---|
| ClearURLs | wBlock lists **AdGuard URL Tracking Protection Filter** and **Actually Legitimate URL Shortener Tool** (tracking parameters removed from every link) |
| Privacy Badger | wBlock lists **EasyPrivacy** and **AdGuard Tracking Protection Filter**, plus Safari → Settings → Advanced → **Use advanced tracking and fingerprinting protection: in all browsing** |
| Consent-O-Matic | Little Helpers → Reject cookie pop-ups, with wBlock's **Cookie Notices** list |
| Indie Wiki Buddy | Little Helpers → Independent wikis |
| RSSHub Radar | Little Helpers → RSS feed button (finds feeds; RSSHub's own routes aren't included) |
| Enhancer for YouTube | wBlock's **Tube Cleaner** (quality, SponsorBlock, native player) and Little Helpers' speed keys and PiP |
| SingleFile | Built into Safari: **File → Save As… → Web Archive** (one file, opens in Safari) or **File → Export as PDF** |
| Ophel Atlas | Its own userscript ([Greasy Fork](https://greasyfork.org/en/scripts/563646-ophel), GPL-3.0). As published it runs on every site and doesn't start in wBlock; a self-contained copy limited to AI chat sites does (not included here). |
| Refined GitHub | Too large for a script; its author publishes a free official Safari version: [Refined GitHub on the App Store](https://apps.apple.com/app/refined-github/id1519867270) |

## Recommended wBlock setup

The scripts handle page design and extra features; wBlock's filter lists do the blocking. In wBlock → **Filters**, alongside the defaults:

- **Annoyances → Cookie Notices**: hides cookie banners.
- **Block Outsider Intrusion into LAN**: stops websites from reaching devices on your home network.
- **Actually Legitimate URL Shortener Tool** and **AdGuard URL Tracking Protection Filter**: remove tracking parameters from links.
- **EasyPrivacy** and **AdGuard Tracking Protection Filter**: block trackers.

For YouTube, wBlock's own **Tube Cleaner** (SponsorBlock and more) and **DeArrow** (better titles and thumbnails) cover it.

## Notes

- Built and tested in WebKit (the engine behind Safari) with wBlock 3.2.3.
- Site age is a hint, not a guarantee: an old domain can still host a bad page.
- Google and Reddit change their pages often; if something stops working, it's usually a single selector to update.

## Credits and licence

- Independent wiki list: [Indie Wiki Buddy](https://github.com/KevinPayravi/indie-wiki-buddy) (MIT), fetched at run time, not copied here.
- Site age: public domain records from [rdap.org](https://rdap.org).
- Everything in this repository: [MIT](LICENSE).
