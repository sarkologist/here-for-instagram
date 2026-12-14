// Perceived-speed evals for the views the extension draws itself: Home's
// grid and list, and the post player.
//
// The point of the extension is that nothing stands between what a person
// means to do and the page doing it. So each scenario does what a person
// does and times what they would see, from the input event to the painted
// frame that shows it:
//
//   input     any frame after the input (the page isn't busy)
//   stage     the next post is on the player's stage, showing a picture of
//             itself (any size): the step has visibly happened
//   sharp     ... at full size
//   complete  every post on screen shows its picture
//   blank     while scrolling, the share of the posts' area on screen that
//             shows no picture yet (area-weighted, averaged over frames)
//   stall     while scrolling, the share of frames with the end of what's
//             loaded on screen, more to come (waiting on the next page)
//   playing   a hovered video tile's video is moving (the tile itself
//             answers the pointer at once: its caption)
//   waits     opening: the extension's own share of the time to the first
//             screen (the rest is the link's)
//   layout    another view's posts are in place on screen, pictures or not
//             (what is known of it drawn: no wait on the network)
//   shown     ... all showing their pictures
//
// Runs the extension's own scripts and styles in Firefox on an
// instagram.com origin whose requests are answered here: Instagram's feed
// queries with synthetic posts whose photos are real JPEGs in Instagram's
// sizes (1080 px down to 150, ~4:5) and whose videos are H.264 clips, over
// a simulated link (round trip, bandwidth shared first come first served,
// and Instagram's server time for feed queries). URLs are namespaced per
// run, so each run starts with nothing cached.
//
//   node surface.mjs                     all scenarios, 3 runs each
//   node surface.mjs --runs 5 --only player-step,grid-scroll
//   node surface.mjs --mbps 20 --latency 60   a slower link
//   node surface.mjs --save s.json       write results; --compare s.json
//   node surface.mjs --src DIR           the extension from DIR
//   node surface.mjs --headless          no window (slower frames: relative use only)
//   node surface.mjs --headless --dpr 1  as on a 1x display (headless only)
//   node surface.mjs --display 0         the window on display 0
//
// Headed, the window opens on a second display if there is one, and must
// stay uncovered (Firefox stops painting covered windows).
//
// Limits of what it sees: a picture counts as shown once loaded (complete),
// not once decoded and painted; and its JPEGs are baseline, sent whole,
// where Instagram's are progressive and show blurry first. So blank times
// are upper bounds, and a frame painted before a decode can't be caught.

import { firefox } from 'playwright';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? dflt : args[i + 1];
};
const ROOT = resolve(opt('src', join(HERE, '..')));
const RUNS = Number(opt('runs', 3));
const ONLY = opt('only', '') ? opt('only').split(',') : null;
const HEADLESS = args.includes('--headless');
const LATENCY_MS = Number(opt('latency', 40));
const MBPS = Number(opt('mbps', 50));
const SERVER_MS = Number(opt('server', 800)); // Instagram's server time for a feed query
const CHUNK = 256 * 1024;
const IDLE_MS = Number(opt('idle', 400)); // hover-video: how long the pointer rests off the tiles before each hover
const HOLD_MS = Number(opt('hold', 9000)); // hover-video: how long a hovered video is watched (its clips are 8 s)

// What counts as imperceptible. Responses: under 50 ms reads as instant,
// 100 ms as the page keeping up; a picture coming sharp within 250 ms of
// the step reads as one motion. Scrolling: a blank tile now and then at
// the edge goes unnoticed; 2% of the screen, on average, is a flicker of
// empty tiles on every flick. A video holding a frame 100 ms (three of its
// frames at 30 fps) reads as a hitch.
const LIMITS = {
  input: 50,
  stage: 100,
  sharp: 250,
  complete: 250,
  waits: 50,
  layout: 100,
  shown: 250,
  playing: 250,
  freeze: 100,
  blank: 0.02,
  stall: 0.02,
  p99FrameMs: 20,
  maxFrameMs: 50,
};

// ---- Synthetic data ---------------------------------------------------------

const NOW = Math.floor(Date.now() / 1000);
const POSTS = Number(opt('posts', 160)); // per view (grid-soak: many more)
const FAVS = ['fav_a', 'fav_b', 'fav_c'];
const ME = '111';

// Image bytes: per width, a pool of noisy 4:5 JPEGs (Instagram's sizes),
// drawn by the browser once and cached.
const SIZES = { 1080: 1350, 750: 938, 640: 800, 480: 600, 320: 400, 240: 300, 150: 188 };
const IMAGE_CACHE = join(HERE, '.cache', 'images-45.json');
async function makeImages(page) {
  if (!existsSync(IMAGE_CACHE)) {
    console.log('Drawing test images (once)…');
    const pool = {};
    for (const [w, h] of Object.entries(SIZES)) {
      pool[w] = await page.evaluate(async ({ W, H, count }) => {
        const out = [];
        for (let i = 0; i < count; i++) {
          const c = new OffscreenCanvas(W, H);
          const g = c.getContext('2d');
          const grad = g.createLinearGradient(0, 0, W, H);
          grad.addColorStop(0, `hsl(${(i * 47) % 360} 70% 45%)`);
          grad.addColorStop(1, `hsl(${(i * 47 + 140) % 360} 60% 25%)`);
          g.fillStyle = grad;
          g.fillRect(0, 0, W, H);
          for (let k = 0; k < 40; k++) {
            g.fillStyle = `hsla(${(i * 31 + k * 17) % 360} 80% 60% / 0.5)`;
            g.beginPath();
            g.arc((k * 97 % 100) / 100 * W, (k * 61 % 100) / 100 * H, W * 0.05 * (1 + (k % 4)), 0, 7);
            g.fill();
          }
          // Grain, so they weigh about what Instagram's do (1080 px: ~200 KB).
          const d = g.getImageData(0, 0, W, H);
          for (let p = 0; p < d.data.length; p += 4) {
            const n = (Math.random() - 0.5) * 12;
            d.data[p] += n; d.data[p + 1] += n; d.data[p + 2] += n;
          }
          g.putImageData(d, 0, 0);
          const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
          const bytes = new Uint8Array(await blob.arrayBuffer());
          let bin = '';
          for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
          out.push(btoa(bin));
        }
        return out;
      }, { W: Number(w), H: h, count: 8 });
    }
    mkdirSync(dirname(IMAGE_CACHE), { recursive: true });
    writeFileSync(IMAGE_CACHE, JSON.stringify(pool));
  }
  const cached = JSON.parse(readFileSync(IMAGE_CACHE, 'utf8'));
  return Object.fromEntries(Object.entries(cached).map(([w, list]) => [w, list.map((b) => Buffer.from(b, 'base64'))]));
}

// Video bytes: run.mjs's clips (720x1280 H.264), made by it with ffmpeg.
function loadVideos() {
  const dir = join(HERE, '.cache', 'videos');
  const out = [];
  for (let i = 0; i < 6; i++) {
    const f = join(dir, `v${i}.mp4`);
    if (existsSync(f)) out.push(readFileSync(f));
  }
  return out.length ? out : null;
}

// A view's posts as Instagram's feed query has them. A quarter are
// carousels of 3, a fifth videos (never the first four), the rest photos;
// Following has a favourite's post every fifth (the extension takes those
// out).
function makePosts(run, view, videos, only = null) {
  const out = [];
  const tag = only ? `4${only.slice(5)}` : { following: 1, favorites: 2, home: 3 }[view];
  for (let n = 0; n < (only ? 36 : POSTS); n++) {
    const pk = `${run + 1}${tag}${String(n).padStart(5, '0')}`;
    const user = only || (view === 'favorites' || (view === 'following' && n % 5 === 4) ? FAVS[n % FAVS.length] : `acct_${n % 41}`);
    const userPk = FAVS.includes(user) ? `9${FAVS.indexOf(user)}` : `8${n % 41}`;
    const video = videos && n >= 4 && n % 5 === 2;
    const slides = !video && n % 4 === 1 ? 3 : 1;
    const pic = (k) => ({
      original_width: video ? 720 : 1080, original_height: video ? 1280 : 1350,
      image_versions2: { candidates: Object.keys(SIZES).map(Number).sort((a, b) => b - a).map((w) => ({ width: w, height: SIZES[w], url: `https://www.instagram.com/perf/img/r${run}/${pk}_${k}_${w}.jpg` })) },
      ...(video ? { media_type: 2, video_versions: [{ width: 720, height: 1280, url: `https://www.instagram.com/perf/vid/r${run}/${pk}.mp4` }] } : { media_type: 1 }),
    });
    out.push({
      pk, id: `${pk}_${userPk}`, code: `C${pk}`, taken_at: NOW - 600 * (n + 1), product_type: video ? 'clips' : slides > 1 ? 'carousel_container' : 'feed',
      user: {
        pk: userPk, username: user, profile_pic_url: `https://www.instagram.com/perf/img/r${run}/pic${userPk}_0_150.jpg`,
        friendship_status: { following: view !== 'home' || n % 2 === 0, is_feed_favorite: FAVS.includes(user) },
      },
      like_count: 100 + ((n * 7919) % 40000), comment_count: 3 + (n % 90),
      caption: { text: `Caption for post ${n}, a line or two about it #perf` }, has_viewer_saved: false,
      ...pic(0),
      ...(slides > 1 ? { carousel_media: Array.from({ length: slides }, (_, k) => pic(k)) } : {}),
    });
  }
  return out;
}

const TOKENS = `<script>window.__tokens = ['"DTSGInitialData",[],{"token":"t-dtsg"}', '"LSD",[],{"token":"t-lsd"}', '"device_id":"t-device"', '"RelayAPIConfigDefaults",[],{"accessToken":"","actorID":"17841400000000001"', '"InstagramSecurityConfig",[],{"csrf_token":"t-csrf"'];</script>`;

// Instagram's own pages and router, as far as the extension needs them:
// Home's main (empty), and a profile's (/acct_<n>/), which Instagram fills in
// as its own queries answer: the header and tabs after IG_HEADER_MS, the grid
// after IG_GRID_MS (the same query as the extension's), each time it's gone
// to (as for a profile it hasn't cached).
const IG_HEADER_MS = LATENCY_MS + SERVER_MS / 2;
const IG_GRID_MS = LATENCY_MS + SERVER_MS;
const IG_ROUTER = `<script>(() => {
  const home = '<main><div><div class="col"><article><a href="/p/Dnative/">post</a></article></div></div></main>';
  const head = (u) => '<header><section><img alt=""><h2>' + u + '</h2></section></header><div class="tabs">'
    + ['', 'reels/', 'tagged/'].map((t) => '<a role="link" aria-selected="' + (t === '') + '" href="/' + u + '/' + t + '">' + (t || 'posts') + '</a>').join('') + '</div>';
  let gen = 0;
  function route() {
    const g = ++gen;
    const m = location.pathname.match(/^\\/(acct_\\d+)\\/$/);
    if (!m) {
      if (location.pathname === '/') document.querySelector('main').outerHTML = home;
      return;
    }
    document.querySelector('main').outerHTML = '<main><div class="profile"><div data-visualcompletion="loading-state"></div></div></main>';
    const box = () => g === gen && document.querySelector('main .profile');
    setTimeout(() => box() && box().insertAdjacentHTML('afterbegin', head(m[1])), ${IG_HEADER_MS});
    setTimeout(() => {
      if (!box()) return;
      box().querySelector('[data-visualcompletion]').remove();
      box().insertAdjacentHTML('beforeend', '<div class="grid"><div><a href="/p/Pnative/"><img alt=""></a></div></div>');
    }, ${IG_GRID_MS});
  }
  addEventListener('popstate', route);
  if (location.pathname !== '/') document.addEventListener('DOMContentLoaded', route);
})();</script>`;
function pageHtml() {
  const content = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8')).content_scripts[0];
  return `<!doctype html><html><head><meta charset="utf-8"><title>Instagram</title>${TOKENS}
<script src="/perf/x/surface-probe.js"></script>
${content.css.map((f) => `<link rel="stylesheet" href="/perf/x/${f}">`).join('')}
${content.js.map((f) => `<script src="/perf/x/${f}"></script>`).join('')}
${IG_ROUTER}
<style>/* A profile's page: the sidebar fixed beside it. */ body:has(main .profile) nav { position: fixed; top: 0; left: 0; width: 72px; height: 100vh; overflow: hidden; } main:has(.profile) { margin-left: 72px; }</style>
</head><body><nav><div>${['Home', 'Reels', 'Search', 'Messages', 'Notifications', 'Create']
    .map((n) => `<div><span><a href="${{ Home: '/', Reels: '/reels/', Search: '/explore/' }[n] || `/${n.toLowerCase()}/`}"><svg aria-label="${n}"></svg>${n}</a></span></div>`).join('')}
<div><a href="/me/"><div><img src="/perf/img/r0/me_0_150.jpg"></div><div class="label" style="display: none; opacity: 0;"><span>Profile</span></div></a></div></div></nav>
<main><div><div class="col"><article><a href="/p/Dnative/">post</a></article></div></div></main></body></html>`;
}

// ---- Page and network -------------------------------------------------------

async function openPage(page, images, videos) {
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  let linkFree = 0;
  const streams = new Map();
  const transfer = (bytes, rtt = LATENCY_MS) => {
    const start = Math.max(Date.now() + rtt, linkFree);
    linkFree = start + (bytes * 8) / (MBPS * 1000);
    return delay(linkFree - Date.now());
  };
  const hash = (s) => [...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0);
  page.netlog = [];
  await page.route('https://www.instagram.com/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const json = (body) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/perf/blank') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    if (path === '/' || /^\/acct_\d+\/$/.test(path)) {
      await delay(LATENCY_MS);
      return route.fulfill({ contentType: 'text/html', body: pageHtml() });
    }
    const x = path.match(/^\/perf\/x\/([\w.-]+)$/);
    if (x) {
      const file = x[1] === 'surface-probe.js' ? join(HERE, x[1]) : join(ROOT, x[1]);
      return route.fulfill({ contentType: x[1].endsWith('.css') ? 'text/css' : 'text/javascript', body: readFileSync(file) });
    }
    const img = path.match(/^\/perf\/img\/r\d+\/(\w+?)_\d+_(\d+)\.jpg$/);
    if (img) {
      const pool = images[img[2]];
      const body = pool[hash(img[1]) % pool.length];
      const asked = Date.now();
      await transfer(body.length);
      page.netlog.push({ kind: 'img', path, w: Number(img[2]), bytes: body.length, asked, done: Date.now() });
      return route.fulfill({ contentType: 'image/jpeg', headers: { 'cache-control': 'max-age=3600' }, body });
    }
    const vid = path.match(/^\/perf\/vid\/r\d+\/(\w+)\.mp4$/);
    if (vid && videos) {
      const all = videos[hash(vid[1]) % videos.length];
      const m = (req.headers().range || '').match(/bytes=(\d+)-(\d*)/);
      const start = m ? Number(m[1]) : 0;
      const end = Math.min(all.length - 1, m && m[2] ? Number(m[2]) : Infinity, start + CHUNK - 1);
      const body = all.subarray(start, end + 1);
      const last = streams.get(path);
      const goesOn = last && last.end === start && Date.now() - last.at < 50;
      streams.set(path, { end: end + 1, at: Infinity });
      const asked = Date.now();
      await transfer(body.length, goesOn ? 0 : LATENCY_MS);
      streams.set(path, { end: end + 1, at: Date.now() });
      page.netlog.push({ kind: 'vid', path, bytes: body.length, asked, done: Date.now() });
      return route.fulfill({
        status: 206,
        headers: {
          'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'max-age=3600',
          'content-range': `bytes ${start}-${end}/${all.length}`, 'content-length': String(body.length),
        },
        body,
      });
    }
    const feeds = page.feeds;
    if (path === '/api/v1/feed/reels_tray/') {
      await delay(LATENCY_MS);
      return json({ tray: [] });
    }
    if (/^\/api\/v1\/media\/\d+\/(info|comments)\/$/.test(path)) {
      await delay(LATENCY_MS + 100);
      const pk = path.split('/')[4];
      if (path.endsWith('/comments/')) return json({ comments: [], has_more_comments: false, status: 'ok' });
      const m = feeds && Object.values(feeds).flat().find((p) => p.pk === pk);
      return json({ items: m ? [{ ...m, music_metadata: null }] : [] });
    }
    if (path === '/api/graphql' || path === '/graphql/query') {
      const form = new URLSearchParams(req.postData() || '');
      let vars = {};
      try { vars = JSON.parse(form.get('variables') || '{}'); } catch (_) {}
      if (vars.username && vars.data && feeds) {
        // A profile's posts, in pages of 12.
        const asked = Date.now();
        const all = page.profiles[vars.username] || (page.profiles[vars.username] = makePosts(page.run, 'profile', videos, vars.username));
        const start = Number(vars.after || 0);
        const more = start + 12 < all.length;
        const body = JSON.stringify({
          data: {
            xdt_api__v1__feed__user_timeline_graphql_connection: {
              edges: all.slice(start, start + 12).map((m) => ({ node: m })),
              page_info: { has_next_page: more, end_cursor: more ? String(start + 12) : null },
            },
          },
        });
        await delay(SERVER_MS);
        await transfer(body.length);
        page.netlog.push({ kind: 'profile', user: vars.username, asked, done: Date.now() });
        return route.fulfill({ contentType: 'application/json', body });
      }
      if (vars.variant && vars.data && feeds) {
        const asked = Date.now();
        const edges = feeds[vars.variant] || [];
        const start = Number(vars.after || 0);
        const size = vars.after ? 12 : vars.first;
        const items = edges.slice(start, start + size);
        const more = start + size < edges.length;
        const body = JSON.stringify({
          data: {
            xdt_api__v1__feed__timeline__connection: {
              edges: items.map((m) => (vars.variant === 'home' && m.user.friendship_status.following === false
                ? { node: { explore_story: { media: m } } } : { node: { media: m } })),
              page_info: { has_next_page: more, end_cursor: more ? String(start + size) : null },
            },
          },
        });
        // A bigger page takes the server a little longer to make.
        await delay(SERVER_MS * (0.75 + 0.25 * (size / 12)));
        await transfer(body.length);
        page.netlog.push({ kind: 'feed', view: vars.variant, asked, done: Date.now() });
        return route.fulfill({ contentType: 'application/json', body });
      }
      await delay(LATENCY_MS);
      return json({ data: null });
    }
    await delay(LATENCY_MS);
    return route.fulfill({ status: 404, body: '' });
  });

  // Loads `view` afresh with run `run`'s posts and the given layout.
  // `again`: as reopening the tab, the same posts and what the extension
  // stored last time kept (and the browser's cache).
  page.open = async (run, view, prefs, { again = false } = {}) => {
    if (!again) {
      page.run = run;
      page.feeds = { following: makePosts(run, 'following', videos), favorites: makePosts(run, 'favorites', videos), home: makePosts(run, 'home', videos) };
      page.profiles = {};
    }
    await page.goto('https://www.instagram.com/perf/blank');
    if (again) {
      page.netlog = [];
      page.navAt = Date.now();
      await page.goto(`https://www.instagram.com/${view === 'algo' ? '' : view.startsWith('acct_') ? `${view}/` : `?variant=${view}`}`);
      await page.waitForFunction(() => window.__perf && window.__perf.load.complete > 0, null, { timeout: 30000 });
      return;
    }
    await page.evaluate((prefs) => {
      localStorage.clear();
      localStorage.setItem('sinsta-surface', JSON.stringify(prefs));
      localStorage.setItem('sinsta-favourites-by-account', JSON.stringify({ 111: { 90: 'fav_a', 91: 'fav_b', 92: 'fav_c' } }));
      localStorage.setItem('sinsta-favourites-started', JSON.stringify({ 111: { posts: 150 } }));
    }, prefs);
    page.netlog = [];
    page.navAt = Date.now(); // (requests from the page before may still come in: not this one's)
    await page.goto(`https://www.instagram.com/${view === 'algo' ? '' : `?variant=${view}`}`);
    await page.waitForFunction(() => window.__perf && window.__perf.load.complete > 0, null, { timeout: 30000 });
  };
  return page;
}

// ---- Window placement (as run.mjs) ----------------------------------------

function displays() {
  try {
    const js = 'ObjC.import("AppKit"); const s = $.NSScreen.screens; const out = [];'
      + ' for (let i = 0; i < s.count; i++) { const v = s.objectAtIndex(i).visibleFrame; const f = s.objectAtIndex(i).frame;'
      + ' out.push({ x: v.origin.x, y: v.origin.y, w: v.size.width, h: v.size.height, fh: f.size.height }); } JSON.stringify(out)';
    const list = JSON.parse(execSync(`osascript -l JavaScript -e '${js}'`).toString());
    const mainH = list[0].fh;
    return list.map((d) => ({ x: d.x, y: mainH - (d.y + d.h), w: d.w, h: d.h }));
  } catch (_) {
    return [];
  }
}
const userApp = (() => {
  try {
    return execSync('lsappinfo info -only bundleid `lsappinfo front`').toString().match(/"([^"]+)"\s*$/m)[1];
  } catch (_) {
    return null;
  }
})();
function giveBackFocus() {
  if (!userApp || HEADLESS) return;
  try {
    execSync(`osascript -e 'tell application id "${userApp}" to activate'`);
  } catch (_) {}
}

// ---- Scenarios ----------------------------------------------------------------

const GRID = { layout: 'grid', cols: { following: 4, favorites: 4, algo: 4 } };
const LIST = { layout: 'list' };
const pause = (page, ms) => page.waitForTimeout(ms);
const watch = (page, conds, o) => page.evaluateHandle(([conds, o]) => {
  window.__w = window.__perf.watch(conds, o);
}, [conds, o || {}]);
const result = (page) => page.evaluate(() => window.__w);
// Instagram's router to `path`, as the extension's own links go; `conds`
// watched from then.
const toPage = (page, path, conds) => page.evaluate(([path, conds]) => {
  window.__w = window.__perf.watch(conds, { now: true });
  history.pushState({}, '', path);
  dispatchEvent(new PopStateEvent('popstate', { state: {} }));
}, [path, conds]);

// A trackpad flick: the surface scrolled frame by frame, decelerating,
// about `px` in all.
const flick = (page, px) => page.evaluate(async (px) => {
  const root = document.getElementById('sinsta-surface');
  // A swipe starts with a wheel event, which tells the page the reader moved.
  root.dispatchEvent(new WheelEvent('wheel', { deltaY: 1, bubbles: true }));
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const decay = 0.96;
  let v = px * (1 - decay);
  let last = await frame();
  while (v > 0.3) {
    const t = await frame();
    const k = (t - last) / 16.7;
    last = t;
    root.scrollTop += v * k;
    v *= decay ** k;
  }
}, px);

// The centre of the n-th tile or post fully on screen.
const itemPoint = (page, n = 0, sel = '.sf-tile') => page.evaluate(([n, sel]) => {
  const box = document.getElementById('sinsta-surface').getBoundingClientRect();
  const all = [...document.querySelectorAll(`#sinsta-surface ${sel}`)].map((a) => ({ a, r: a.getBoundingClientRect() }))
    .filter(({ r }) => r.top >= box.top + 60 && r.bottom <= box.bottom)
    .sort((p, q) => p.r.top - q.r.top || p.r.left - q.r.left);
  const hit = all[n];
  return hit && { x: hit.r.left + hit.r.width / 2, y: hit.r.top + hit.r.height / 2, pk: hit.a.dataset.pk };
}, [n, sel]);

const scrolled = (out) => ({
  frames: out.frames,
  m: { blank: out.blank.n ? out.blank.sum / out.blank.n : 0, stall: out.blank.n ? out.blank.end / out.blank.n : 0 },
  did: { blankMax: out.blank.max.toFixed(2), blankFrames: `${out.blank.frames}/${out.blank.n}` },
});

// Opening Following: from the feed's answer (all before it is the
// network's) to the first post, and the whole first screen, showing their
// pictures: `first`, `complete` (judged by the link: no limit). `waits`:
// what of that is the extension's own, not the network's: from the feed's
// answer to the first photo asked for, plus from the last of the screen's
// photos arriving to it on screen.
async function opened(page, run, prefs) {
  await page.open(run, 'following', prefs);
  const { load, t0 } = await page.evaluate(() => ({ load: window.__perf.load, t0: performance.timeOrigin }));
  const log = page.netlog.filter((x) => x.asked >= page.navAt);
  const feed = log.find((x) => x.kind === 'feed');
  const after = (t) => t + t0 - feed.done;
  const imgs = log.filter((x) => x.kind === 'img' && /\/r\d+\/\d+_\d+_\d+\.jpg$/.test(x.path)); // posts' photos (not avatars)
  const screen = imgs.filter((x) => load.srcs.some((src) => src.endsWith(x.path)));
  const firstAsk = Math.min(...imgs.map((x) => x.asked)) - feed.done;
  const lastIn = Math.max(...screen.map((x) => x.done)) - feed.done;
  return {
    m: { first: after(load.first), complete: after(load.complete), waits: firstAsk + after(load.complete) - lastIn },
    did: { photos: `${screen.length} (${Math.round(screen.reduce((a, x) => a + x.bytes, 0) / 1024)} KB)`, firstAsk: Math.round(firstAsk), lastIn: Math.round(lastIn) },
  };
}

let soaked = false;
const SCENARIOS = {
  // Opening Following in the grid: from navigation to the first post, and
  // to the whole first screen, showing their pictures.
  async 'open-grid'(page, run) {
    return opened(page, run, GRID);
  },

  async 'open-list'(page, run) {
    return opened(page, run, LIST);
  },

  // Flicks down the grid, pages loading on the way.
  async 'grid-scroll'(page, run) {
    await page.open(run, 'following', GRID);
    await pause(page, 1500);
    await page.evaluate(() => window.__perf.start({ sample: true }));
    // Browsing: a screen or so at a time, a look at each.
    for (let i = 0; i < 6; i++) {
      await flick(page, 1500);
      await pause(page, 1200);
    }
    return scrolled(await page.evaluate(() => window.__perf.stop()));
  },

  async 'list-scroll'(page, run) {
    await page.open(run, 'following', LIST);
    await pause(page, 1500);
    await page.evaluate(() => window.__perf.start({ sample: true }));
    // Browsing: a screen or so at a time, a look at each.
    for (let i = 0; i < 6; i++) {
      await flick(page, 1500);
      await pause(page, 1200);
    }
    return scrolled(await page.evaluate(() => window.__perf.stop()));
  },

  // Clicking a tile: the player opens on it.
  async 'player-open'(page, run) {
    await page.open(run, 'following', GRID);
    await pause(page, 1200);
    const ms = [];
    for (const n of [0, 5, 2]) {
      const p = await itemPoint(page, n);
      if (!p) continue;
      await watch(page, ['input', 'stage', 'sharp'], { types: ['click'] });
      await page.mouse.click(p.x, p.y);
      ms.push(await result(page));
      await pause(page, 600);
      await page.keyboard.press('Escape');
      await pause(page, 600);
    }
    return { ms };
  },

  // A flick down the grid, then straight onto a tile it brought up.
  async 'player-open-deep'(page, run) {
    await page.open(run, 'following', GRID);
    await pause(page, 2500);
    const ms = [];
    for (let i = 0; i < 3; i++) {
      await flick(page, 3000);
      const p = await itemPoint(page, 6);
      if (!p) continue;
      await watch(page, ['input', 'stage', 'sharp'], { types: ['click'] });
      await page.mouse.click(p.x, p.y);
      ms.push(await result(page));
      await pause(page, 500);
      await page.keyboard.press('Escape');
      await pause(page, 1500);
    }
    return { ms };
  },

  // Down through posts in the player at a reading pace (~1 s each).
  async 'player-step'(page, run) {
    await page.open(run, 'following', GRID);
    await pause(page, 1200);
    const p = await itemPoint(page, 0);
    await page.mouse.click(p.x, p.y);
    await pause(page, 1000);
    const ms = [];
    for (let i = 0; i < 8; i++) {
      await watch(page, ['input', 'stage', 'sharp'], { types: ['keydown'] });
      await page.keyboard.press('ArrowDown');
      ms.push(await result(page));
      await pause(page, 1000);
    }
    return { ms };
  },

  // Skimming: ↓ every 200 ms, on past the posts the grid has shown.
  async 'player-skim'(page, run) {
    await page.open(run, 'following', GRID);
    await pause(page, 1200);
    const p = await itemPoint(page, 0);
    await page.mouse.click(p.x, p.y);
    await pause(page, 1000);
    const ms = [];
    for (let i = 0; i < 24; i++) {
      await watch(page, ['input', 'stage'], { types: ['keydown'], timeout: 3000 });
      await page.keyboard.press('ArrowDown');
      const r = page.evaluate(() => window.__w);
      await pause(page, 200);
      ms.push(r);
    }
    const all = await Promise.all(ms);
    return { ms: all };
  },

  // Closing the player back onto the grid.
  async 'player-close'(page, run) {
    await page.open(run, 'following', GRID);
    await pause(page, 1200);
    const ms = [];
    for (const n of [1, 3]) {
      const p = await itemPoint(page, n);
      await page.mouse.click(p.x, p.y);
      await pause(page, 800);
      for (let i = 0; i < 2; i++) {
        await page.keyboard.press('ArrowDown');
        await pause(page, 500);
      }
      await watch(page, ['input', 'closed'], { types: ['keydown'] });
      await page.keyboard.press('Escape');
      ms.push(await result(page));
      await pause(page, 600);
    }
    return { ms };
  },

  // List to grid and back (G), and fewer and more columns (- +).
  async layout(page, run) {
    await page.open(run, 'following', GRID);
    await pause(page, 1500);
    const ms = [];
    for (const key of ['g', 'g', '-', '=', '=']) {
      await watch(page, ['input', 'complete'], { types: ['keydown'] });
      await page.keyboard.press(key);
      ms.push(await result(page));
      await pause(page, 1200);
    }
    return { ms };
  },

  // Following to Favourites (first visit: Instagram's server) and back.
  async 'switch-view'(page, run) {
    await page.open(run, 'following', GRID);
    await pause(page, 1500);
    const ms = [];
    for (const view of ['favorites', 'following', 'favorites']) {
      await watch(page, ['input', 'complete'], { types: ['click'] });
      await page.click(`.sinsta-tab[href*="${view === 'following' ? 'following' : 'favorites'}"]`);
      const r = await result(page);
      ms.push(view === 'favorites' && !ms.length ? { input: r.input } : r); // the first visit waits on the server
      await pause(page, 1500);
    }
    return { ms };
  },

  // Reopening the tab on Following: what the extension stored and the
  // browser's cache kept from the time before. From navigation: the posts in
  // place (`layout`), then the first and all of the screen's pictures.
  async reopen(page, run) {
    await page.open(run, 'following', GRID);
    await pause(page, 1500);
    await page.open(run, 'following', GRID, { again: true });
    const { layout, first, complete } = await page.evaluate(() => window.__perf.load);
    return { m: { layout, first, complete } };
  },

  // The first visit to Favourites in this page, after it was loaded in the
  // one before.
  async 'switch-stored'(page, run) {
    await page.open(run, 'favorites', GRID);
    await pause(page, 1500);
    await page.open(run, 'following', GRID, { again: true });
    await pause(page, 1000);
    await watch(page, ['input', 'layout', 'shown'], { types: ['click'] });
    await page.click('.sinsta-tab[href*="favorites"]');
    return { ms: [await result(page)] };
  },

  // From Following to a profile (Instagram's router), the first time.
  async 'profile-open'(page, run) {
    await page.open(run, 'following', GRID);
    await pause(page, 1500);
    const ms = [];
    for (const u of ['acct_1', 'acct_2']) {
      await toPage(page, `/${u}/`, ['layout', 'shown']);
      ms.push(await result(page));
      await pause(page, 1000);
      await toPage(page, '/?variant=following', []);
      await pause(page, 1000);
    }
    return { ms };
  },

  // To a profile again, its posts known from the time before (Instagram
  // asking for its grid again).
  async 'profile-again'(page, run) {
    await page.open(run, 'following', GRID);
    await pause(page, 1500);
    await toPage(page, '/acct_1/', []);
    await pause(page, 2500);
    const ms = [];
    for (let i = 0; i < 2; i++) {
      await toPage(page, '/?variant=following', []);
      await pause(page, 1000);
      await toPage(page, '/acct_1/', ['layout', 'shown']);
      ms.push(await result(page));
      await pause(page, 1000);
    }
    return { ms };
  },

  // Back from a profile to Following.
  async 'back-home'(page, run) {
    await page.open(run, 'following', GRID);
    await pause(page, 1500);
    const ms = [];
    for (const u of ['acct_1', 'acct_2']) {
      await toPage(page, `/${u}/`, []);
      await pause(page, 2500);
      await page.evaluate(() => {
        window.__w = window.__perf.watch(['layout', 'shown'], { now: true });
        history.back();
      });
      ms.push(await result(page));
      await pause(page, 1000);
    }
    return { ms };
  },

  // Pointer onto a video tile: it plays, then plays on past its loop without
  // freezing (`freeze`: the longest gap between its frames), half the time
  // with the pointer still, half with it drifting a little on the tile.
  async 'hover-video'(page, run) {
    await page.open(run, 'following', GRID);
    await pause(page, 1500);
    const ms = [];
    const did = [];
    const pks = await page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sf-tile')]
      .filter((a) => a.querySelector('.sf-badge:not([hidden])')).map((a) => a.dataset.pk).slice(0, 3));
    for (const pk of pks) {
      const p = await page.evaluate((pk) => {
        const a = document.querySelector(`#sinsta-surface .sf-tile[data-pk="${pk}"]`);
        a.scrollIntoView({ block: 'center' });
        const r = a.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }, pk);
      await page.mouse.move(5, 5);
      await pause(page, IDLE_MS);
      await watch(page, ['input', 'playing'], { types: ['pointerover'] });
      await page.mouse.move(p.x, p.y, { steps: 3 });
      const r = await result(page);
      const watching = await page.evaluate(() => window.__perf.watchVideo());
      const t0 = Date.now();
      await pause(page, HOLD_MS / 2);
      for (let i = 0; Date.now() - t0 < HOLD_MS; i++) {
        await page.mouse.move(p.x + 30 * Math.sin(i / 4), p.y + 20 * Math.cos(i / 5), { steps: 2 });
        await pause(page, 50);
      }
      const v = watching ? await page.evaluate(() => window.__perf.videoStats()) : null;
      ms.push({ ...r, freeze: v ? v.max : null });
      if (v && (v.gaps.length || v.max > LIMITS.freeze)) did.push({ pk, ...v, net: page.netlog.filter((x) => x.kind === 'vid' && x.asked >= t0 - 2000).map((x) => `${x.path.split('/').pop()} ${x.asked - t0}→${x.done - t0}`) });
      await pause(page, 500);
    }
    if (did.length && args.includes('--verbose')) console.log(JSON.stringify(did, null, 1));
    return { ms };
  },

  // Memory over a long scroll down Algo's grid (only with --only grid-soak):
  // the tab's content process's resident memory, and what the page holds,
  // every SOAK_EVERY flicks, for --minutes. Needs --posts in the thousands.
  async 'grid-soak'(page, run) {
    if (!ONLY || !ONLY.includes('grid-soak') || soaked) return null;
    soaked = true; // (once, whatever --runs)
    await page.open(run, 'algo', GRID);
    await pause(page, 1500);
    const end = Date.now() + Number(opt('minutes', 3)) * 60000;
    const t0 = Date.now();
    let top = 0; // the most the tab's process held (MB)
    // --pointer: the pointer rests over the grid as it scrolls (a trackpad),
    // tiles passing under it (hovered: previews, videos made ready).
    const vp = page.viewportSize() || { width: 1600, height: 1000 };
    const at = { x: Math.round(vp.width * 0.45), y: Math.round(vp.height * 0.55) };
    if (args.includes('--pointer')) await page.mouse.move(at.x, at.y);
    for (let i = 0; Date.now() < end; i++) {
      await flick(page, 1500);
      if (args.includes('--pointer')) await page.mouse.move(at.x + (i % 2), at.y);
      await pause(page, 400);
      if (i % 10) continue;
      const dom = await page.evaluate(() => ({
        nodes: document.getElementsByTagName('*').length, imgs: document.images.length,
        videos: [...document.querySelectorAll('video'), ...[...document.querySelectorAll('*')].filter((n) => n.shadowRoot).flatMap((n) => [...n.shadowRoot.querySelectorAll('video')])].filter((v) => v.getAttribute('src')).length,
        canvases: document.querySelectorAll('canvas').length,
        tiles: document.querySelectorAll('.sf-tile').length, top: Math.round(document.getElementById('sinsta-surface').scrollTop),
      }));
      const rss = contentRss();
      top = Math.max(top, rss.mb);
      console.log(`${Math.round((Date.now() - t0) / 1000)}s  rss ${rss.mb} MB (pid ${rss.pid})  ${JSON.stringify(dom)}`);
    }
    // --max-mb: fail past it (the nightly run).
    if (opt('max-mb', null) && top > Number(opt('max-mb'))) throw new Error(`grid-soak: the tab reached ${top} MB, over --max-mb ${opt('max-mb')}`);
    return null;
  },
};

// The largest resident memory (MB) among the browser's processes, children
// and their children (on Linux Firefox may start its tabs' through a fork
// server): the tab's, as a rule (the GPU process may be larger on a real
// display). { mb, pid }; throws if it can't be read.
function contentRss() {
  const pids = [execSync(`pgrep -f -o -- '${PROFILE}'`).toString().trim().split(/\s+/)[0]];
  for (let i = 0; i < pids.length; i++) {
    try {
      pids.push(...execSync(`pgrep -P ${pids[i]}`).toString().trim().split(/\s+/).filter(Boolean));
    } catch {} // (no children: pgrep exits 1)
  }
  const rows = execSync(`ps -o pid=,rss= -p ${pids.slice(1).join(',')}`).toString().trim().split('\n')
    .map((l) => l.trim().split(/\s+/).map(Number));
  const [pid, rss] = rows.reduce((a, b) => (b[1] > a[1] ? b : a));
  return { mb: Math.round(rss / 1024), pid };
}
let PROFILE = '';

// ---- Stats --------------------------------------------------------------------

const quantile = (xs, q) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const fmt = (x, k) => (x == null ? '-' : k === 'blank' || k === 'stall' ? `${(x * 100).toFixed(1)}%` : `${Math.round(x)}`);

async function main() {
  const profile = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'here-surface-'));
  const screens = displays();
  const at = screens[Number(opt('display', screens.length > 1 ? 1 : 0))];
  if (at && !HEADLESS) {
    const w = Math.min(at.w - 40, 1760);
    const h = Math.min(at.h - 40, 1040);
    writeFileSync(join(profile, 'xulstore.json'), JSON.stringify({
      'chrome://browser/content/browser.xhtml': { 'main-window': { screenX: String(at.x + 20), screenY: String(at.y + 20), width: String(w), height: String(h), sizemode: 'normal' } },
    }));
  }
  const context = await firefox.launchPersistentContext(profile, {
    headless: HEADLESS,
    viewport: HEADLESS ? { width: 1600, height: 1000 } : null,
    deviceScaleFactor: HEADLESS ? Number(opt('dpr', 2)) : undefined,
    ignoreDefaultArgs: ['-foreground'],
    firefoxUserPrefs: { 'media.volume_scale': '0.0', 'general.smoothScroll': true, 'layout.frame_rate': -1, 'privacy.reduceTimerPrecision': false },
  });
  PROFILE = profile;
  await context.addCookies([{ name: 'ds_user_id', value: ME, domain: 'www.instagram.com', path: '/', secure: true }]);
  const page = context.pages()[0] || await context.newPage();
  page.on('pageerror', (e) => console.error('page error:', e.message));
  giveBackFocus();
  await page.goto('about:blank');
  const images = await makeImages(page);
  const videos = loadVideos();
  if (!videos) console.log('No videos: run `node run.mjs` once to make them (needs ffmpeg).');
  await openPage(page, images, videos);
  const vp = await page.evaluate(() => `${innerWidth}x${innerHeight} @${devicePixelRatio}x`);
  console.log(`${HEADLESS ? 'headless' : 'headed'} ${vp}; link ${LATENCY_MS} ms, ${MBPS} Mbps; feed server ${SERVER_MS} ms\n`);

  let run = 0;
  // Warm-up, unrecorded (shaders, fonts).
  if (!ONLY || !ONLY.includes('grid-soak')) await SCENARIOS['grid-scroll'](page, 1000 + run++);

  const results = {};
  for (const [name, scenario] of Object.entries(SCENARIOS)) {
    if (ONLY && !ONLY.includes(name)) continue;
    const metrics = {};
    const frames = [];
    const dids = [];
    for (let i = 0; i < RUNS; i++) {
      const out = await scenario(page, run++);
      if (!out) continue;
      for (const ms of [...(out.ms || []), ...(out.m ? [out.m] : [])]) {
        for (const [k, v] of Object.entries(ms)) {
          (metrics[k] = metrics[k] || []).push(v == null ? Infinity : v);
        }
      }
      if (out.frames) {
        const gaps = out.frames.slice(1).map((t, j) => t - out.frames[j]);
        frames.push({ p99: quantile(gaps, 0.99), max: Math.max(0, ...gaps) });
      }
      if (out.did) dids.push(out.did);
    }
    const r = { metrics: {}, pass: true };
    for (const [k, xs] of Object.entries(metrics)) {
      const summary = k === 'blank' || k === 'stall' ? { mean: xs.reduce((a, b) => a + b, 0) / xs.length, max: Math.max(...xs) }
        : { p50: quantile(xs, 0.5), p95: quantile(xs, 0.95), max: Math.max(...xs) };
      r.metrics[k] = summary;
      const limit = /^open-/.test(name) && (k === 'first' || k === 'complete') ? null : LIMITS[k];
      if (limit != null) {
        const v = summary.mean ?? summary.p95;
        if (v > limit) r.pass = false;
      }
    }
    if (frames.length) {
      r.frames = { p99: quantile(frames.map((f) => f.p99), 0.5), max: Math.max(...frames.map((f) => f.max)) };
      if (r.frames.p99 > LIMITS.p99FrameMs || r.frames.max > LIMITS.maxFrameMs) r.pass = false;
    }
    r.did = dids;
    results[name] = r;
    const parts = Object.entries(r.metrics).map(([k, s]) => (s.mean != null ? `${k} ${fmt(s.mean, k)} (max ${fmt(s.max, k)})` : `${k} p50 ${fmt(s.p50)} p95 ${fmt(s.p95)} max ${fmt(s.max)}`));
    if (r.frames) parts.push(`frames p99 ${r.frames.p99.toFixed(1)} max ${r.frames.max.toFixed(1)}`);
    console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${name.padEnd(13)} ${parts.join('  ')}${dids.length ? `  [${Object.entries(dids[0]).map(([k, v]) => `${k} ${v}`).join(', ')}]` : ''}`);
  }
  await context.close();
  rmSync(profile, { recursive: true, force: true });

  const compare = opt('compare');
  if (compare) {
    const base = JSON.parse(readFileSync(compare, 'utf8')).results;
    console.log(`\nvs ${compare} (p95, blank: mean):`);
    for (const [name, r] of Object.entries(results)) {
      if (!base[name]) continue;
      const parts = Object.entries(r.metrics).map(([k, s]) => {
        const b = base[name].metrics[k];
        const pick = (x) => (x ? x.mean ?? x.p95 : null);
        return `${k} ${fmt(pick(b), k)}→${fmt(pick(s), k)}`;
      });
      console.log(`  ${name.padEnd(13)} ${parts.join('  ')}`);
    }
  }
  if (opt('save')) writeFileSync(opt('save'), JSON.stringify({ limits: LIMITS, link: { LATENCY_MS, MBPS, SERVER_MS }, results }, null, 2));
  const failed = Object.values(results).filter((r) => !r.pass).length;
  console.log(`\n${failed ? `${failed} scenario(s) above the limits` : 'All scenarios imperceptible'} (input ≤ ${LIMITS.input} ms, stage ≤ ${LIMITS.stage} ms, sharp/complete ≤ ${LIMITS.sharp} ms at p95; blank ≤ ${LIMITS.blank * 100}%)`);
  process.exitCode = failed ? 1 : 0;
}

main();
