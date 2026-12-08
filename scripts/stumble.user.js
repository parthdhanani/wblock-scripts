// ==UserScript==
// @name         Stumble for wBlock
// @namespace    local.parth.stumble
// @version      1.3.1
// @description  StumbleUpon for Safari. One bookmark (https://example.com/#stumble) takes you to a great site you haven't seen; a pinned toolbar lets you stumble again, like, dislike and save with a note. Learns what you like. Draws from hand-picked classics, curated website lists, Hacker News best, Kagi Small Web, Wikipedia's best articles, great magazines and learning videos — plus any feed or list you add. Home: https://example.com/#stumble-home
// @match        *://*/*
// @run-at       document-start
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.xmlHttpRequest
// @grant        GM_registerMenuCommand
// @grant        GM.registerMenuCommand
// @connect      hn.algolia.com
// @connect      kagi.com
// @connect      lobste.rs
// @connect      raw.githubusercontent.com
// @connect      www.reddit.com
// @connect      www.youtube.com
// @connect      *
// ==/UserScript==
(() => {
  'use strict';
  if (window.top !== window) return;

  const HOME = 'https://example.com/#stumble-home';
  const GO = 'https://example.com/#stumble';
  const onHome = location.hostname === 'example.com' && location.hash.startsWith('#stumble');

  // ---------------------------------------------------------------- storage (wBlock's GM storage is shared by all sites)
  const G = globalThis.GM;
  async function get(k, d) {
    try {
      const v = await G.getValue(k);
      if (v == null || v === '') return d;
      return typeof v === 'string' ? JSON.parse(v) : v;
    } catch {
      return d;
    }
  }
  function put(k, v) {
    try {
      return Promise.resolve(G.setValue(k, JSON.stringify(v))).catch(() => {});
    } catch {
      return Promise.resolve();
    }
  }
  function fetchText(url) {
    // Never wait more than 15 s for one request (a slow feed must not hold up the rest).
    return Promise.race([fetchRaw(url), new Promise((r) => setTimeout(() => r(''), 15000))]);
  }
  function fetchRaw(url) {
    return new Promise((resolve) => {
      try {
        const req = G?.xmlHttpRequest || (typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : null);
        if (!req) return resolve('');
        const ok = (res) => (res && res.status >= 200 && res.status < 300 ? res.responseText || '' : '');
        const r = req({ method: 'GET', url, timeout: 20000, onload: (res) => resolve(ok(res)), onerror: () => resolve(''), ontimeout: () => resolve('') });
        if (r && typeof r.then === 'function') r.then((res) => resolve(ok(res)), () => resolve(''));
      } catch {
        resolve('');
      }
    });
  }

  // ---------------------------------------------------------------- topics ("channels")
  const TOPICS = {
    learn: ['learn', 'Learn'],
    ideas: ['ideas', 'Ideas & essays'],
    tech: ['tech', 'Tech'],
    world: ['world', 'World & history'],
    culture: ['culture', 'Art & culture'],
    play: ['play', 'Play'],
    make: ['make', 'Make'],
    video: ['video', 'Videos'],
    small: ['small', 'Small web'],
    tools: ['tools', 'Useful tools'],
    calm: ['calm', 'Calm'],
  };
  const RULES = [
    [/\bgames?\b|puzzle|\bfun\b|\bplay|quiz|\btoys?\b|silly|cool and fun|trivia/i, 'play'],
    [/music|\bart\b|\barts\b|design|photo|film|movie|anime|cultur|museum|font|colou?r|icon|wallpaper|poetry|literat/i, 'culture'],
    [/travel|\bmaps?\b|geograph|\bworld\b|countr|flight|weather|histor|globe|ancient/i, 'world'],
    [/learn|study|course|mooc|science|physics|\bmath|biolog|chemist|academ|\bbooks?\b|philosoph|language|grammar|dictionar|reference|explain|astronom|space/i, 'learn'],
    [/\bcode|coding|program|develop|software|machine learning|\bai\b|\bllm|computer|\btech|\bdata\b|engineer|linux|web dev|css|javascript|python|rust\b/i, 'tech'],
    [/\bdiy\b|\bmake\b|maker|\bdraw|craft|\bcook|recipe|\bfood|woodwork|3d print/i, 'make'],
    [/relax|\bcalm|sleep|ambient|meditat|heal|mindful|mental|\bnoise\b/i, 'calm'],
  ];
  const classify = (text, fallback) => {
    for (const [re, t] of RULES) if (re.test(text || '')) return t;
    return fallback;
  };

  // ---------------------------------------------------------------- sources
  // Item = [url, title, topic, description, discussion url]
  const CURATED = [
    ["https://www.seterra.com/","Seterra","learn","Geography map quizzes"],
    ["https://www.digitaldialects.com/","Digital Dialects","learn","Language games, 80+ languages"],
    ["https://geacron.com/","GeaCron","learn","World history atlas, year by year"],
    ["https://scied.ucar.edu/interactive/make-thunderstorm","UCAR: Make a Thunderstorm","learn","Build a storm, learn the weather"],
    ["https://www.teoria.com/","Teoria","learn","Music theory and ear training"],
    ["https://www.zerdly.com/interactive/memory-cards/","Zerdly Memory","learn","Memory card training"],
    ["https://phishingquiz.withgoogle.com/","Jigsaw Phishing Quiz","learn","Can you spot a phishing email?"],
    ["https://mathigon.org/","Mathigon","learn","Interactive maths textbook"],
    ["https://sqlbolt.com/","SQLBolt","learn","Learn SQL in short lessons"],
    ["https://flexboxfroggy.com/","Flexbox Froggy","learn","Learn CSS flexbox with frogs"],
    ["https://experiments.withgoogle.com/collection/morse","Hello Morse","learn","Learn Morse code"],
    ["https://nandgame.com/","NandGame","learn","Build a computer from logic gates"],
    ["https://ncase.me/trust/","The Evolution of Trust","learn","Game theory, played"],
    ["https://quickdraw.withgoogle.com/","Quick, Draw!","learn","Can the AI guess your doodle?"],
    ["https://lifesaver.org.uk/","Lifesaver","learn","Interactive CPR film"],
    ["https://cssgridgarden.com/","CSS Grid Garden","learn","Learn CSS grid by watering carrots"],
    ["https://learngitbranching.js.org/","Learn Git Branching","learn","Git, visual and hands-on"],
    ["https://regexone.com/","RegexOne","learn","Regular expressions, step by step"],
    ["https://regexcrossword.com/","Regex Crossword","learn","Crosswords made of regex"],
    ["https://ncase.me/polygons/","Parable of the Polygons","learn","How small biases build segregation"],
    ["https://ncase.me/loopy/","LOOPY","learn","Draw systems, watch them run"],
    ["https://explorabl.es/","Explorable Explanations","learn","Hub of play-to-learn explainers"],
    ["https://setosa.io/ev/","Setosa: Explained Visually","learn","Maths ideas, animated"],
    ["https://seeing-theory.brown.edu/","Seeing Theory","learn","Probability and stats, visual"],
    ["https://phet.colorado.edu/","PhET Simulations","learn","Physics and chemistry sims"],
    ["https://www.falstad.com/circuit/","Falstad Circuit Simulator","learn","Watch electricity flow"],
    ["https://playground.tensorflow.org/","TensorFlow Playground","learn","Train a neural net in your browser"],
    ["https://poloclub.github.io/cnn-explainer/","CNN Explainer","learn","How image AI sees"],
    ["https://bbycroft.net/llm","LLM Visualization","learn","Walk through a GPT, layer by layer"],
    ["https://teachablemachine.withgoogle.com/","Teachable Machine","learn","Train an AI with your webcam"],
    ["https://humanbenchmark.com/","Human Benchmark","learn","Test reaction time and memory"],
    ["https://monkeytype.com/","Monkeytype","learn","Beautiful typing test"],
    ["https://keybr.com/","keybr","learn","Learn touch typing properly"],
    ["https://lichess.org/training","Lichess Puzzles","learn","Free chess puzzles"],
    ["https://projecteuler.net/","Project Euler","learn","Maths + code puzzles"],
    ["https://exercism.org/","Exercism","learn","Coding practice with mentors"],
    ["https://www.musictheory.net/","musictheory.net","learn","Clean music theory lessons"],
    ["https://learningmusic.ableton.com/","Ableton Learning Music","learn","Make beats, learn music"],
    ["https://www.hooktheory.com/","Hooktheory","learn","Why hit songs sound good"],
    ["https://www.ipachart.com/","IPA Chart","learn","Hear every speech sound"],
    ["https://www.clozemaster.com/","Clozemaster","learn","Language in context"],
    ["https://www.visuwords.com/","Visuwords","learn","Dictionary as a word web"],
    ["https://ocw.mit.edu/","MIT OpenCourseWare","learn","Real MIT courses, free"],
    ["https://www.zooniverse.org/","Zooniverse","learn","Do real science in 5 minutes"],
    ["https://fold.it/","Foldit","learn","Fold proteins for research"],
    ["https://www.eyewire.org/","Eyewire","learn","Map neurons as a game"],
    ["https://ciechanow.ski/","Bartosz Ciechanowski","ideas","The best interactive explainers online"],
    ["https://ciechanow.ski/mechanical-watch/","How a Mechanical Watch Works","ideas","Ciechanowski classic"],
    ["https://ciechanow.ski/gps/","How GPS Works","ideas","Ciechanowski classic"],
    ["https://ciechanow.ski/bicycle/","How a Bicycle Works","ideas","Ciechanowski classic"],
    ["https://www.redblobgames.com/","Red Blob Games","ideas","Game algorithms, interactive"],
    ["https://samwho.dev/","samwho","ideas","Visual essays on how computers work"],
    ["https://pudding.cool/","The Pudding","ideas","Visual essays about culture"],
    ["https://waitbutwhy.com/","Wait But Why","ideas","Long, funny deep dives"],
    ["https://what-if.xkcd.com/","xkcd What If?","ideas","Absurd questions, real science"],
    ["https://xkcd.com/","xkcd","ideas","Comics for curious people"],
    ["https://www.3blue1brown.com/","3Blue1Brown","ideas","Maths you can see"],
    ["https://betterexplained.com/","BetterExplained","ideas","Intuitive maths"],
    ["https://fs.blog/","Farnam Street","ideas","Mental models and better thinking"],
    ["https://nesslabs.com/","Ness Labs","ideas","Thinking and learning tools"],
    ["https://www.themarginalian.org/","The Marginalian","ideas","Ideas from books and art"],
    ["https://aeon.co/","Aeon","ideas","Essays on ideas"],
    ["https://psyche.co/","Psyche","ideas","Guides for living better"],
    ["https://nautil.us/","Nautilus","ideas","Science, told beautifully"],
    ["https://www.quantamagazine.org/","Quanta Magazine","ideas","Frontier science, explained"],
    ["https://www.paulgraham.com/articles.html","Paul Graham Essays","ideas","Essays on work and startups"],
    ["https://gwern.net/","Gwern","ideas","Deep research essays"],
    ["https://kottke.org/","Kottke","ideas","Daily interesting links since 1998"],
    ["https://www.openculture.com/","Open Culture","ideas","Free courses, films, books"],
    ["https://publicdomainreview.org/","Public Domain Review","ideas","Curious old art and texts"],
    ["https://www.messynessychic.com/","Messy Nessy Chic","ideas","Odd history and places"],
    ["https://www.amusingplanet.com/","Amusing Planet","ideas","Strange places and history"],
    ["https://en.wikipedia.org/wiki/Wikipedia:Unusual_articles","Wikipedia: Unusual Articles","ideas","The weirdest of Wikipedia"],
    ["https://news.ycombinator.com/best","Hacker News: Best","ideas","Top tech links this week"],
    ["https://www.thisiscolossal.com/","Colossal","ideas","Art, craft and design"],
    ["https://distill.pub/","Distill","ideas","Clear AI research, interactive"],
    ["https://apod.nasa.gov/apod/","NASA Picture of the Day","ideas","A space photo, explained"],
    ["https://esahubble.org/images/","Hubble Images","ideas","Hubble's best photos"],
    ["https://www.etymonline.com/","Etymonline","ideas","Where words come from"],
    ["https://radio.garden/","Radio Garden","world","Spin the globe, hear live radio"],
    ["https://window-swap.com/","WindowSwap","world","Look out a stranger's window"],
    ["https://drivefromhome.com/","Drive & Listen","world","Drive a city with local radio"],
    ["https://citiesandmemory.com/","Cities and Memory","world","Sound map of the world"],
    ["https://randomstreetview.com/","Random Street View","world","Drop somewhere on Earth"],
    ["https://earth.nullschool.net/","earth (nullschool)","world","Live global wind and ocean"],
    ["https://www.windy.com/","Windy","world","Gorgeous live weather map"],
    ["https://www.lightningmaps.org/","LightningMaps","world","Lightning strikes, live"],
    ["https://www.submarinecablemap.com/","Submarine Cable Map","world","The internet's undersea wires"],
    ["https://www.flightradar24.com/","Flightradar24","world","Every plane in the sky"],
    ["https://www.marinetraffic.com/","MarineTraffic","world","Every ship at sea"],
    ["https://www.thetruesize.com/","The True Size Of","world","Drag countries, fix map lies"],
    ["https://nuclearsecrecy.com/nukemap/","NUKEMAP","world","Sobering: blast size on your city"],
    ["https://earthquake.usgs.gov/earthquakes/map/","USGS Earthquakes","world","Quakes happening now"],
    ["https://earth.google.com/web/","Google Earth","world","Fly anywhere"],
    ["https://www.oldmapsonline.org/","Old Maps Online","world","Historic maps of anywhere"],
    ["https://www.runningreality.org/","Running Reality","world","History map, any year"],
    ["https://histography.io/","Histography","world","All of history on one timeline"],
    ["https://www.atlasobscura.com/","Atlas Obscura","world","Hidden wonders of the world"],
    ["https://www.tasteatlas.com/","TasteAtlas","world","World food map"],
    ["https://htwins.net/scale2/","Scale of the Universe","world","Zoom from quarks to galaxies"],
    ["https://joshworth.com/dev/pixelspace/pixelspace_solarsystem.html","If the Moon Were One Pixel","world","Scroll the solar system to scale"],
    ["https://eyes.nasa.gov/apps/solar-system/","NASA Eyes","world","Fly the real solar system"],
    ["https://stellarium.com/sky/","Stellarium Web","world","Tonight's sky, anywhere"],
    ["https://ourworldindata.org/","Our World in Data","world","How the world is really changing"],
    ["https://www.gapminder.org/tools/","Gapminder","world","Animated world statistics"],
    ["https://informationisbeautiful.net/","Information is Beautiful","world","Data, drawn well"],
    ["https://artsandculture.google.com/","Google Arts & Culture","world","Museums from your sofa"],
    ["https://www.rijksmuseum.nl/en/rijksstudio","Rijksmuseum","world","Zoom into Dutch masters"],
    ["https://www.wikiart.org/","WikiArt","world","250,000 artworks"],
    ["https://everynoise.com/","Every Noise at Once","world","Map of 6,000 music genres"],
    ["https://www.musicmap.info/","Musicmap","world","Family tree of popular music"],
    ["https://app.radiooooo.com/","Radiooooo","world","Music by country and decade"],
    ["https://www.music-map.com/","Music-Map","world","Find bands like ones you love"],
    ["https://www.literature-map.com/","Literature-Map","world","Find authors like ones you love"],
    ["https://www.myretrotvs.com/","My Retro TVs","world","Old TV channels by decade"],
    ["https://neal.fun/","neal.fun","play","Neal's whole wonderful site"],
    ["https://neal.fun/deep-sea/","The Deep Sea","play","Scroll to the ocean floor"],
    ["https://neal.fun/space-elevator/","Space Elevator","play","Ride up to space"],
    ["https://neal.fun/password-game/","The Password Game","play","Rules get absurd"],
    ["https://neal.fun/infinite-craft/","Infinite Craft","play","Combine elements, forever"],
    ["https://neal.fun/size-of-space/","The Size of Space","play","Feel how big things are"],
    ["https://www.geoguessr.com/","GeoGuessr","play","Where in the world are you?"],
    ["https://www.openguessr.com/","OpenGuessr","play","Free GeoGuessr-style game"],
    ["https://timeguessr.com/","TimeGuessr","play","Guess where and when a photo is"],
    ["https://travle.earth/","Travle","play","Daily path-across-countries puzzle"],
    ["https://worldle.teuteuf.fr/","Worldle","play","Guess the country shape"],
    ["https://contexto.me/","Contexto","play","Find the secret word by meaning"],
    ["https://semantle.com/","Semantle","play","Word guessing by meaning"],
    ["https://www.minutecryptic.com/","Minute Cryptic","play","One cryptic clue a day"],
    ["https://www.nytimes.com/games/connections","Connections","play","Group 16 words into 4"],
    ["https://www.nerdlegame.com/","Nerdle","play","Wordle for maths"],
    ["https://www.thewikigame.com/","The Wiki Game","play","Race between Wikipedia pages"],
    ["https://www.sporcle.com/","Sporcle","play","Endless trivia quizzes"],
    ["https://www.jetpunk.com/","JetPunk","play","Quizzes, mostly geography"],
    ["https://littlealchemy2.com/","Little Alchemy 2","play","Mix elements, discover the world"],
    ["https://www.akinator.com/","Akinator","play","It reads your mind"],
    ["https://sandspiel.club/","Sandspiel","play","Falling sand sandbox"],
    ["https://orb.farm/","Orb.farm","play","Build a tiny ecosystem"],
    ["https://maze.toys/","Maze Toys","play","Satisfying maze generators"],
    ["https://www.drawasaurus.org/","Drawasaurus","play","Draw-and-guess with strangers"],
    ["https://lichess.org/","Lichess","play","Free chess, no ads"],
    ["https://play2048.co/","2048","play","The original sliding-tile game"],
    ["https://www.puzzlescript.net/","PuzzleScript","play","Tiny puzzle games, make your own"],
    ["https://www.koalastothemax.com/","Koalas to the Max","play","Mouse over circles"],
    ["https://musiclab.chromeexperiments.com/","Chrome Music Lab","make","Music toys for everyone"],
    ["https://artsandculture.google.com/experiment/blob-opera/AAHWrq360NcGbw","Blob Opera","make","Conduct singing blobs"],
    ["https://www.incredibox.com/","Incredibox","make","Beatbox band builder"],
    ["https://patatap.com/","Patatap","make","Press keys, make music and colour"],
    ["https://typatone.com/","Typatone","make","Type words, make melodies"],
    ["https://weavesilk.com/","Silk","make","Draw flowing symmetrical art"],
    ["https://thisissand.com/","This is Sand","make","Pour sand, make pictures"],
    ["https://excalidraw.com/","Excalidraw","make","Hand-drawn style whiteboard"],
    ["https://www.autodraw.com/","AutoDraw","make","Doodle, AI cleans it up"],
    ["https://jspaint.app/","JS Paint","make","Classic MS Paint, in the browser"],
    ["https://www.tinkercad.com/","Tinkercad","make","3D design for beginners"],
    ["https://thebookofshaders.com/","The Book of Shaders","make","Learn to paint with code"],
    ["https://www.shadertoy.com/","Shadertoy","make","Mind-bending GPU art"],
    ["https://www.instructables.com/","Instructables","make","Build almost anything"],
    ["https://www.supercook.com/","Supercook","make","Recipes from what you have"],
    ["https://mynoise.net/","myNoise","calm","Tunable background soundscapes"],
    ["https://asoftmurmur.com/","A Soft Murmur","calm","Mix rain, fire, wind"],
    ["https://www.rainymood.com/","Rainy Mood","calm","Rain sounds"],
    ["https://lofi.cafe/","lofi.cafe","calm","Lo-fi beats"],
    ["https://poolsuite.net/","Poolsuite","calm","Summer radio, retro desktop"],
    ["https://www.thequietplaceproject.com/","The Quiet Place","calm","90 seconds of quiet"],
    ["https://zoomquilt.org/","Zoomquilt","calm","Endless painted zoom"],
    ["https://kagi.com/smallweb","Kagi Small Web","small","A random post from a personal blog"],
    ["https://wiby.me/surprise/","Wiby Surprise","small","A random old-school web page"],
    ["https://marginalia-search.com/explore/random","Marginalia Random","small","Random small, quiet websites"],
    ["https://theforest.link/","The Forest","small","Random personal websites"],
    ["https://cloudhiker.net/","Cloudhiker","small","Today's StumbleUpon heir"],
    ["https://wikiroulette.co/","Wiki Roulette","small","A random Wikipedia article"],
    ["https://theuselessweb.com/","The Useless Web","small","A random pointless site"],
    ["https://www.reddit.com/r/InternetIsBeautiful/top/?t=all","r/InternetIsBeautiful","ideas","Best sites of all time"],
    ["https://www.reddit.com/r/WebGames/top/?t=all","r/WebGames","ideas","Best browser games"],
    ["https://www.reddit.com/r/UsefulWebsites/top/?t=all","r/UsefulWebsites","ideas","Handy sites"],
    ["https://www.reddit.com/r/DepthHub/top/?t=all","r/DepthHub","ideas","Reddit's most insightful comments"],
    ["https://www.reddit.com/r/educationalgifs/top/?t=all","r/educationalgifs","ideas","Learn something in 10 seconds"],
    ["https://www.reddit.com/r/coolguides/top/?t=week","r/coolguides","ideas","Useful one-image guides"],
    ["https://www.reddit.com/r/dataisbeautiful/top/?t=week","r/dataisbeautiful","ideas","Charts that tell stories"],
    ["https://www.reddit.com/r/MapPorn/top/?t=week","r/MapPorn","ideas","Fascinating maps"],
    ["https://www.reddit.com/r/todayilearned/top/?t=week","r/todayilearned","ideas","This week's best facts"],
    ["https://www.reddit.com/r/AskHistorians/top/?t=month","r/AskHistorians","ideas","Expert history answers"],
    ["https://www.reddit.com/r/Documentaries/top/?t=month","r/Documentaries","ideas","Docs worth watching"],
    ["https://www.reddit.com/r/listentothis/top/?t=week","r/listentothis","ideas","New music from small artists"],
  ];
  const WRITING = [
    ['https://aeon.co/feed.rss', 'ideas', 'Aeon'],
    ['https://psyche.co/feed.rss', 'ideas', 'Psyche'],
    ['https://www.quantamagazine.org/feed/', 'learn', 'Quanta'],
    ['https://nautil.us/feed', 'learn', 'Nautilus'],
    ['https://publicdomainreview.org/rss.xml', 'culture', 'Public Domain Review'],
    ['https://www.themarginalian.org/feed/', 'ideas', 'The Marginalian'],
    ['https://waitbutwhy.com/feed', 'ideas', 'Wait But Why'],
    ['https://fs.blog/feed/', 'ideas', 'Farnam Street'],
    ['https://www.atlasobscura.com/feeds/latest', 'world', 'Atlas Obscura'],
    ['https://www.smithsonianmag.com/rss/latest_articles/', 'world', 'Smithsonian'],
    ['https://bigthink.com/feed/', 'ideas', 'Big Think'],
    ['https://www.openculture.com/feed', 'culture', 'Open Culture'],
    ['https://pudding.cool/rss.xml', 'culture', 'The Pudding'],
    ['https://longreads.com/feed/', 'ideas', 'Longreads'],
    ['https://ciechanow.ski/atom.xml', 'learn', 'Bartosz Ciechanowski'],
  ];
  const YT = [
    ['UCsXVk37bltHxD1rDPwtNM8Q', 'Kurzgesagt'], ['UCHnyfMqiRRG1u-2MsSQLbXA', 'Veritasium'], ['UCYO_jab_esuFRV4b17AJtAw', '3Blue1Brown'],
    ['UC6nSFpj9HTCZ5t-N3Rm3-HA', 'Vsauce'], ['UC2C_jShtL725hvbm1arSV9w', 'CGP Grey'], ['UCBa659QWEk1AI4Tg--mrJ2A', 'Tom Scott'],
    ['UC6107grRI4m0o2-emgoDnAA', 'SmarterEveryDay'], ['UCoxcjq-8xIDTYp3uz647V5A', 'Numberphile'], ['UC9-y-6csu5WGm29I7JiwpnA', 'Computerphile'],
    ['UCsooa4yRKGN_zEE8iknghZA', 'TED-Ed'], ['UCY1kMZp36IQSyNx_9h4mpCg', 'Mark Rober'], ['UC9RM-iSvTu1uPJb8X5yp3EQ', 'Wendover'],
    ['UCR1IuLEqb6UEA_zQ81kwXfg', 'Real Engineering'], ['UCKzJFdi57J53Vr_BkTfN3uQ', 'Primer'], ['UCEIwxahdLz7bap-VDs9h35A', 'Steve Mould'],
    ['UCNIuvl7V8zACPpTmmNIqP2A', 'OverSimplified'], ['UCMOqf8ab-42UUQIdVoKwjlQ', 'Practical Engineering'], ['UCtYLUTtgS3k1Fg4y5tAhLbw', 'StatQuest'],
    ['UCUHW94eEFW7hkUMVaZz4eDg', 'minutephysics'],
  ];
  const RAW = 'https://raw.githubusercontent.com/';
  const SKIP_HEAD = /nomenclature|crypto|cloud serv|github related|go resources|russian|\bjobs?\b|startup|patent|financ|business|meeting|freelanc|resume|career|discord|twitter|reddit|spotify|e-?mail|shopping|file shar|apple device|related|please read|^note|motivation|profiles|economy/i;
  const DAY = 864e5;

  // weight = how often it comes up before your likes adjust it; ttl = how long its cache lasts.
  const SOURCES = [
    { id: 'curated', name: 'Hand-picked classics', about: 'The best of the web: your list plus favourites from r/InternetIsBeautiful and friends.', kind: 'builtin', weight: 3 },
    { id: 'mine', name: 'My sites', about: 'Sites you add yourself on this page.', kind: 'mine', weight: 2 },
    { id: 'wiki', name: "Wikipedia's best articles", about: 'A random featured or good article (about 50,000).', kind: 'direct', topic: 'learn', weight: 1.2,
      urls: ['https://en.wikipedia.org/wiki/Special:RandomInCategory/Featured_articles', 'https://en.wikipedia.org/wiki/Special:RandomInCategory/Good_articles'] },
    { id: 'hnbest', name: 'Hacker News: best stories', about: 'Stories with 500+ points, any year since 2008.', kind: 'hn', tags: 'story', min: 500, topic: 'ideas', weight: 1.5, ttl: 3 * DAY },
    { id: 'hnshow', name: 'Show HN: best projects', about: 'Things people built, with 150+ points.', kind: 'hn', tags: 'show_hn', min: 150, topic: 'tech', weight: 1.5, ttl: 3 * DAY },
    { id: 'writing', name: 'Great writing', about: WRITING.map((w) => w[2]).join(', ') + '.', kind: 'feeds', feeds: WRITING, weight: 1.5, ttl: 12 * 36e5 },
    { id: 'videos', name: 'Learning videos', about: YT.map((y) => y[1]).join(', ') + '.', kind: 'feeds', topic: 'video',
      feeds: YT.map(([id, n]) => [`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, 'video', n]), weight: 1, ttl: DAY },
    { id: 'kagi', name: 'Kagi Small Web', about: 'Fresh posts from personal blogs — the human web.', kind: 'feeds', feeds: [['https://kagi.com/api/v1/smallweb/feed/', 'small', 'Kagi Small Web']], weight: 1.2, ttl: 6 * 36e5 },
    { id: 'useful', name: 'Awesome Useful Websites', about: '~1,400 hand-curated sites (atakanaltok on GitHub).', kind: 'md', url: RAW + 'atakanaltok/awesome-useful-websites/main/README.md', topic: 'tools', weight: 1.2, ttl: 7 * DAY },
    { id: 'awesome', name: 'Awesome Websites', about: '~570 sites (StanForever on GitHub).', kind: 'md', url: RAW + 'StanForever/awesome-websites/master/README.md', topic: 'tools', weight: 0.8, ttl: 7 * DAY },
    { id: 'coolsites', name: 'Cool Sites', about: '~100 cool and useful sites (marcopaganini on GitHub).', kind: 'md', url: RAW + 'marcopaganini/coolsites/main/README.md', topic: 'play', weight: 0.8, ttl: 7 * DAY },
    { id: 'websites', name: 'gen.new Websites', about: '~300 sites: experiments, learning, tools.', kind: 'md', url: RAW + 'gendotnew/websites/master/readme.md', topic: 'tools', weight: 0.6, ttl: 7 * DAY },
    { id: 'yester', name: 'Yesterlinks', about: '~370 fun and personal sites (sadgrl.online).', kind: 'yester', url: RAW + 'sadgrlonline/yesterlinks/main/yesterlinks.json', weight: 0.8, ttl: 7 * DAY },
    { id: 'lobsters', name: 'Lobsters', about: "Today's best tech links.", kind: 'lobsters', topic: 'tech', weight: 0.5, ttl: 6 * 36e5 },
    { id: 'reddit', name: 'Reddit favourites', about: 'Top posts of r/InternetIsBeautiful, r/WebGames, r/UsefulWebsites, r/coolguides, r/educationalgifs, r/DepthHub. Reddit sometimes blocks this.',
      kind: 'reddit', weight: 1, ttl: DAY },
    { id: 'wiby', name: 'Wiby', about: 'A random old-school, lightweight web page.', kind: 'direct', topic: 'small', weight: 0.3, keep: true, urls: ['https://wiby.me/surprise/'] },
  ];

  // ---------------------------------------------------------------- helpers
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const host = (u) => {
    try {
      return new URL(u).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  };
  const base = (u) => host(u).split('.').slice(-2).join('.');
  function norm(u) {
    try {
      const x = new URL(u);
      x.hash = '';
      for (const k of [...x.searchParams.keys()]) if (/^(utm_|ref$|fbclid|gclid|mc_)/.test(k)) x.searchParams.delete(k);
      return (x.hostname.replace(/^www\./, '') + x.pathname.replace(/\/+$/, '') + x.search).toLowerCase();
    } catch {
      return String(u);
    }
  }
  function hash(s) {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }
  const key = (u) => hash(norm(u));
  function pickWeighted(list, w) {
    let total = 0;
    const ws = list.map((x) => {
      const v = Math.max(0, w(x));
      total += v;
      return v;
    });
    if (!total) return null;
    let r = Math.random() * total;
    for (let i = 0; i < list.length; i++) if ((r -= ws[i]) <= 0) return list[i];
    return list[list.length - 1];
  }
  const today = () => new Date().toISOString().slice(0, 10);
  const ago = (t) => {
    const s = (Date.now() - t) / 1000;
    if (s < 90) return 'just now';
    if (s < 5400) return Math.round(s / 60) + ' min ago';
    if (s < 129600) return Math.round(s / 3600) + ' h ago';
    return Math.round(s / 86400) + ' days ago';
  };

  // The floating button stays off until you turn it on (wBlock menu or Stumble home → Settings). The bar still comes with stumbled pages.
  const DEF = { summary: 'auto', toolbar: 'stumbled', position: 'bottom', shortcut: true, channel: '', explore: 0.12, off: {}, src: {} };
  async function settings() {
    const saved = await get('settings', {});
    if (!saved.v13) { if (saved.toolbar === 'smart') delete saved.toolbar; saved.v13 = true; await put('settings', saved); }   // 1.3: the old "button everywhere" default becomes off, once
    return { ...DEF, ...saved };
  }

  // ---------------------------------------------------------------- parsers
  function parseFeed(text, topic, label) {
    const out = [];
    try {
      const doc = new DOMParser().parseFromString(text, 'text/xml');
      for (const it of doc.querySelectorAll('item, entry')) {
        const l = [...it.children].filter((c) => c.localName === 'link');
        const alt = l.find((x) => x.getAttribute('href') && (!x.getAttribute('rel') || x.getAttribute('rel') === 'alternate'));
        const url = (alt?.getAttribute('href') || l[0]?.textContent || '').trim();
        const title = ([...it.children].find((c) => c.localName === 'title')?.textContent || '').trim();
        if (/^https?:/.test(url) && !/youtube\.com\/shorts\//.test(url)) out.push([url, title || host(url), topic, label, '']);
      }
    } catch {
      /* Not a feed. */
    }
    return out;
  }
  function parseMarkdown(md, fallback) {
    const out = [];
    let head = '';
    for (const line of md.split('\n')) {
      const h = line.match(/^#{2,4}\s+(.*)/);
      if (h) {
        head = h[1];
        continue;
      }
      if (SKIP_HEAD.test(head)) continue;
      const m = line.match(/^\s*[-*]\s+\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)\s*[:\-–—]?\s*(.*)/);
      if (!m || /shields\.io|\.(png|jpe?g|gif|svg)$/i.test(m[2])) continue;
      const name = m[1].replace(/https?:\/\/(www\.)?/, '').replace(/\/$/, '').replace(/[*_`]/g, '');
      const desc = m[3].replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`]|:[a-z_]+:/g, '').trim().slice(0, 140);
      out.push([m[2], name, classify(head, '') || classify(desc, fallback), desc, '']);
    }
    return out;
  }
  function parseAuto(text, topic, label) {
    const t = text.trim();
    if (t.startsWith('<')) return parseFeed(t, topic, label);
    if (t.startsWith('{') || t.startsWith('[')) {
      try {
        const j = JSON.parse(t);
        const arr = Array.isArray(j) ? j : j.items || j.links || [];
        return arr
          .map((x) => (typeof x === 'string' ? [x, host(x), topic, label, ''] : [x.url || x.link || x.href, x.title || x.name || '', topic, x.description || x.descr || label, '']))
          .filter((x) => /^https?:/.test(x[0] || ''));
      } catch {
        return [];
      }
    }
    const md = parseMarkdown(t, topic);
    if (md.length) return md;
    return (t.match(/https?:\/\/[^\s)"'<>]+/g) || []).map((u) => [u, host(u), topic, label, '']);
  }

  // ---------------------------------------------------------------- fetching sources
  async function fetchSource(src) {
    if (src.kind === 'feeds' || src.kind === 'custom') {
      const feeds = src.kind === 'custom' ? [[src.url, src.topic || 'small', src.name]] : src.feeds;
      const all = [];
      for (let i = 0; i < feeds.length; i += 20) {
        const part = await Promise.all(feeds.slice(i, i + 20).map(async ([u, t, n]) => {
          const text = await fetchText(u);
          return src.kind === 'custom' ? parseAuto(text, t, n) : parseFeed(text, t, n);
        }));
        part.forEach((p) => all.push(...p));
      }
      return all;
    }
    if (src.kind === 'md') return parseMarkdown(await fetchText(src.url), src.topic);
    if (src.kind === 'yester') {
      const cat = { fun: 'play', useful: 'tools', social: 'small', serious: 'learn', personal: 'small', healing: 'calm' };
      try {
        return JSON.parse(await fetchText(src.url)).map((x) => [x.url, x.title, cat[x.category] || 'small', x.descr || '', '']);
      } catch {
        return [];
      }
    }
    if (src.kind === 'hn') {
      const y0 = 2008 + Math.floor(Math.random() * (new Date().getFullYear() - 2007));
      const a = Math.floor(Date.UTC(y0, 0, 1) / 1000);
      const b = Math.floor(Date.UTC(y0 + 1, 0, 1) / 1000);
      const f = encodeURIComponent(`points>${src.min},created_at_i>${a},created_at_i<${b}`);
      const page = Math.floor(Math.random() * 3);
      let j = null;
      for (const p of [page, 0]) {
        try {
          j = JSON.parse(await fetchText(`https://hn.algolia.com/api/v1/search?tags=${src.tags}&numericFilters=${f}&hitsPerPage=100&page=${p}`));
        } catch {
          j = null;
        }
        if (j?.hits?.length) break;
      }
      return (j?.hits || [])
        .filter((h) => h.url)
        .map((h) => {
          const title = (h.title || '').replace(/^Show HN:\s*/i, '');
          return [h.url, title, classify(title, src.topic), `${h.points} points on Hacker News, ${y0}`, `https://news.ycombinator.com/item?id=${h.objectID}`];
        });
    }
    if (src.kind === 'lobsters') {
      try {
        return JSON.parse(await fetchText('https://lobste.rs/hottest.json'))
          .filter((x) => x.url)
          .map((x) => [x.url, x.title, classify(x.title, 'tech'), `Lobsters · ${x.tags.join(', ')}`, x.comments_url]);
      } catch {
        return [];
      }
    }
    if (src.kind === 'reddit') {
      const subs = [['InternetIsBeautiful', 'site'], ['WebGames', 'site'], ['UsefulWebsites', 'site'], ['coolguides', 'post'], ['educationalgifs', 'post'], ['DepthHub', 'site']];
      const t = ['year', 'all', 'month'][Math.floor(Math.random() * 3)];
      const all = [];
      for (const [sub, mode] of subs) {
        try {
          const j = JSON.parse(await fetchText(`https://www.reddit.com/r/${sub}/top.json?t=${t}&limit=100&raw_json=1`));
          for (const c of j.data.children) {
            const d = c.data;
            const permalink = 'https://www.reddit.com' + d.permalink;
            const ext = d.url && !/reddit\.com|redd\.it|imgur|i\.redd/.test(d.url) && !d.is_self;
            const url = mode === 'site' && ext ? d.url : permalink;
            const topic = sub === 'WebGames' ? 'play' : sub === 'UsefulWebsites' ? 'tools' : classify(d.title, sub === 'InternetIsBeautiful' ? 'play' : 'learn');
            all.push([url, d.title, topic, `r/${sub} · ${d.score} upvotes`, permalink]);
          }
        } catch {
          /* Blocked or offline. */
        }
      }
      return all;
    }
    return [];
  }

  const CAP = 4000;
  async function refresh(src, force) {
    if (!['feeds', 'md', 'yester', 'hn', 'lobsters', 'reddit', 'custom'].includes(src.kind)) return null;
    const pk = 'pool:' + src.id;
    const pool = await get(pk, null);
    const lock = await get('lock:' + src.id, 0);
    if (!force && Date.now() - lock < 90000) return pool;
    await put('lock:' + src.id, Date.now());
    const items = await fetchSource(src);
    const seen = new Set(await get('seen', []));
    const known = new Set();
    const merged = [];
    for (const it of [...items, ...(pool?.items || [])]) {
      const k = key(it[0]);
      if (known.has(k) || seen.has(k)) continue;
      known.add(k);
      merged.push(it);
    }
    const next = { at: items.length ? Date.now() : pool?.at || 0, tried: Date.now(), ok: items.length > 0, got: items.length, items: merged.slice(0, CAP) };
    await put(pk, next);
    await put('lock:' + src.id, 0);
    return next;
  }
  async function allSources() {
    const custom = await get('custom', []);
    return [...SOURCES, ...custom.map((c) => ({ ...c, kind: 'custom', weight: c.weight || 1.2, ttl: DAY }))];
  }
  function stale(src, pool, seen) {
    if (!['feeds', 'md', 'yester', 'hn', 'lobsters', 'reddit', 'custom'].includes(src.kind)) return false;
    if (!pool) return true;
    if (Date.now() - (pool.tried || 0) > (pool.ok ? src.ttl || DAY : 36e5) - 1) return true;
    if (src.kind === 'hn' || src.kind === 'reddit') {
      let left = 0;
      for (const it of pool.items) if (!seen.has(key(it[0])) && ++left > 25) break;
      return left <= 25;
    }
    return false;
  }
  /** Refresh up to `max` stale sources in the background (one tab at a time thanks to the locks). */
  async function refreshStale(max = 2) {
    const [srcs, seenArr, s] = await Promise.all([allSources(), get('seen', []), settings()]);
    const seen = new Set(seenArr);
    let n = 0;
    for (const src of srcs) {
      if (n >= max) break;
      if (s.src[src.id] === false) continue;
      const pool = await get('pool:' + src.id, null);
      if (stale(src, pool, seen)) {
        n++;
        await refresh(src);
      }
    }
  }

  // ---------------------------------------------------------------- picking (the "learning" part)
  async function pickNext(channel) {
    const [s, prefs, seenArr, blocked, mine, srcs] = await Promise.all([settings(), get('prefs', { t: {}, s: {} }), get('seen', []), get('blocked', []), get('mine', []), allSources()]);
    const ch = channel ?? s.channel;
    const seen = new Set(seenArr);
    const block = new Set(blocked);
    const explore = Math.random() < s.explore;
    const tw = (t) => (s.off[t] ? 0 : explore ? 1 : prefs.t[t] || 1);
    const ok = (it) => (!ch || it[2] === ch) && !s.off[it[2]] && !seen.has(key(it[0])) && !block.has(host(it[0]));
    const pools = {};
    await Promise.all(srcs.map(async (src) => {
      if (s.src[src.id] === false) return;
      if (src.kind === 'builtin') pools[src.id] = CURATED;
      else if (src.kind === 'mine') pools[src.id] = mine;
      else if (src.kind !== 'direct') pools[src.id] = (await get('pool:' + src.id, null))?.items || [];
    }));
    const cands = [];
    for (const src of srcs) {
      if (s.src[src.id] === false) continue;
      if (src.kind === 'direct') {
        if ((!ch || src.topic === ch) && !s.off[src.topic]) cands.push({ src, direct: true });
        continue;
      }
      const elig = (pools[src.id] || []).filter(ok);
      if (elig.length) cands.push({ src, elig });
    }
    const chosen = pickWeighted(cands, (c) => {
      const sw = c.src.weight * (explore ? 1 : prefs.s[c.src.id] || 1);
      if (c.direct) return sw * tw(c.src.topic);
      // A source's pull = its weight × how much you like the topics it still has to offer.
      const sample = c.elig.length > 60 ? Array.from({ length: 60 }, () => c.elig[Math.floor(Math.random() * c.elig.length)]) : c.elig;
      return sw * (sample.reduce((a, it) => a + tw(it[2]), 0) / sample.length);
    });
    if (!chosen) return null;
    if (chosen.direct) {
      const u = chosen.src.urls[Math.floor(Math.random() * chosen.src.urls.length)];
      return { u, title: chosen.src.name, topic: chosen.src.topic, src: chosen.src.id, desc: chosen.src.about, c: '', direct: true, keep: !!chosen.src.keep };
    }
    const it = pickWeighted(chosen.elig, (x) => tw(x[2]));
    return { u: it[0], title: it[1], topic: it[2], src: chosen.src.id, desc: it[3] || '', c: it[4] || '' };
  }

  async function record(it) {
    const [seen, hist, days] = await Promise.all([get('seen', []), get('history', []), get('days', {})]);
    if (!it.direct) {
      seen.push(key(it.u));
      if (seen.length > 60000) seen.splice(0, seen.length - 60000);
    }
    hist.unshift({ u: it.u, title: it.title, topic: it.topic, src: it.src, at: Date.now(), r: 0 });
    if (hist.length > 1500) hist.length = 1500;
    days[today()] = (days[today()] || 0) + 1;
    await Promise.all([put('seen', seen), put('history', hist), put('days', days), put('pending', { t: Date.now(), item: it })]);
  }

  /** Pick, remember, go. Tries harder (fetching sources now) when the cache has nothing for this channel. */
  async function stumble(channel, replace) {
    let it = await pickNext(channel);
    if (!it) {
      const srcs = await allSources();
      await Promise.race([Promise.all(srcs.map((x) => refresh(x, true))), new Promise((r) => setTimeout(r, 12000))]);
      it = await pickNext(channel);
    }
    if (!it) return false;
    await record(it);
    if (replace) location.replace(it.u);
    else location.assign(it.u);
    return true;
  }

  // ---------------------------------------------------------------- likes, saves, blocks
  async function rate(item, r) {
    const prefs = await get('prefs', { t: {}, s: {} });
    const undo = item.r === r;
    const apply = (val, f) => clamp((val || 1) * f, 0.25, 4);
    // Undo the old rating first, then apply the new one.
    if (item.r) {
      prefs.t[item.topic] = apply(prefs.t[item.topic], item.r > 0 ? 1 / 1.15 : 1 / 0.85);
      prefs.s[item.src] = apply(prefs.s[item.src], item.r > 0 ? 1 / 1.1 : 1 / 0.9);
    }
    const nr = undo ? 0 : r;
    if (nr) {
      prefs.t[item.topic] = apply(prefs.t[item.topic], nr > 0 ? 1.15 : 0.85);
      prefs.s[item.src] = apply(prefs.s[item.src], nr > 0 ? 1.1 : 0.9);
    }
    const [hist, liked] = await Promise.all([get('history', []), get('liked', [])]);
    const h = hist.find((x) => x.u === item.u || x.u === item.landed);
    if (h) h.r = nr;
    const page = { u: location.href, title: document.title || item.title, topic: item.topic, src: item.src, at: Date.now() };
    const li = liked.findIndex((x) => x.u === page.u);
    if (nr > 0 && li < 0) liked.unshift(page);
    if (nr <= 0 && li >= 0) liked.splice(li, 1);
    await Promise.all([put('prefs', prefs), put('history', hist), put('liked', liked.slice(0, 5000))]);
    return nr;
  }
  async function savePage(item, note, sum) {
    const saved = await get('saved', []);
    const i = saved.findIndex((x) => x.u === location.href);
    const entry = { u: location.href, title: cleanTitle(document.title, metaOf('og:site_name')) || item?.title || location.href, topic: item?.topic || '', src: item?.src || '', at: Date.now(), note: note || '', sum: sum || '' };
    if (i >= 0) saved[i] = { ...saved[i], note: note ?? saved[i].note, sum: saved[i].sum || sum || '' };
    else saved.unshift(entry);
    await put('saved', saved);
  }
  async function unsavePage(u) {
    const saved = await get('saved', []);
    await put('saved', saved.filter((x) => x.u !== u));
  }
  async function isSaved(u) {
    return (await get('saved', [])).some((x) => x.u === u);
  }
  async function blockHost(h) {
    const b = await get('blocked', []);
    if (!b.includes(h)) b.push(h);
    await put('blocked', b);
  }

  // ---------------------------------------------------------------- this tab's stumble
  const TAB = 'stumble:item';
  let memItem = null;
  function tabItem() {
    try {
      return JSON.parse(sessionStorage.getItem(TAB) || 'null');
    } catch {
      return memItem;
    }
  }
  function setTabItem(it) {
    memItem = it;
    try {
      if (it) sessionStorage.setItem(TAB, JSON.stringify(it));
      else sessionStorage.removeItem(TAB);
    } catch {
      /* Storage blocked here. */
    }
  }
  /** Was this page opened by a stumble (or a link followed from one) a moment ago?
   *  Slow pages and redirect chains get 30 s; the claim stays open for that long so every hop keeps the toolbar. */
  async function claim() {
    const p = await get('pending', null);
    if (!p || !p.item) return null;
    if (Date.now() - p.t > 30000) return null;
    const it = { ...p.item };
    if (it.direct || p.carry || base(it.u) !== base(location.href)) it.landed = location.href;
    return it;
  }

  // ---------------------------------------------------------------- icons (24-px line icons, drawn with DOM calls so strict sites can't block them)
  const ICONS = {
    shuffle: 'M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5',
    up: 'M7 10v12M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z',
    down: 'M17 14V2M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z',
    bookmark: 'M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
    info: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM12 16v-4M12 8h.01',
    clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM12 7v5l3 2',
    chat: 'M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.8-.9L3 21l1.9-5.2A8.4 8.4 0 0 1 12 3.1a8.4 8.4 0 0 1 9 8.4z',
    more: 'M12 12h.01M19 12h.01M5 12h.01',
    chevron: 'M6 9l6 6 6-6',
    x: 'M18 6 6 18M6 6l12 12',
    home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
    ban: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM5.6 5.6l12.8 12.8',
    link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
    move: 'M8 3v18M4 7l4-4 4 4M16 21V3M20 17l-4 4-4-4',
    eyeoff: 'M10.7 5.1A9.7 9.7 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.2 3.1M6.6 6.6C3.6 8.5 2 12 2 12s3.5 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20',
    check: 'M20 6 9 17l-5-5',
    sparkles: 'M12 3l1.8 4.9L19 10l-5.2 1.9L12 17l-1.8-5.1L5 10l5.2-2.1zM19 15.5l.8 1.9 1.9.8-1.9.7-.8 2-.7-2-2-.7 2-.8z',
    learn: 'M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2zM22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z',
    ideas: 'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.1v.2h6v-.2c0-.8.4-1.6 1-2.1A7 7 0 0 0 12 2z',
    tech: 'M16 18l6-6-6-6M8 6l-6 6 6 6',
    world: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z',
    culture: 'M12 2a10 10 0 0 0 0 20c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4a4.6 4.6 0 0 0 4.6-4.6C22 5.9 17.5 2 12 2zM7.5 12h.01M9.5 7.5h.01M14.5 7.5h.01',
    play: 'M6 12h4M8 10v4M15 13h.01M18 11h.01M17.3 5H6.7a4 4 0 0 0-4 3.4l-.9 6.4a2.5 2.5 0 0 0 4.3 2L8 15h8l1.9 1.8a2.5 2.5 0 0 0 4.3-2l-.9-6.4a4 4 0 0 0-4-3.4z',
    make: 'M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5zM15 5l4 4',
    video: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM10 8.5l5.5 3.5-5.5 3.5z',
    small: 'M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10zM2 21c0-3 1.9-5.4 5.1-6',
    tools: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z',
    calm: 'M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z',
  };
  const NS = 'http://www.w3.org/2000/svg';
  function icon(name, size = 18) {
    const s = document.createElementNS(NS, 'svg');
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', ICONS[name] || '');
    s.appendChild(p);
    return s;
  }
  /** Same icon as markup, for the home page (our own page on example.com). */
  const iconSVG = (name, size = 18) =>
    `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name] || ''}"/></svg>`;
  /** Tiny element builder: el('button', { class: 'x', title: 'y', onclick }, child, 'text'). No innerHTML anywhere. */
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    return n;
  }
  const hue = (s) => parseInt(hash(s || 'x'), 36) % 360;

  // ---------------------------------------------------------------- page summary (worked out here from the page itself; nothing is sent anywhere)
  const STOP = new Set(("the and for that with this from have are was were been their they them there which would could should about into than then when what where will your you our has had not but all can its also more most some such other only over very just like these those each many much how who why does did being because while after before between through during under again further once here both same own any may might must upon said says one two new use used using get make made way well even still back first last time year years people thing things really").split(' '));
  function metaOf(...names) {
    for (const n of names) {
      const v = document.querySelector(`meta[property="${n}"],meta[name="${n}"],meta[itemprop="${n}"]`)?.getAttribute('content')?.trim();
      if (v) return v;
    }
    return '';
  }
  /** The element holding the page's main text. */
  function mainBlock() {
    let best = null;
    let bestLen = 0;
    const len = (c) => [...c.querySelectorAll('p')].reduce((a, p) => a + (p.textContent || '').length, 0);
    for (const c of document.querySelectorAll('article, [role=main], main, .mw-parser-output, .post-content, .entry-content, .article-body, .post-body, #content')) {
      const l = len(c);
      if (l > bestLen) [best, bestLen] = [c, l];
    }
    if (bestLen < 400) {
      const by = new Map();
      for (const p of document.querySelectorAll('p')) {
        const t = (p.textContent || '').length;
        if (t > 80 && p.parentElement) by.set(p.parentElement, (by.get(p.parentElement) || 0) + t);
      }
      for (const [k, v] of by) if (v > bestLen) [best, bestLen] = [k, v];
    }
    return best;
  }
  function paragraphsOf(root) {
    if (!root) return [];
    return [...root.querySelectorAll('p, li')]
      .filter((p) => !p.closest('nav,footer,aside,header,form,figure,table,.comments,#comments,[role=navigation],[aria-hidden=true],.infobox,.reflist,.navbox') && p.checkVisibility?.() !== false)
      .map((p) => (p.textContent || '').replace(/\[(?:[a-z]|\d+|note \d+|citation needed)\]/gi, '').replace(/\s+/g, ' ').trim())
      .filter((t) => t.length >= 60);
  }
  const sentencesOf = (t) => (t.match(/[^.!?]+[.!?]+["”’)]?(?=\s+["“(]?[A-Z0-9]|\s*$)/g) || []).map((x) => x.trim()).filter((x) => x.length >= 40 && x.length <= 320 && /^["“(]?[A-Z0-9]/.test(x));
  const fmtDate = (d) => {
    const t = Date.parse(d);
    return Number.isNaN(t) ? '' : new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  };
  /** "Octopus - Wikipedia" → "Octopus": drop a trailing " - Site" when it names this site. */
  function cleanTitle(t, site) {
    t = (t || '').trim();
    const m = t.match(/^(.{2,}?)\s+[-–—|·:]\s+([^-–—|·:]{2,40})$/);
    if (!m) return t;
    const tail = m[2].toLowerCase().replace(/[^a-z0-9]/g, '');
    const h = location.hostname.toLowerCase().replace(/[^a-z0-9]/g, '');
    const sn = (site || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return tail && (h.includes(tail) || (sn && (sn.includes(tail) || tail.includes(sn)))) ? m[1] : t;
  }
  /** { title, desc, site, author, date, points[3], minutes, kind } from the page in front of you. */
  function summarize() {
    const site = metaOf('og:site_name', 'application-name') || host(location.href);
    const title = cleanTitle(metaOf('og:title') || document.title || '', site);
    // Descriptions often end in creator links ("…Help fund: https://…"): keep the prose.
    let desc = metaOf('og:description', 'twitter:description', 'description').replace(/\s+/g, ' ').replace(/\s*(?:\S*https?:\/\/|www\.).*$/, '').replace(/([a-z])\?([A-Z])/g, '$1? $2').trim().replace(/(^|[.!?])\s*[^.!?]*:$/, '$1').trim();
    const author = metaOf('author', 'article:author', 'parsely-author', 'sailthru.author');
    const date = metaOf('article:published_time', 'datePublished', 'uploadDate', 'parsely-pub-date', 'date') || document.querySelector('article time[datetime], time[datetime]')?.getAttribute('datetime') || '';
    const paras = paragraphsOf(mainBlock());
    const text = paras.join(' ');
    const words = text ? text.split(/\s+/).length : 0;
    let points = [];
    if (/(^|\.)wikipedia\.org$/.test(location.hostname)) {
      // Wikipedia: the opening lines, minus pronunciation and etymology brackets.
      points = sentencesOf(paras.slice(0, 3).join(' ').replace(/\s*\([^()]*\)/g, '').replace(/\s+([,.;])/g, '$1')).slice(0, 3);
      if (!desc || desc.length < 60) desc = '';
    } else if (words > 150) {
      const sents = [];
      paras.slice(0, 120).forEach((p, pi) => sentencesOf(p).forEach((x, si) => sents.push({ x, pi, si })));
      const freq = {};
      for (const w of text.toLowerCase().match(/[a-z][a-z'-]{3,}/g) || []) if (!STOP.has(w)) freq[w] = (freq[w] || 0) + 1;
      const tw = new Set((title.toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !STOP.has(w)));
      const dl = desc.toLowerCase();
      const once = new Set();
      for (const it of sents) {
        const ws = it.x.toLowerCase().match(/[a-z][a-z'-]{3,}/g) || [];
        let sc = 0;
        for (const w of ws) if (!STOP.has(w)) sc += Math.min(freq[w] || 0, 12) + (tw.has(w) ? 4 : 0);
        it.score = (sc / Math.sqrt(ws.length + 1)) * (it.pi === 0 ? 1.5 : it.pi < 3 ? 1.2 : 1) * (it.si === 0 ? 1.15 : 1);
        if (dl && dl.includes(it.x.slice(0, 50).toLowerCase())) it.score = 0; // Already said by the description.
        if (once.has(it.x)) it.score = 0;
        once.add(it.x);
      }
      points = sents.sort((a, b) => b.score - a.score).slice(0, 3).filter((a) => a.score > 0).sort((a, b) => a.pi - b.pi || a.si - b.si).map((a) => a.x);
    }
    const dur = metaOf('duration').match(/PT(?:(\d+)H)?(?:(\d+)M)?/);
    const video = /youtube\.com\/watch|vimeo\.com\/\d|ted\.com\/talks\//.test(location.href);
    const minutes = video && dur ? (+dur[1] || 0) * 60 + (+dur[2] || 0) : words > 150 ? Math.max(1, Math.round(words / 230)) : 0;
    const wiki = /(^|\.)wikipedia\.org$/.test(location.hostname);
    const kind = video ? 'Video' : wiki ? 'Encyclopedia' : words < 150 ? 'Interactive site' : minutes >= 12 ? 'Long read' : 'Article';
    const cut = (t, n) => (t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t);
    return { title, desc: cut(desc, 320), site, author: cut(author, 50), date: fmtDate(date), points: points.map((x) => cut(x, 260)), minutes, kind };
  }

  // ---------------------------------------------------------------- toolbar
  const CSS = `
  :host{all:initial!important;position:fixed!important;inset:0 auto auto 0!important;width:0!important;height:0!important;margin:0!important;padding:0!important;border:0!important;background:none!important;overflow:visible!important;display:block!important;z-index:2147483647!important;color-scheme:light dark}
  *{box-sizing:border-box;margin:0;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Inter",system-ui,sans-serif;font-size:13px;line-height:1.25;letter-spacing:-.005em;-webkit-font-smoothing:antialiased}
  svg{display:block;flex:none}
  .dock{--bg:rgba(24,24,27,.9);--fg:#f4f4f5;--mute:#a1a1aa;--line:rgba(255,255,255,.09);--hover:rgba(255,255,255,.08);--press:rgba(255,255,255,.14);--pop:rgba(28,28,32,.97);
    --accent:#6d6afe;--accent2:#a855f7;--like:#30d158;--dis:#ff6961;--save:#ffcc00;
    position:fixed;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;color:var(--fg)}
  @media (prefers-color-scheme:light){.dock{--bg:rgba(255,255,255,.9);--fg:#18181b;--mute:#71717a;--line:rgba(0,0,0,.08);--hover:rgba(0,0,0,.05);--press:rgba(0,0,0,.09);--pop:rgba(255,255,255,.96);--save:#e0a800;--like:#1fa64a;--dis:#e5484d}}
  .dock.bottom{bottom:16px;flex-direction:column-reverse}.dock.top{top:12px}
  .glass{pointer-events:auto;background:var(--bg);-webkit-backdrop-filter:blur(24px) saturate(1.8);backdrop-filter:blur(24px) saturate(1.8);
    border:1px solid var(--line);box-shadow:0 1px 0 rgba(255,255,255,.06) inset,0 12px 32px -8px rgba(0,0,0,.35),0 2px 6px rgba(0,0,0,.12)}
  .bar{display:flex;align-items:center;gap:2px;height:48px;padding:5px;border-radius:999px;max-width:min(880px,calc(100vw - 24px));animation:rise .35s cubic-bezier(.2,.9,.3,1.2)}
  @keyframes rise{from{transform:translateY(10px) scale(.97)}}
  .top .bar{animation-name:drop}@keyframes drop{from{transform:translateY(-10px) scale(.97)}}
  button,a.btn{all:unset;position:relative;display:inline-flex;align-items:center;justify-content:center;gap:7px;height:38px;min-width:38px;padding:0 10px;border-radius:999px;color:inherit;cursor:default;white-space:nowrap;transition:background .15s,transform .1s,color .15s}
  button:hover,a.btn:hover{background:var(--hover)}button:active,a.btn:active{background:var(--press);transform:scale(.95)}
  button:focus-visible,a.btn:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
  .go{background:linear-gradient(135deg,var(--accent),var(--accent2));color:#fff;font-weight:600;padding:0 14px 0 12px;box-shadow:0 4px 14px -4px rgba(109,106,254,.7),0 0 0 1px rgba(255,255,255,.12) inset}
  .go:hover{background:linear-gradient(135deg,#7b78ff,#b56cf8)}
  .go kbd{font:500 11px ui-monospace,SFMono-Regular,monospace;opacity:.75;background:rgba(255,255,255,.18);padding:2px 5px;border-radius:5px}
  .go.busy svg{animation:spin .8s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
  .chan{color:var(--mute);padding:0 8px 0 10px;font-weight:500}.chan:hover{color:var(--fg)}.chan .lbl{max-width:120px;overflow:hidden;text-overflow:ellipsis}
  .sep{width:1px;height:22px;background:var(--line);margin:0 4px;flex:none}
  .more svg path{stroke-width:3}
  .ic{color:var(--mute);padding:0}.ic:hover{color:var(--fg)}
  .like.on{color:var(--like)}.dis.on{color:var(--dis)}.save.on{color:var(--save)}
  .on svg{fill:currentColor;fill-opacity:.22}
  .info{display:flex;align-items:center;gap:10px;min-width:0;max-width:320px;padding:0 6px 0 4px}
  .fav{width:26px;height:26px;border-radius:8px;flex:none;display:grid;place-items:center;font-weight:700;font-size:12px;color:#fff;overflow:hidden}
  .fav img{width:18px;height:18px}
  .txt{display:flex;flex-direction:column;min-width:0}
  .txt b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .txt span{color:var(--mute);font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px;transition:opacity .2s}
  [data-tip]:hover::after{content:attr(data-tip);position:absolute;bottom:calc(100% + 10px);left:50%;transform:translateX(-50%);background:var(--pop);color:var(--fg);border:1px solid var(--line);
    padding:5px 8px;border-radius:8px;font-size:12px;font-weight:500;white-space:nowrap;pointer-events:none;box-shadow:0 6px 18px rgba(0,0,0,.25);animation:fade .15s .35s both}
  .top [data-tip]:hover::after{bottom:auto;top:calc(100% + 10px)}
  @keyframes fade{from{opacity:0;transform:translateX(-50%) translateY(3px)}}
  .pop{display:none;pointer-events:auto;border-radius:16px;padding:6px;background:var(--pop);animation:fade2 .16s ease-out}
  @keyframes fade2{from{transform:translateY(6px) scale(.98)}}
  .pop.show{display:flex}
  .menu,.chans{flex-direction:column;min-width:240px}
  .menu button,.chans button{justify-content:flex-start;gap:10px;height:36px;border-radius:10px;padding:0 10px;color:var(--fg)}
  .menu button svg,.chans button svg{color:var(--mute)}
  .chans{width:440px;max-width:calc(100vw - 24px);gap:2px}
  .chans.show{display:grid;grid-template-columns:1fr 1fr}
  .chans button.sel{background:var(--hover)}.chans button.sel::after{content:"";margin-left:auto;width:6px;height:6px;border-radius:3px;background:var(--accent)}
  .note{align-items:center;gap:6px;padding:6px 6px 6px 14px;border-radius:999px}
  .sum{flex-direction:column;align-items:stretch;gap:12px;width:min(620px,calc(100vw - 24px));max-height:min(60vh,520px);overflow:auto;padding:16px 18px;border-radius:20px}
  .sh{display:flex;gap:12px;align-items:center}
  .sh .fav{width:34px;height:34px;border-radius:10px;font-size:14px}.sh .fav img{width:22px;height:22px}
  .sh .tt{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
  .sh .tt b{font-size:15px;font-weight:650;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .chipsrow{display:flex;flex-wrap:wrap;gap:6px}
  .tag{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:500;color:var(--mute);background:var(--hover);padding:3px 8px;border-radius:999px}
  .tag svg{width:12px;height:12px}
  .sum .x{height:30px;min-width:30px;color:var(--mute);align-self:flex-start}
  .lead{font-size:14px;line-height:1.5;color:var(--fg)}
  .pts{display:flex;flex-direction:column;gap:8px;padding:0;list-style:none}
  .pts li{display:flex;gap:10px;font-size:13.5px;line-height:1.5;color:var(--fg)}
  .pts li::before{content:"";flex:none;width:6px;height:6px;margin-top:7px;border-radius:3px;background:linear-gradient(135deg,var(--accent),var(--accent2))}
  .lbl2{font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--mute)}
  .why{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--mute);border-top:1px solid var(--line);padding-top:12px}
  .why svg{color:var(--accent)}.why span{flex:1;min-width:0}
  .why a{color:var(--accent);text-decoration:none;font-weight:500;white-space:nowrap}
  .info{cursor:default;border-radius:999px}.info:hover{background:var(--hover)}
  .note input{all:unset;width:320px;max-width:60vw;height:34px;color:var(--fg)}
  .note input::placeholder{color:var(--mute)}
  .note .ok{background:var(--fg);color:var(--bg);font-weight:600;padding:0 14px}
  .mini{position:fixed;right:18px;bottom:18px;pointer-events:auto;display:none;align-items:center;height:44px;min-width:44px;padding:0 13px;gap:8px;border-radius:999px;
    background:linear-gradient(135deg,var(--accent),var(--accent2));color:#fff;font-weight:600;box-shadow:0 8px 24px -6px rgba(109,106,254,.65),0 0 0 1px rgba(255,255,255,.15) inset;animation:rise .3s ease-out}
  .mini .lbl{max-width:0;overflow:hidden;transition:max-width .25s ease;white-space:nowrap}
  .mini:hover .lbl{max-width:120px}
  .mini.busy svg{animation:spin .8s linear infinite}
  .hide-x{position:fixed;right:12px;bottom:56px;display:none;pointer-events:auto;height:22px;min-width:22px;padding:0;border-radius:11px;background:var(--pop);color:var(--mute);border:1px solid var(--line)}
  .solo .hide-x,.min .hide-x{display:inline-flex}.hide-x{opacity:.7}.hide-x:hover{opacity:1}
  .dock.min .bar,.dock.min .pop,.dock.solo .bar,.dock.solo .pop{display:none!important}
  .dock.min .mini,.dock.solo .mini{display:inline-flex}
  .dock.min,.dock.solo{transform:none;inset:0;left:0}
  @media print{.dock{display:none}}`;

  let bar = null;
  let sheet = null;
  function styleShadow(root) {
    try {
      sheet = sheet || new CSSStyleSheet();
      if (!sheet.cssRules.length) sheet.replaceSync(CSS);
      root.adoptedStyleSheets = [sheet]; // Constructed sheets aren't blocked by a site's style CSP.
    } catch {
      root.appendChild(el('style', {}, CSS));
    }
  }
  const favOf = (u) => {
    const h = host(u);
    const box = el('div', { class: 'fav', style: `background:linear-gradient(135deg,hsl(${hue(h)} 70% 55%),hsl(${(hue(h) + 40) % 360} 70% 45%))` }, (h[0] || '?').toUpperCase());
    return box;
  };

  /** item = this tab's stumble (full bar) or null (just the small Stumble button). */
  async function mountBar(item) {
    if (bar?.isConnected) return;
    const s = await settings();
    const host_ = el('stumble-bar', { popover: 'manual' });
    const root = host_.attachShadow({ mode: 'open' });
    styleShadow(root);
    const cur = item || { u: location.href, title: document.title, topic: '', src: '' };
    let channel = s.channel || '';
    const chanLabel = () => (channel ? TOPICS[channel][1] : 'All interests');
    const chanIcon = () => (channel ? channel : 'sparkles');

    const goBtn = el('button', { class: 'go', 'data-tip': 'Next site' }, icon('shuffle'), el('span', {}, 'Stumble'), s.shortcut ? el('kbd', {}, '⌥S') : null);
    const chanBtn = el('button', { class: 'chan', 'data-tip': 'Channel' }, icon(chanIcon(), 16), el('span', { class: 'lbl' }, chanLabel()), icon('chevron', 14));
    const likeBtn = el('button', { class: 'ic like', 'data-tip': 'More like this', 'aria-label': 'Like' }, icon('up'));
    const disBtn = el('button', { class: 'ic dis', 'data-tip': 'Less like this', 'aria-label': 'Dislike' }, icon('down'));
    const saveBtn = el('button', { class: 'ic save', 'data-tip': 'Save', 'aria-label': 'Save' }, icon('bookmark'));
    const titleEl = el('b');
    const metaEl = el('span');
    const favBox = el('div', { class: 'favwrap' }, favOf(location.href));
    const info = el('div', { class: 'info', 'data-tip': 'What is this page?' }, favBox, el('div', { class: 'txt' }, titleEl, metaEl));
    const infoBtn = el('button', { class: 'ic infob', 'data-tip': 'What is this page?', 'aria-label': 'What is this page?' }, icon('info'));
    const sum = el('div', { class: 'pop sum glass', role: 'dialog', 'aria-label': 'About this page' });
    const cmBtn = el('a', { class: 'btn ic cm', target: '_blank', rel: 'noopener', 'data-tip': 'Discussion' }, icon('chat'));
    const moreBtn = el('button', { class: 'ic more', 'data-tip': 'More', 'aria-label': 'More' }, icon('more', 20));
    const minBtn = el('button', { class: 'ic min', 'data-tip': 'Minimise', 'aria-label': 'Minimise' }, icon('chevron'));
    const barEl = el('div', { class: 'bar glass', role: 'toolbar', 'aria-label': 'Stumble' },
      goBtn, chanBtn, el('span', { class: 'sep' }), likeBtn, disBtn, saveBtn, el('span', { class: 'sep' }), info, infoBtn, cmBtn, moreBtn, minBtn);

    const input = el('input', { placeholder: 'Why save it? What did you learn?', 'aria-label': 'Note' });
    const okBtn = el('button', { class: 'ok' }, 'Save');
    const note = el('div', { class: 'pop note glass' }, input, okBtn);
    const mItem = (ic, text, act) => el('button', { 'data-a': act }, icon(ic, 16), text);
    const menu = el('div', { class: 'pop menu glass' },
      mItem('home', 'Stumble home', 'home'), mItem('ban', `Never show ${host(location.href) || 'this site'}`, 'block'), mItem('link', 'Copy link', 'copy'),
      mItem('move', `Move to the ${s.position === 'top' ? 'bottom' : 'top'}`, 'pos'), mItem('eyeoff', item ? 'Hide in this tab' : 'Hide on this site', 'close'));
    const chans = el('div', { class: 'pop chans glass' },
      [['', 'sparkles', 'All interests']].concat(Object.entries(TOPICS).filter(([t]) => !s.off[t]).map(([t, [, n]]) => [t, t, n]))
        .map(([t, ic, n]) => el('button', { 'data-ch': t, class: t === channel ? 'sel' : '' }, icon(ic, 16), n)));
    const miniBtn = el('button', { class: 'mini', 'aria-label': 'Stumble' }, icon('shuffle'), el('span', { class: 'lbl' }, s.shortcut ? 'Stumble  ⌥S' : 'Stumble'));
    const xTip = item ? 'Stop stumbling in this tab' : 'Hide on this site';
    const hideX = el('button', { class: 'hide-x', 'data-tip': xTip, 'aria-label': xTip }, icon('x', 12));
    const dock = el('div', { class: `dock ${s.position === 'top' ? 'top' : 'bottom'}${item ? '' : ' solo'}` }, barEl, note, menu, chans, sum, miniBtn, hideX);
    root.appendChild(dock);

    const pops = [note, menu, chans, sum];
    let summary = null;
    const getSummary = () => {
      try {
        summary = summarize();
      } catch {
        summary = { title: document.title, desc: '', site: host(location.href), author: '', date: '', points: [], minutes: 0, kind: '' };
      }
      return summary;
    };
    const fillSummary = () => {
      const m = getSummary();
      const src = SOURCES.find((x) => x.id === cur.src);
      const tags = [
        m.kind && el('span', { class: 'tag' }, m.kind),
        m.minutes ? el('span', { class: 'tag' }, icon('clock', 12), m.kind === 'Video' ? `${m.minutes} min video` : `${m.minutes} min read`) : null,
        m.date && el('span', { class: 'tag' }, m.date),
        m.author && el('span', { class: 'tag' }, 'by ' + m.author),
        cur.topic && TOPICS[cur.topic] && el('span', { class: 'tag' }, icon(cur.topic, 12), TOPICS[cur.topic][1]),
      ];
      const fav = favOf(location.href);
      const im = favBox.querySelector('img');
      if (im) {
        fav.textContent = '';
        fav.style.background = 'rgba(255,255,255,.92)';
        fav.appendChild(el('img', { src: im.src, alt: '' }));
      }
      const why = item && !item.here
        ? [src?.name || (cur.src?.startsWith('c:') ? 'Your source' : ''), cur.desc && cur.desc !== src?.about ? cur.desc : src?.about].filter(Boolean).join(' · ')
        : '';
      const kids = [
        el('div', { class: 'sh' }, fav, el('div', { class: 'tt' }, el('b', {}, m.title || host(location.href)), el('span', { class: 'chipsrow' }, el('span', { class: 'tag' }, m.site), tags)),
          el('button', { class: 'x', 'aria-label': 'Close', onclick: () => sum.classList.remove('show') }, icon('x', 16))),
        m.desc ? el('p', { class: 'lead' }, m.desc) : null,
        m.points.length ? el('div', {}, el('div', { class: 'lbl2', style: 'margin-bottom:8px' }, 'Key points'), el('ul', { class: 'pts' }, m.points.map((x) => el('li', {}, x)))) : null,
        !m.desc && !m.points.length ? el('p', { class: 'lead' }, m.kind === 'Interactive site' ? 'This is an interactive or visual site. Open it up and play around.' : 'No summary on this page yet. Try again once it has finished loading.') : null,
        why ? el('div', { class: 'why' }, icon('sparkles', 16), el('span', {}, 'Why you got this: ' + why), cur.c ? el('a', { href: cur.c, target: '_blank', rel: 'noopener' }, 'Discussion') : null) : null,
      ];
      sum.replaceChildren(...kids.filter(Boolean));
    };
    const toggleSummary = (force) => {
      const open = force ?? !sum.classList.contains('show');
      closePops(sum);
      if (open) fillSummary();
      sum.classList.toggle('show', open);
    };
    const closePops = (except) => pops.forEach((p) => p !== except && p.classList.remove('show'));
    const label = () => {
      const src = SOURCES.find((x) => x.id === cur.src);
      const t = cleanTitle(cur.landed || !cur.title || cur.direct ? document.title || cur.title : cur.title, metaOf('og:site_name'));
      titleEl.textContent = (cur.carry ? '↳ ' : '') + (t || host(location.href));
      const parts = [TOPICS[cur.topic]?.[1], src?.name || (cur.src?.startsWith('c:') ? 'Your source' : ''), cur.desc && cur.desc !== src?.about ? cur.desc : ''];
      metaEl.textContent = parts.filter(Boolean).join(' · ') || host(location.href);
      cmBtn.style.display = cur.c ? '' : 'none';
      if (cur.c) cmBtn.href = cur.c;
      likeBtn.classList.toggle('on', cur.r === 1);
      disBtn.classList.toggle('on', cur.r === -1);
    };
    const toast = (msg) => {
      metaEl.textContent = msg;
      clearTimeout(toast.t);
      toast.t = setTimeout(label, 2600);
    };
    label();
    setTimeout(label, 1500);
    info.onclick = () => toggleSummary();
    infoBtn.onclick = () => toggleSummary();
    // Show what the page is about when you land on a stumble (once the page has settled).
    if (item && !item.here && !item.shown && s.summary === 'auto') {
      const show = () => {
        if (dock.classList.contains('min') || pops.some((p) => p.classList.contains('show'))) return;
        cur.shown = true;
        setTabItem(cur);
        toggleSummary(true);
      };
      if (document.readyState === 'complete') setTimeout(show, 1200);
      else window.addEventListener('load', () => setTimeout(show, 1200), { once: true });
      setTimeout(() => !cur.shown && show(), 6000);
    }
    // The site's own icon when it has one; a coloured letter otherwise.
    const ico = document.querySelector('link[rel~="icon"]')?.href || location.origin + '/favicon.ico';
    const img = el('img', { src: ico, alt: '' });
    img.onload = () => {
      if (img.naturalWidth > 1) {
        const f = favBox.firstChild;
        f.textContent = '';
        f.style.background = 'rgba(255,255,255,.92)';
        f.appendChild(img);
      }
    };
    isSaved(location.href).then((v) => saveBtn.classList.toggle('on', v));
    try {
      if (sessionStorage.getItem('stumble:min') === '1') dock.classList.add('min');
    } catch {}

    const busy = (on) => {
      goBtn.classList.toggle('busy', on);
      miniBtn.classList.toggle('busy', on);
      goBtn.querySelector('span').textContent = on ? 'Finding…' : 'Stumble';
    };
    const go = async () => {
      if (goBtn.classList.contains('busy')) return;
      busy(true);
      if (!(await stumble(channel))) {
        busy(false);
        toast(channel ? 'Nothing new in this channel yet. Try All interests.' : 'Nothing new right now. Check Sources on Stumble home.');
      }
    };
    goBtn.onclick = go;
    miniBtn.onclick = () => {
      if (item && dock.classList.contains('min')) {
        dock.classList.remove('min');
        try {
          sessionStorage.removeItem('stumble:min');
        } catch {}
      } else go();
    };
    minBtn.onclick = () => {
      closePops();
      dock.classList.add('min');
      try {
        sessionStorage.setItem('stumble:min', '1');
      } catch {}
    };
    hideX.onclick = async () => {
      if (item) {   // a stumbled tab: end it here, so the bar stops following links in this tab
        setTabItem(null);
        try {
          sessionStorage.removeItem('stumble:min');
        } catch {}
        await put('pending', null);
        host_.remove();
        return;
      }
      const hs = await get('hiddenSites', []);
      if (!hs.includes(location.hostname)) hs.push(location.hostname);
      await put('hiddenSites', hs);
      host_.remove();
    };
    chanBtn.onclick = () => {
      closePops(chans);
      chans.classList.toggle('show');
    };
    chans.onclick = async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      channel = b.dataset.ch;
      const st = await get('settings', {});
      st.channel = channel;
      await put('settings', st);
      chans.classList.remove('show');
      for (const x of chans.children) x.classList.toggle('sel', x.dataset.ch === channel);
      chanBtn.replaceChild(icon(chanIcon(), 16), chanBtn.firstChild);
      chanBtn.querySelector('.lbl').textContent = chanLabel();
      go();
    };
    likeBtn.onclick = async () => {
      cur.r = await rate(cur, 1);
      setTabItem(cur);
      label();
      if (cur.r === 1) toast('Liked. You will see more like this.');
    };
    disBtn.onclick = async () => {
      cur.r = await rate(cur, -1);
      setTabItem(cur);
      label();
      if (cur.r === -1) go();
    };
    saveBtn.onclick = async () => {
      if (saveBtn.classList.contains('on') && !note.classList.contains('show')) {
        await unsavePage(location.href);
        saveBtn.classList.remove('on');
        toast('Removed from saved');
        return;
      }
      const m0 = summary || getSummary();
      await savePage(cur, '', m0.desc || m0.points[0] || '');
      saveBtn.classList.add('on');
      closePops(note);
      note.classList.toggle('show');
      if (note.classList.contains('show')) setTimeout(() => input.focus(), 30);
    };
    const saveNote = async () => {
      const v = input.value.trim();
      await savePage(cur, v, (summary || getSummary()).desc || summary.points[0] || '');
      note.classList.remove('show');
      toast(v ? 'Saved with your note' : 'Saved');
      input.value = '';
    };
    okBtn.onclick = saveNote;
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') saveNote();
      if (e.key === 'Escape') note.classList.remove('show');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && sum.classList.contains('show')) sum.classList.remove('show');
    });
    moreBtn.onclick = () => {
      closePops(menu);
      menu.classList.toggle('show');
    };
    menu.onclick = async (e) => {
      const a = e.target.closest('button')?.dataset.a;
      menu.classList.remove('show');
      if (a === 'home') window.open(HOME, '_blank');
      if (a === 'block') {
        await blockHost(host(location.href));
        if (item) {
          cur.r = await rate(cur, -1);
          setTabItem(cur);
        }
        toast(`${host(location.href)} won't come up again`);
        setTimeout(go, 900);
      }
      if (a === 'copy') {
        try {
          await navigator.clipboard.writeText(location.href);
          toast('Link copied');
        } catch {
          toast(location.href);
        }
      }
      if (a === 'pos') {
        const st = await get('settings', {});
        st.position = s.position === 'top' ? 'bottom' : 'top';
        await put('settings', st);
        host_.remove();
        bar = null;
        mountBar(item);
      }
      if (a === 'close') {
        if (item) setTabItem(null);
        else hideX.onclick();
        host_.remove();
      }
    };
    // Click outside closes menus.
    document.addEventListener('pointerdown', (e) => {
      if (!e.composedPath().includes(host_)) closePops();
    }, true);
    if (s.shortcut) {
      document.addEventListener('keydown', (e) => {
        if (!host_.isConnected || !e.altKey || e.metaKey || e.ctrlKey || e.code !== 'KeyS') return;
        const t = e.composedPath()[0];
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        e.preventDefault();
        e.stopPropagation();
        go();
      }, true);
    }
    // Follow a link from a stumbled page and the toolbar comes with you.
    if (item) {
      document.addEventListener('click', (e) => {
        if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const a = e.composedPath().find((n) => n.tagName === 'A' && n.href);
        if (!a || (a.target && a.target !== '_self') || !/^https?:/.test(a.href) || new URL(a.href).origin === location.origin) return;
        put('pending', { t: Date.now(), carry: true, item: { ...cur, carry: true, r: 0, c: '', desc: '' } });
      }, true);
    }
    // Hide during full-screen video.
    const fs = () => (host_.style.display = document.fullscreenElement || document.webkitFullscreenElement ? 'none' : '');
    document.addEventListener('fullscreenchange', fs);
    document.addEventListener('webkitfullscreenchange', fs);

    bar = host_;
    // The top layer sits above everything a site can draw (dialogs, overlays, max z-index).
    const attach = () => {
      if (bar !== host_) return;
      const parent = document.body || document.documentElement;
      if (!parent) return;
      if (!host_.isConnected) parent.appendChild(host_);
      try {
        if (!host_.matches(':popover-open')) host_.showPopover();
      } catch {
        /* No popover support: z-index fallback. */
      }
    };
    attach();
    setInterval(attach, 1500);
  }

  // ---------------------------------------------------------------- wBlock toolbar menu
  function menu(s) {
    const reg = typeof GM_registerMenuCommand === 'function' ? GM_registerMenuCommand : G?.registerMenuCommand;
    if (!reg) return;
    const on = s && (s.toolbar === 'smart' || s.toolbar === 'always');
    try {
      reg.call(G, 'Stumble', () => stumble());
      reg.call(G, on ? 'Hide the floating button' : 'Show the floating button on every site', async () => {
        await put('settings', { ...(await get('settings', {})), toolbar: on ? 'stumbled' : 'smart', v13: true });
        location.reload();
      });
      reg.call(G, 'Save this page', () => savePage(tabItem(), ''));
      reg.call(G, 'Stumble home', () => window.open(HOME, '_blank'));
    } catch {
      /* No menu. */
    }
  }

  // ---------------------------------------------------------------- home page (example.com/#stumble-home)
  const HOME_CSS = `
  :root{--fg:#18181b;--mute:#71717a;--line:#e4e4e7;--bg:#fafafa;--card:#fff;--hover:#f4f4f5;--accent:#6d6afe;--accent2:#a855f7;--soft:#f1f0ff;--like:#1fa64a;--dis:#e5484d}
  @media (prefers-color-scheme:dark){:root{--fg:#f4f4f5;--mute:#a1a1aa;--line:#27272a;--bg:#09090b;--card:#131316;--hover:#1c1c20;--soft:#1c1b33;--like:#30d158;--dis:#ff6961}}
  *{box-sizing:border-box}html,body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.55 -apple-system,BlinkMacSystemFont,"SF Pro Text",Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
  svg{display:block;flex:none}
  main{max-width:1000px;margin:0 auto;padding:40px 28px 100px}
  header{display:flex;align-items:center;gap:14px}
  .logo{width:44px;height:44px;border-radius:13px;display:grid;place-items:center;color:#fff;background:linear-gradient(135deg,var(--accent),var(--accent2));box-shadow:0 8px 24px -8px rgba(109,106,254,.7)}
  h1{font-size:26px;letter-spacing:-.025em;margin:0;line-height:1.1}h1+span{display:block;color:var(--mute);font-size:14px}
  h2{font-size:15px;font-weight:600;margin:34px 0 12px;letter-spacing:-.01em}
  .mute{color:var(--mute)}.small{font-size:13px}
  nav{display:inline-flex;gap:2px;margin:28px 0 6px;padding:4px;border-radius:12px;background:var(--hover);flex-wrap:wrap}
  nav button{all:unset;padding:7px 14px;border-radius:9px;color:var(--mute);font-weight:500;font-size:14px;cursor:default;display:flex;gap:7px;align-items:center}
  nav button:hover{color:var(--fg)}nav button.on{color:var(--fg);background:var(--card);box-shadow:0 1px 3px rgba(0,0,0,.1),0 0 0 1px var(--line)}
  nav .n{font-size:12px;color:var(--mute);background:var(--bg);padding:0 6px;border-radius:6px}
  .hero{display:flex;gap:20px;align-items:center;flex-wrap:wrap;margin-top:26px;padding:26px;border-radius:20px;background:var(--card);border:1px solid var(--line)}
  .go{all:unset;display:inline-flex;gap:10px;align-items:center;background:linear-gradient(135deg,var(--accent),var(--accent2));color:#fff;font-weight:600;font-size:18px;padding:15px 26px;border-radius:14px;cursor:default;
    box-shadow:0 10px 30px -10px rgba(109,106,254,.8),0 0 0 1px rgba(255,255,255,.15) inset;transition:transform .1s,filter .15s}
  .go:hover{filter:brightness(1.08)}.go:active{transform:scale(.97)}
  code,.kbd{font:13px ui-monospace,SFMono-Regular,monospace;background:var(--hover);border:1px solid var(--line);padding:2px 7px;border-radius:7px}
  .btn{all:unset;display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);background:var(--card);padding:6px 12px;border-radius:9px;font-size:13px;font-weight:500;cursor:default;white-space:nowrap;transition:background .15s}
  .btn:hover{background:var(--hover)}.btn.pri{background:var(--fg);color:var(--bg);border-color:var(--fg)}.btn.pri:hover{opacity:.88}
  .btn.icon{padding:6px;color:var(--mute)}.btn.icon:hover{color:var(--dis)}
  .chips{display:flex;flex-wrap:wrap;gap:8px}
  .chip{all:unset;display:inline-flex;gap:7px;align-items:center;padding:7px 13px 7px 11px;border-radius:999px;border:1px solid var(--line);background:var(--card);cursor:default;font-size:14px;transition:all .15s}
  .chip svg{color:var(--mute)}.chip:hover{border-color:var(--accent)}
  .chip.on{background:var(--soft);border-color:var(--accent);color:var(--accent)}.chip.on svg{color:var(--accent)}
  .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:26px 0 0}
  .stat{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px 18px;display:flex;flex-direction:column;gap:4px}
  .stat svg{color:var(--accent);margin-bottom:6px}
  .stat b{font-size:26px;letter-spacing:-.03em;line-height:1.1;font-weight:650}
  .list{display:flex;flex-direction:column;gap:6px}
  .row{display:flex;gap:14px;align-items:center;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px 14px;transition:border-color .15s}
  .row:hover{border-color:color-mix(in srgb,var(--accent) 35%,var(--line))}
  .row .grow{flex:1;min-width:0}
  .av{width:34px;height:34px;border-radius:10px;flex:none;display:grid;place-items:center;font-weight:700;color:#fff;font-size:14px}
  .row a{color:var(--fg);text-decoration:none;font-weight:600;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.row a:hover{color:var(--accent)}
  .row .sub{color:var(--mute);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;gap:6px;align-items:center}
  .row .note{font-size:14px;margin-top:6px;background:var(--soft);padding:6px 10px;border-radius:9px;border-left:3px solid var(--accent)}
  .rate{display:flex}.rate.up{color:var(--like)}.rate.down{color:var(--dis)}
  .meter{height:6px;border-radius:3px;background:var(--hover);width:160px;overflow:hidden}.meter i{display:block;height:100%;border-radius:3px;background:linear-gradient(90deg,var(--accent),var(--accent2))}
  .ti{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;background:var(--soft);color:var(--accent);flex:none}
  input[type=text],input[type=search],textarea,select{font:inherit;font-size:14px;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:8px 11px;outline:none}
  input:focus,textarea:focus,select:focus{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 20%,transparent)}
  textarea{width:100%;min-height:100px}
  .form{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:12px 0}
  .bad{color:var(--dis)}
  .tog{appearance:none;-webkit-appearance:none;width:36px;height:22px;border-radius:11px;background:var(--line);position:relative;flex:none;cursor:default;transition:background .2s;margin:0}
  .tog::after{content:"";position:absolute;top:2px;left:2px;width:18px;height:18px;border-radius:9px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .2s}
  .tog:checked{background:var(--accent)}.tog:checked::after{transform:translateX(14px)}
  .card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px 20px;margin:14px 0}
  .empty{padding:30px;text-align:center;color:var(--mute);border:1px dashed var(--line);border-radius:14px}
  `;

  async function homePage() {
    const hide = document.createElement('style');
    hide.textContent = 'html{visibility:hidden!important}';
    (document.head || document.documentElement).appendChild(hide);
    await new Promise((r) => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', r, { once: true }) : r()));
    const start = async () => {
      for (const n of document.head.querySelectorAll('style:not([data-stumble]),link[rel=stylesheet]')) n.remove();
      let st = document.querySelector('style[data-stumble]');
      if (!st) {
        st = document.createElement('style');
        st.dataset.stumble = '1';
        st.textContent = HOME_CSS;
        document.head.appendChild(st);
      }
      hide.remove();
      if (location.hash === '#stumble') {
        document.title = 'Stumbling…';
        document.body.innerHTML = `<main><p class="mute" style="display:flex;gap:8px;align-items:center">${iconSVG('shuffle')} Stumbling…</p></main>`;
        const ok = await stumble(undefined, true);
        if (!ok) document.body.innerHTML = `<main><p>Couldn't find anything new. <a href="${HOME}">Open Stumble home</a> to check your sources.</p></main>`;
      } else renderHome();
    };
    window.addEventListener('hashchange', start);
    start();
  }

  let tab = 'stumble';
  async function renderHome() {
    document.title = 'Stumble';
    const [s, prefs, hist, saved, liked, days, srcs, seen, blocked, mine, hiddenSites] = await Promise.all([
      settings(), get('prefs', { t: {}, s: {} }), get('history', []), get('saved', []), get('liked', []), get('days', {}), allSources(), get('seen', []), get('blocked', []), get('mine', []), get('hiddenSites', []),
    ]);
    const pools = {};
    await Promise.all(srcs.map(async (x) => (pools[x.id] = await get('pool:' + x.id, null))));
    const seenSet = new Set(seen);
    const unseen = (items) => items.filter((i) => !seenSet.has(key(i[0]))).length;
    const counts = Object.fromEntries(srcs.map((x) => [x.id, x.kind === 'builtin' ? unseen(CURATED) : x.kind === 'mine' ? unseen(mine) : pools[x.id] ? unseen(pools[x.id].items) : 0]));
    const ready = Object.values(counts).reduce((a, b) => a + b, 0);
    let streak = 0;
    for (let d = new Date(); days[d.toISOString().slice(0, 10)]; d.setDate(d.getDate() - 1)) streak++;
    const total = Object.values(days).reduce((a, b) => a + b, 0);

    const navs = [['stumble', 'Stumble'], ['saved', 'Saved', saved.length], ['liked', 'Liked', liked.length], ['history', 'History'], ['interests', 'Interests'], ['sources', 'Sources'], ['settings', 'Settings']];
    let body = '';
    const av = (u) => {
      const h = host(u);
      return `<div class="av" style="background:linear-gradient(135deg,hsl(${hue(h)} 65% 55%),hsl(${(hue(h) + 40) % 360} 65% 45%))">${esc((h[0] || '?').toUpperCase())}</div>`;
    };
    const rateIcon = (r) => (r ? `<span class="rate ${r > 0 ? 'up' : 'down'}">${iconSVG(r > 0 ? 'up' : 'down', 16)}</span>` : '');
    const row = (x, extra = '') => `<div class="row">${av(x.u)}<div class="grow"><a href="${esc(x.u)}">${esc(x.title || x.u)}</a>
      <div class="sub">${esc(host(x.u))}${x.topic && TOPICS[x.topic] ? ` · ${iconSVG(x.topic, 13)} ${TOPICS[x.topic][1]}` : ''} · ${ago(x.at)}</div>
      ${x.sum ? `<div class="sub" style="white-space:normal;margin-top:4px">${esc(x.sum)}</div>` : ''}
      ${x.note ? `<div class="note">${esc(x.note)}</div>` : ''}</div>${extra}</div>`;

    if (tab === 'stumble') {
      const old = saved.filter((x) => Date.now() - x.at > 3 * DAY);
      const re = old.length ? old[Math.floor(Math.random() * old.length)] : null;
      body = `
        <div class="hero">
          <button class="go" data-a="go">${iconSVG('shuffle', 20)} Stumble</button>
          <div class="mute small" style="flex:1;min-width:260px">Bookmark <code>${esc(GO)}</code> for one click from anywhere, even a new tab.<br>On any site: the Stumble button, or <span class="kbd">⌥S</span>.</div>
        </div>
        <h2>Channel</h2>
        <div class="chips">${[['', 'sparkles', 'All interests']].concat(Object.entries(TOPICS).filter(([t]) => !s.off[t]).map(([t, [, n]]) => [t, t, n]))
          .map(([t, ic, n]) => `<button class="chip ${s.channel === t ? 'on' : ''}" data-ch="${t}">${iconSVG(ic, 16)}${n}</button>`).join('')}</div>
        <div class="stats">
          <div class="stat">${iconSVG('shuffle', 20)}<b>${total.toLocaleString()}</b><span class="mute small">stumbles</span></div>
          <div class="stat">${iconSVG('sparkles', 20)}<b>${streak}</b><span class="mute small">day streak</span></div>
          <div class="stat">${iconSVG('bookmark', 20)}<b>${saved.length}</b><span class="mute small">saved</span></div>
          <div class="stat">${iconSVG('world', 20)}<b>${ready.toLocaleString()}+</b><span class="mute small">new sites ready, plus endless Wikipedia</span></div>
        </div>
        ${re ? `<h2>Rediscover</h2><p class="mute small">Something you saved ${ago(re.at)}. Still interesting?</p>${row(re)}` : ''}
        <h2>Recently</h2><div class="list">${hist.slice(0, 6).map((x) => row(x, rateIcon(x.r))).join('') || '<div class="empty">Nothing yet. Press Stumble.</div>'}</div>`;
    }
    if (tab === 'saved' || tab === 'liked') {
      const list = tab === 'saved' ? saved : liked;
      body = `<div class="form"><input type="search" id="q" placeholder="Search titles and notes" style="flex:1">
        <button class="btn" data-a="md">Export Markdown</button></div>
        <div class="list" id="items">${list.map((x) => row(x, `<button class="btn icon" data-del="${esc(x.u)}" title="Remove">${iconSVG('x', 16)}</button>`)).join('') || `<div class="empty">Nothing ${tab} yet. Use ${tab === 'saved' ? 'Save' : 'Like'} on the toolbar.</div>`}</div>`;
    }
    if (tab === 'history') {
      body = `<p class="mute small">Your last ${hist.length} stumbles. The ban button hides a site for good.</p><div class="list">${hist.slice(0, 300).map((x) =>
        row(x, `${rateIcon(x.r)}<button class="btn icon" data-block="${esc(host(x.u))}" title="Never show this site">${iconSVG('ban', 16)}</button>`)).join('')}</div>
        ${blocked.length ? `<h2>Hidden sites</h2><div class="chips">${blocked.map((b) => `<button class="chip" data-unblock="${esc(b)}">${esc(b)} ${iconSVG('x', 14)}</button>`).join('')}</div>` : ''}`;
    }
    if (tab === 'interests') {
      const max = Math.max(1, ...Object.values(prefs.t));
      body = `<p class="mute">Switch topics on or off. The bar shows what Stumble has learned from your likes and dislikes. Liked topics come up more often.
        About ${Math.round(s.explore * 100)}% of stumbles ignore what you like, so you keep discovering new things.</p>
        <div class="list">${Object.entries(TOPICS).map(([t, [, n]]) => `<div class="row"><div class="ti">${iconSVG(t, 18)}</div>
          <div class="grow"><b>${n}</b></div><div class="meter"><i style="width:${Math.round(((prefs.t[t] || 1) / Math.max(max, 1)) * 100)}%"></i></div>
          <span class="mute small" style="width:44px;text-align:right">×${(prefs.t[t] || 1).toFixed(2)}</span><input type="checkbox" class="tog" data-topic="${t}" ${s.off[t] ? '' : 'checked'}></div>`).join('')}</div>
        <div class="form"><button class="btn" data-a="resetlearn">Forget what it learned</button></div>`;
    }
    if (tab === 'sources') {
      const status = (x) => {
        if (x.kind === 'builtin' || x.kind === 'mine') return `${counts[x.id]} new`;
        if (x.kind === 'direct') return 'endless';
        const p = pools[x.id];
        if (!p) return 'not loaded yet';
        return `${counts[x.id].toLocaleString()} new · ${p.ok ? 'updated ' + ago(p.at) : `<span class="bad">couldn't load (${ago(p.tried)})</span>`}`;
      };
      body = `<p class="mute">Where stumbles come from. Each one is checked automatically in the background; liked sources come up more.</p>
        <div class="list">${srcs.map((x) => `<div class="row">
          <div class="grow"><b>${esc(x.name)}</b> <span class="mute small">×${(prefs.s[x.id] || 1).toFixed(2)}</span><div class="sub">${esc(x.about || x.url || '')}</div></div>
          <span class="small mute" style="text-align:right">${status(x)}</span>
          ${['builtin', 'mine', 'direct'].includes(x.kind) ? '' : `<button class="btn" data-refresh="${esc(x.id)}">Refresh</button>`}
          ${x.kind === 'custom' ? `<button class="btn" data-delsrc="${esc(x.id)}">Remove</button>` : ''}<input type="checkbox" class="tog" data-src="${esc(x.id)}" ${s.src[x.id] === false ? '' : 'checked'}></div>`).join('')}</div>
        <div class="form"><button class="btn pri" data-a="refreshall">Refresh all now</button><span class="mute small" id="rs"></span></div>
        <div class="card"><h2 style="margin-top:0">Add a source</h2>
          <p class="mute small">Paste any RSS/Atom feed, JSON list, or a Markdown "awesome list" (use the raw.githubusercontent.com link). Stumble keeps it updated.</p>
          <div class="form"><input type="text" id="sn" placeholder="Name" style="width:180px"><input type="text" id="su" placeholder="https://…" style="flex:1;min-width:240px">
          <select id="st">${Object.entries(TOPICS).map(([t, [, n]]) => `<option value="${t}">${n}</option>`).join('')}</select><button class="btn pri" data-a="addsrc">Add</button></div></div>
        <div class="card"><h2 style="margin-top:0">My sites</h2>
          <p class="mute small">One per line: <code>https://site.com</code> or <code>https://site.com | Name</code>. They come up often until you've seen them.</p>
          <textarea id="mine">${esc(mine.map((m) => m[0] + (m[1] && m[1] !== host(m[0]) ? ' | ' + m[1] : '')).join('\n'))}</textarea>
          <div class="form"><select id="mt">${Object.entries(TOPICS).map(([t, [, n]]) => `<option value="${t}">${n}</option>`).join('')}</select><button class="btn pri" data-a="savemine">Save my sites</button></div></div>`;
    }
    if (tab === 'settings') {
      const opt = (v, cur, label) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${label}</option>`;
      body = `<div class="list">
        <div class="row"><div class="grow"><b>Show the toolbar</b><div class="sub">Small button on every site that grows into the full bar on stumbled pages. ⌥S works wherever it shows.</div></div>
          <select data-set="toolbar">${opt('smart', s.toolbar, 'Button everywhere, bar when stumbling')}${opt('always', s.toolbar, 'Full bar on every page')}${opt('stumbled', s.toolbar, 'Only on stumbled pages')}${opt('off', s.toolbar, 'Never')}</select></div>
        <div class="row"><div class="grow"><b>Toolbar position</b></div><select data-set="position">${opt('bottom', s.position, 'Bottom')}${opt('top', s.position, 'Top')}</select></div>
        <div class="row"><div class="grow"><b>Keyboard shortcut ⌥S</b></div><select data-set="shortcut">${opt(true, s.shortcut, 'On')}${opt(false, s.shortcut, 'Off')}</select></div>
        <div class="row"><div class="grow"><b>Surprise level</b><div class="sub">How often to ignore your likes and show something different.</div></div>
          <select data-set="explore">${opt(0, s.explore, 'Never')}${opt(0.12, s.explore, 'Sometimes')}${opt(0.3, s.explore, 'Often')}</select></div>
        <div class="row"><div class="grow"><b>Page summary</b><div class="sub">What the page is about, worked out on this Mac from the page itself.</div></div>
          <select data-set="summary">${opt('auto', s.summary, 'Show when I land')}${opt('click', s.summary, 'Only when I click (i)')}</select></div>
        </div>
        <h2>Your data</h2><p class="mute small">Everything stays on this Mac, in wBlock's storage. Export to keep a copy or move it.</p>
        <div class="form"><button class="btn" data-a="export">Export everything</button><label class="btn">Import…<input type="file" id="imp" accept=".json" hidden></label>
          <button class="btn" data-a="resetseen">Forget which sites I've seen</button></div>
        ${hiddenSites.length ? `<h2>Button hidden on</h2><div class="chips">${hiddenSites.map((h) => `<button class="chip" data-unhide="${esc(h)}">${esc(h)} ${iconSVG('x', 14)}</button>`).join('')}</div>` : ''}`;
    }

    document.body.innerHTML = `<main><header><div class="logo">${iconSVG('shuffle', 22)}</div><div><h1>Stumble</h1><span>Discover something good. Learn something new.</span></div></header>
      <nav>${navs.map(([k, n, c]) => `<button class="${tab === k ? 'on' : ''}" data-tab="${k}">${n}${c ? `<span class="n">${c}</span>` : ''}</button>`).join('')}</nav>${body}</main>`;
    wireHome({ s, saved, liked, srcs });
    refreshStale(3).then((n) => n);
  }

  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 1000);
  }
  const DATA_KEYS = ['settings', 'prefs', 'history', 'saved', 'liked', 'days', 'seen', 'blocked', 'mine', 'custom', 'hiddenSites'];

  function wireHome({ s, saved, liked, srcs }) {
    const setS = async (k, v) => {
      const st = await get('settings', {});
      st[k] = v;
      await put('settings', st);
    };
    document.body.onclick = async (e) => {
      const t = e.target.closest('[data-tab],[data-a],[data-ch],[data-del],[data-block],[data-unblock],[data-unhide],[data-refresh],[data-delsrc]');
      if (!t) return;
      const d = t.dataset;
      if (d.tab) {
        tab = d.tab;
        return renderHome();
      }
      if (d.ch !== undefined) {
        await setS('channel', d.ch);
        return renderHome();
      }
      if (d.del) {
        const k = tab === 'liked' ? 'liked' : 'saved';
        await put(k, (await get(k, [])).filter((x) => x.u !== d.del));
        return renderHome();
      }
      if (d.block) {
        await blockHost(d.block);
        return renderHome();
      }
      if (d.unhide) {
        await put('hiddenSites', (await get('hiddenSites', [])).filter((x) => x !== d.unhide));
        return renderHome();
      }
      if (d.unblock) {
        await put('blocked', (await get('blocked', [])).filter((x) => x !== d.unblock));
        return renderHome();
      }
      if (d.refresh) {
        t.textContent = 'Loading…';
        await refresh(srcs.find((x) => x.id === d.refresh), true);
        return renderHome();
      }
      if (d.delsrc) {
        await put('custom', (await get('custom', [])).filter((x) => x.id !== d.delsrc));
        await put('pool:' + d.delsrc, null);
        return renderHome();
      }
      const a = d.a;
      if (a === 'go') {
        t.lastChild.textContent = ' Finding…';
        if (!(await stumble())) t.textContent = 'Nothing found — check Sources';
      }
      if (a === 'refreshall') {
        const out = document.getElementById('rs');
        let n = 0;
        const list = srcs.filter((x) => !['builtin', 'mine', 'direct'].includes(x.kind));
        out.textContent = `0 / ${list.length}`;
        await Promise.all(list.map((x) => refresh(x, true).then(() => (out.textContent = `${++n} / ${list.length}`))));
        return renderHome();
      }
      if (a === 'addsrc') {
        const url = document.getElementById('su').value.trim();
        if (!/^https?:\/\//.test(url)) return alert('Paste a full link starting with https://');
        const name = document.getElementById('sn').value.trim() || host(url);
        const src = { id: 'c:' + hash(url), name, url, topic: document.getElementById('st').value, about: url };
        const custom = await get('custom', []);
        if (!custom.some((x) => x.id === src.id)) custom.push(src);
        await put('custom', custom);
        t.textContent = 'Loading…';
        const p = await refresh({ ...src, kind: 'custom' }, true);
        if (!p?.ok) alert("Added, but nothing could be read from that link yet. Check it's a feed or a list.");
        return renderHome();
      }
      if (a === 'savemine') {
        const topic = document.getElementById('mt').value;
        const old = new Map((await get('mine', [])).map((m) => [m[0], m]));
        const lines = document.getElementById('mine').value.split('\n').map((l) => l.trim()).filter((l) => /^https?:\/\//.test(l));
        const list = lines.map((l) => {
          const [u, n] = l.split('|').map((x) => x.trim());
          return old.get(u) || [u, n || host(u), topic, 'Added by you', ''];
        });
        await put('mine', list);
        return renderHome();
      }
      if (a === 'resetlearn' && confirm('Forget all likes and dislikes it learned from?')) {
        await put('prefs', { t: {}, s: {} });
        return renderHome();
      }
      if (a === 'resetseen' && confirm("Forget which sites you've seen? They can come up again.")) {
        await put('seen', []);
        return renderHome();
      }
      if (a === 'export') {
        const all = {};
        for (const k of DATA_KEYS) all[k] = await get(k, null);
        download(`stumble-${today()}.json`, JSON.stringify({ stumble: 1, at: Date.now(), data: all }, null, 1), 'application/json');
      }
      if (a === 'md') {
        const list = tab === 'liked' ? liked : saved;
        download(`stumble-${tab}-${today()}.md`, `# Stumble — ${tab}\n\n` + list.map((x) => `- [${x.title || x.u}](${x.u})${x.note ? ` — ${x.note}` : ''}`).join('\n') + '\n', 'text/markdown');
      }
    };
    document.body.onchange = async (e) => {
      const t = e.target;
      if (t.dataset.topic) {
        const st = await get('settings', {});
        st.off = { ...(st.off || {}), [t.dataset.topic]: !t.checked };
        await put('settings', st);
      }
      if (t.dataset.src) {
        const st = await get('settings', {});
        st.src = { ...(st.src || {}), [t.dataset.src]: t.checked };
        await put('settings', st);
      }
      if (t.dataset.set) {
        const v = t.value === 'true' ? true : t.value === 'false' ? false : /^[\d.]+$/.test(t.value) ? Number(t.value) : t.value;
        await setS(t.dataset.set, v);
      }
      if (t.id === 'imp' && t.files[0]) {
        try {
          const j = JSON.parse(await t.files[0].text());
          if (!j.stumble) throw 0;
          for (const k of DATA_KEYS) if (j.data[k] != null) await put(k, j.data[k]);
          alert('Imported.');
        } catch {
          alert("That file isn't a Stumble export.");
        }
        renderHome();
      }
    };
    const q = document.getElementById('q');
    if (q) {
      q.oninput = () => {
        const v = q.value.toLowerCase();
        for (const r of document.querySelectorAll('#items .row')) r.style.display = r.textContent.toLowerCase().includes(v) ? '' : 'none';
      };
    }
  }

  // ---------------------------------------------------------------- boot
  async function boot() {
    if (onHome) return homePage();
    let item = tabItem();
    if (!item) {
      item = await claim();
      if (item) setTabItem(item);
    }
    const [s, hidden] = await Promise.all([settings(), get('hiddenSites', [])]);
    menu(s);
    if (s.toolbar === 'off') return;
    if (!item && (s.toolbar === 'stumbled' || hidden.includes(location.hostname))) return;
    const full = item || (s.toolbar === 'always' ? { u: location.href, title: document.title, topic: '', src: '', here: true } : null);
    const mount = () => mountBar(full);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
    else mount();
    // Quietly top up the sources after the page settles, so the next click is instant.
    if (item) setTimeout(() => refreshStale(2), 4000);
  }
  boot();
})();
