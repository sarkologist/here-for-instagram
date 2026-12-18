// Presses, scrolls and goes about at random on the stand-in, and checks after
// each few steps that what must always hold does (the rules, in fuzz-page.js).
// Not part of `npm test`: it takes as long as it is given. Moves wait for the
// app to be up (after a reload too), so only the extension's start races the
// sidebar drawn late.
//
//   node fuzz.mjs                      10 runs of 40 moves, from a new seed
//   FUZZ_SEED=7 FUZZ_RUNS=1 node fuzz.mjs   that run again (see below)
//   EXT_SRC=dir node fuzz.mjs          on the extension in dir
//
// A seed fixes the settings and how moves are chosen. What there is to press
// depends on when things load, so a run again goes the same way only until
// timing tells (often half its moves): each failure prints the moves that led
// to it. FUZZ_STEPS: moves a run. FUZZ_SKIP: rules to leave
// out, separated by "|". FUZZ_JSON: a file to add each run's outcome to, a line
// each.

import { test } from 'node:test';
import { appendFileSync, readFileSync } from 'node:fs';
import { ORIGIN, accounts, media, suggested, ad, reel, videoReel, highlight, page as tab, freshContext, logIn, commentsOf, FAVS } from './stand-in.mjs';

const START = Number(process.env.FUZZ_SEED || Math.floor(Math.random() * 1e6));
const RUNS = Number(process.env.FUZZ_RUNS || 10);
const STEPS = Number(process.env.FUZZ_STEPS || 40);
const SKIP = (process.env.FUZZ_SKIP || '').split('|').filter(Boolean);
const PATIENCE_MS = 4000; // a rule may be broken this long while things load
const IDLE_CHANGES = 60; // changes to the page in a second with nothing done

const IN_PAGE = readFileSync(new URL('./fuzz-page.js', import.meta.url), 'utf8');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGNoIBEwjGoY1TB8NQAAJYSAEGy7FvQAAAAASUVORK5CYII=', 'base64');

// Numbers from a seed (mulberry32).
function dice(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    chance: (p) => next() < p,
    upTo: (n) => Math.floor(next() * n),
    pick: (list) => list[Math.floor(next() * list.length)],
    // One of [[weight, value], ...].
    weigh: (list) => {
      let n = next() * list.reduce((sum, [w]) => sum + w, 0);
      return list.find(([w]) => (n -= w) < 0)[1];
    },
  };
}

// Posts of every kind: photos, carousels, videos, songs, collabs, tags.
// The codes carry the seed: the stand-in keeps every post made in this
// process, and a code made again would find an earlier run's.
function fill(d, seed) {
  const some = (name, n, users, more = {}) => Array.from({ length: n }, (_, i) => media(`${name}${seed.toString(36)}_${i}`, users[i % users.length], {
    ago: 60 + i * 300, slides: d.chance(0.4) ? 2 + d.upTo(5) : 1, video: d.chance(0.25), caption: `post${[' ', '  ', '\t', '\u00a0'][i % 4]}${i}\nmore #x`,
    song: d.chance(0.15) ? `Song ${i}` : null, saved: d.chance(0.1),
    coauthors: d.chance(0.1) ? [{ username: 'carol', following: true }] : [], tags: d.chance(0.2) ? [[{ username: 'carol', x: 0.5, y: 0.5 }]] : [], ...more,
  }));
  const a = accounts['111'];
  a.tray = [reel('1', 'alice', { ago: 500 }), videoReel('2', 'carol'), reel('3', 'fav_of_a', { ago: 900 }), reel('6', 'late_fav', { ago: 700, watched: true })];
  a.feeds.following = some('Fo', 30, ['alice', 'carol', 'nostory', 'late_fav']);
  a.feeds.favorites = some('Fa', 14, ['fav_of_a']);
  a.feeds.home = some('Ho', 30, ['stranger', 'other', 'third'], { following: false }).map((m, i) => (i % 7 === 5 ? ad(m) : suggested(m)));
  a.explore = some('Ex', 24, ['stranger', 'other'], { following: false });
  a.search = { cats: some('Sc', 14, ['other'], { following: false }), dogs: some('Sd', 4, ['third'], { following: false }) };
  a.posts = { alice: some('Pa', 26, ['alice']), carol: some('Pc', 3, ['carol']), nostory: some('Pn', 13, ['nostory']) };
  a.tabs = { alice: { reels: some('Ra', 14, ['alice'], { video: true, slides: 1 }), reposts: some('Rp', 3, ['carol']), tagged: some('Rt', 5, ['carol']) } };
  a.collections = [{ id: '171', name: 'trips' }, { id: '172', name: 'food' }];
  a.saved = { '': some('Va', 20, ['carol', 'other'], { saved: true }), 171: some('Vt', 5, ['alice'], { saved: true }), 172: [] };
  a.highlights = { alice: [highlight('77', 'alice', 'Trips', 3)] };
  for (const m of a.feeds.following.slice(0, 5)) commentsOf[m.pk] = [{ pk: `c${m.pk}`, text: 'nice', created_at: 1, user: { pk: 'u-other', username: 'other', profile_pic_url: `${ORIGIN}/test/pic/other.jpg` }, comment_like_count: 0, child_comment_count: 0 }];
  return [...a.feeds.following, ...a.feeds.home.map((x) => x.media || x.explore_story.media)].map((m) => m.code);
}

const KEYS = ['Escape', 'Escape', 'Escape', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'Space', 'g', 'g', '-', '+', 'l', 'c', 's', 't', 'm', 'v', 'j', 'k', '<', '>', 'End', 'Home', 'PageDown', 'Shift+ArrowRight'];
const SIZES = [[1280, 900], [1280, 900], [1000, 700], [1600, 1000], [800, 900]];

// `job`, or a failure once it has taken STEP_MS (the page stuck, say).
const STEP_MS = 30000;
function within(job, what) {
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error(`${what} took over ${STEP_MS / 1000} s`)), STEP_MS); });
  return Promise.race([job, late]).finally(() => clearTimeout(timer));
}

async function run(seed) {
  const log = [];
  const found = []; // { rule, what }
  try {
    await walk(seed, log, found);
  } catch (e) {
    found.push({ rule: 'the run goes to its end', what: String(e).split('\n')[0], when: 'when it stopped' });
  }
  if (process.env.FUZZ_JSON) appendFileSync(process.env.FUZZ_JSON, `${JSON.stringify({ seed, ext: process.env.EXT_SRC || '', found, log })}\n`);
  return { found, log };
}

async function walk(seed, log, found) {
  const d = dice(seed);
  const layout = d.pick(['grid', 'grid', 'list']);
  const slow = d.pick([60, 300, 900]); // the longest an answer takes, ms
  const failing = d.chance(0.25) ? 0.08 : 0; // how many requests fail
  const sidebarLate = d.pick([0, 300, 1500]);
  await freshContext({ 'sinsta-surface': { layout, cols: { following: 3, profile: 3 } }, ...FAVS });
  await logIn('111');
  const codes = fill(d, seed);
  const page = tab; // (this run's, should a later one start meanwhile)
  const errors = [];
  page.on('pageerror', (e) => errors.push(e));
  const breaches = []; // frame rules broken, as they are
  await page.exposeFunction('__fuzzBroke', (rule, what) => breaches.push({ rule, what }));
  const net = dice(seed * 7919 + 13);
  const later = (max) => new Promise((r) => setTimeout(r, net.next() * max));
  await page.route('**/test/pic/**', async (route) => {
    await later(slow);
    await route.fulfill({ contentType: 'image/png', headers: { 'cache-control': 'max-age=600' }, body: PNG }).catch(() => {});
  });
  await page.route('**/test/vid/**', async (route) => {
    await later(slow);
    await route.fallback().catch(() => {});
  });
  await page.route(/instagram\.com\/(api|graphql)\//, async (route) => {
    await later(slow);
    if (net.chance(failing)) {
      log.push(`   (answered 500: ${new URL(route.request().url()).pathname})`);
      await route.fulfill({ status: 500, body: '' }).catch(() => {});
    }
    else await route.fallback().catch(() => {});
  });
  // Pages the stand-in doesn't have (messages, a stranger's profile): as Home's, which the app then fills.
  await page.route((url) => url.origin === ORIGIN && !/^\/(test|api|graphql)\//.test(url.pathname), (route) => {
    const { pathname } = new URL(route.request().url());
    const has = pathname === '/' || /^\/(explore\/(search\/keyword\/)?|reels\/.*|stories\/.*|([\w.]+\/)?(p|reel)\/[\w-]+\/|(alice|carol|nostory)\/((reels|reposts|tagged)\/)?|me\/saved\/((all-posts|[\w-]+\/\d+)\/)?)$/.test(pathname);
    const slash = /^\/(alice|carol|nostory)$/.test(pathname);
    return route.fallback(has ? {} : { url: slash ? `${ORIGIN}${pathname}/` : `${ORIGIN}/` }).catch(() => {});
  });
  await page.addInitScript(`window.__fuzzOpts = ${JSON.stringify({ seed, sidebarLate })};\n${IN_PAGE}`);
  const paths = ['/', '/?variant=following', '/?variant=favorites', '/?variant=algo', '/explore/', '/explore/search/keyword/?q=cats', '/explore/search/keyword/?q=dogs', '/reels/', '/alice/', '/alice', '/carol/', '/nostory/',
    '/alice/reels/', '/alice/tagged/', '/me/saved/', '/me/saved/all-posts/', '/me/saved/trips/171/', '/me/saved/food/172/', '/direct/inbox/', `/p/${codes[0]}/`, `/reel/${codes[3]}/`, '/stories/alice/1001/'];
  const start = d.pick(paths);
  log.push(`seed ${seed}: ${layout}, answers within ${slow} ms, ${failing * 100}% fail, sidebar after ${sidebarLate} ms`, `open ${start}`);
  await page.goto(ORIGIN + start);

  const up = () => page.waitForFunction(() => window.__fuzz && window.__fuzz.up, null, { timeout: 10000 });
  const at = () => page.evaluate(() => location.pathname + location.search).catch(() => '?');
  const moves = {
    async press() {
      const kinds = await page.evaluate(() => window.__fuzz.targets());
      if (!kinds.length) return 'nothing to press';
      const t = d.pick(d.pick(kinds));
      await page.mouse.click(t.x, t.y);
      return `press ${t.kind} "${t.name}" at ${t.x},${t.y}`;
    },
    async hover() {
      const kinds = await page.evaluate(() => window.__fuzz.targets());
      if (!kinds.length) return 'nothing to hover';
      const t = d.pick(d.pick(kinds));
      await page.mouse.move(t.x, t.y, { steps: 1 + d.upTo(6) });
      return `hover ${t.kind} "${t.name}" at ${t.x},${t.y}`;
    },
    async sweep() {
      const { width, height } = page.viewportSize();
      const [x, y, x2] = [100 + d.upTo(width - 120), 100 + d.upTo(height - 120), 100 + d.upTo(width - 120)];
      await page.mouse.move(x, y);
      await page.mouse.move(x2, y, { steps: 12 });
      return `sweep from ${x},${y} to ${x2},${y}`;
    },
    async sidebar() {
      await page.mouse.move(30, 120 + d.upTo(300), { steps: 3 });
      return 'onto the sidebar';
    },
    async key() {
      const k = d.pick(KEYS);
      await page.keyboard.press(k);
      return `key ${k}`;
    },
    async wheel() {
      const [x, y] = d.weigh([[5, [0, d.pick([120, 400, 900, -400, -900])]], [2, [d.pick([120, 400, -400]), 0]]]);
      await page.mouse.wheel(x, y);
      return `wheel ${x},${y}`;
    },
    async back() {
      const n = d.pick([-1, -1, -1, 1, -2]);
      await page.evaluate((k) => history.go(k), n);
      return `history ${n}`;
    },
    async visit() {
      const p = d.pick(paths);
      await page.evaluate((to) => window.__fuzz.visit(to), p);
      return `Instagram goes to ${p}`;
    },
    async size() {
      const [width, height] = d.pick(SIZES);
      await page.setViewportSize({ width, height });
      return `window ${width} x ${height}`;
    },
    async reload() {
      await page.reload();
      await up();
      return 'reload';
    },
  };
  // With a post or story open, mostly keys; on a page that is Instagram's alone, mostly away.
  const OPEN = [[8, 'press'], [3, 'hover'], [14, 'key'], [3, 'wheel'], [4, 'back'], [1, 'visit'], [1, 'size'], [0.4, 'reload']];
  const THEIRS = [[4, 'visit'], [3, 'back'], [3, 'press'], [1, 'key'], [1, 'sidebar']];
  const WEIGHTS = [[10, 'press'], [4, 'hover'], [2, 'sweep'], [2, 'sidebar'], [8, 'key'], [4, 'wheel'], [4, 'back'], [2, 'visit'], [1, 'size'], [0.4, 'reload']];

  // Rules broken now may hold in a moment: asks until they do, or not.
  async function check(when) {
    const end = Date.now() + PATIENCE_MS;
    for (;;) {
      const got = await within(page.evaluate((skip) => window.__fuzz.check(skip), SKIP), 'checking');
      for (const b of breaches) if (!SKIP.includes(b.rule) && !got.frames.some((f) => f.rule === b.rule)) got.frames.push(b);
      if (errors.length) got.frames.push({ rule: 'no script throws', what: String(errors[0].stack || errors[0]).split('\n').slice(0, 4).join(' | ') });
      if (got.frames.length) return found.push(...got.frames.map((f) => ({ ...f, when })));
      if (!got.now.length) return;
      if (Date.now() > end) return found.push(...got.now.map((f) => ({ ...f, when })));
      await page.waitForTimeout(150);
    }
  }

  await up();
  await check('at the start');
  for (let n = 0; n < STEPS && !found.length;) {
    // Some moves quickly one after the other, then a look.
    for (let burst = d.pick([1, 1, 2, 3, 5]); burst > 0 && n < STEPS; burst--, n++) {
      const name = d.weigh(await page.evaluate(() => (window.__fuzz.open() ? 'open' : window.__fuzz.ours() ? 'ours' : 'theirs')).then((w) => ({ open: OPEN, ours: WEIGHTS, theirs: THEIRS })[w]).catch(() => WEIGHTS));
      let did;
      try {
        did = await within(moves[name](), `${name}`);
      } catch (e) {
        did = `${name} failed: ${String(e).split('\n')[0]}`; // (the page went on meanwhile)
      }
      // Out of Instagram, past the first page: come back.
      if (!page.url().startsWith(ORIGIN)) await page.goto(ORIGIN + start);
      await up();
      log.push(`${n + 1}. ${did}  [${await at()}]`);
      await page.waitForTimeout(d.pick([0, 0, 40, 150, 500]));
    }
    await check(`after move ${n}`);
  }
  // With nothing wrong till here: at rest, the page is; and Escape and Home
  // lead out of wherever this ended.
  if (!found.length) {
    await page.mouse.move(640, 5);
    await page.waitForTimeout(1000 + 3 * slow); // (a story on its way opens only once it is in)
    for (let i = 0; i < 5; i++) await page.keyboard.press('Escape');
    log.push('Escape, 5 times');
    await page.waitForTimeout(1500);
    if (await page.evaluate(() => !!document.querySelector('#sinsta-viewer, #sinsta-reel-player'))) found.push({ rule: 'Escape closes what is open', what: await at(), when: 'at the end' });
    const idle = await within(page.evaluate(() => window.__fuzz.idle()), 'waiting at rest');
    if (idle > IDLE_CHANGES) found.push({ rule: 'a page left alone is at rest', what: `${idle} changes in a second`, when: 'at the end' });
    await check('at the end');
  }
  if (!found.length && !failing) {
    await page.evaluate(() => window.__fuzz.visit('/?variant=following'));
    log.push('Instagram goes to /?variant=following');
    const ok = await page.waitForFunction(() => document.querySelector('#sinsta-surface:not(.sf-inline)') && !document.querySelector('.sr-spinner'), null, { timeout: 15000 }).catch(() => null);
    if (!ok) found.push({ rule: 'Home comes back', what: await at(), when: 'at the end' });
    else await check('back at Home');
  }
}

for (let seed = START; seed < START + RUNS; seed++) {
  test(`seed ${seed}`, { timeout: 300000 }, async () => {
    const { found, log } = await run(seed);
    if (found.length) throw new Error(`${found.map((f) => `${f.rule}: ${f.what} (${f.when})`).join('\n')}\n\n${log.join('\n')}`);
  });
}
