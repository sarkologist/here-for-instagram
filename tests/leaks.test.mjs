// Round trips leave nothing behind. Each does something and undoes it (opens
// the player and closes it, goes to another view and back, ...) a few times,
// then more times, and what the page holds on to (leak-probe.js: listeners,
// timers, observed nodes, object URLs, elements, videos, canvases) must not have grown with the extra rounds. A leak in any feature
// that a round trip goes through grows with them.
//
// Scrolling a feed is no round trip (the feed has no end): the memory soak
// covers it (perf/surface.mjs --only grid-soak).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORIGIN, accounts, media, suggested, reel, page, freshContext, logIn } from './stand-in.mjs';

const PROBE = readFileSync(new URL('./leak-probe.js', import.meta.url), 'utf8');
const WARM = 2; // rounds before the first count (caches, first-time setup)
const MORE = 6; // rounds after it
const GRID = { 'sinsta-surface': { layout: 'grid', cols: { following: 3 } } };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGNoIBEwjGoY1TB8NQAAJYSAEGy7FvQAAAAASUVORK5CYII=', 'base64');

async function start(storage = GRID) {
  await freshContext(storage);
  await logIn('111');
  const a = accounts['111'];
  a.feeds.following = [
    media('Calice1', 'alice', { ago: 100 }),
    media('Ccarol1', 'carol', { ago: 300, slides: 3 }),
    media('Calice2', 'alice', { ago: 400, video: true }),
    media('Ccarol2', 'carol', { ago: 500 }),
  ];
  a.feeds.favorites = [media('Cfav1', 'fav_of_a', { ago: 200 })];
  a.feeds.home = [media('Halice', 'alice'), suggested(media('Hstranger', 'stranger', { following: false }))];
  a.tray = [reel('1', 'alice', { ago: 120 }), reel('2', 'carol', { ago: 600 })];
  await page.route('**/test/pic/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
  await page.addInitScript(PROBE);
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('#sinsta-surface .sf-tile');
  // Started: its first timers run (a check at 2 s, Favourites' first fetch at
  // 3 s), so what they leave counts before the rounds, not between them.
  await page.waitForFunction(() => performance.now() > 4000 && window.__leaks.counts().fetching === 0, null, { timeout: 15000 });
}

// What the page holds once it has settled: short timers run out, requests
// answered.
async function counts() {
  await page.mouse.move(1, 1);
  await page.waitForTimeout(1500);
  return page.evaluate(() => window.__leaks.counts());
}

async function roundTrips(round) {
  for (let i = 0; i < WARM; i++) await round();
  const before = await counts();
  for (let i = 0; i < MORE; i++) await round();
  const after = await counts();
  const grew = Object.keys(after).filter((k) => after[k] > before[k]).map((k) => `${k}: ${before[k]} → ${after[k]} after ${MORE} more rounds`);
  assert.deepEqual(grew, []);
}

const tab = async (view) => {
  await page.click(`#sinsta-bar .sinsta-tab[data-view="${view}"]`);
  await page.waitForSelector(`#sinsta-surface .sinsta-tab[data-view="${view}"][aria-current="page"]`);
  await page.waitForSelector('#sinsta-surface .sf-tile, #sinsta-surface .sf-post');
};

test('Round trips leave nothing behind: opening a post in the player and closing it', async () => {
  await start();
  await roundTrips(async () => {
    await page.click('#sinsta-surface .sf-tile[href="/p/Ccarol1/"]');
    await page.waitForSelector('#sinsta-reel-player');
    await page.keyboard.press('ArrowRight'); // on to the next post
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  });
});

test('Round trips leave nothing behind: to another tab of the bar and back', async () => {
  // Keep the same tiles on every round trip, including after a tick.
  await start({ ...GRID, 'sinsta-prefs': { hideSeen: false } });
  await roundTrips(async () => {
    await tab('favorites');
    await tab('algo');
    await tab('following');
  });
});

test('Round trips leave nothing behind: grid to list and back', async () => {
  await start();
  await roundTrips(async () => {
    await page.keyboard.press('g');
    await page.waitForSelector('#sinsta-surface .sf-list .sf-post');
    await page.keyboard.press('g');
    await page.waitForSelector('#sinsta-surface .sf-grid .sf-tile');
  });
});

test('Round trips leave nothing behind: the pointer across every tile, scrubbing a carousel, and off', async () => {
  await start();
  await roundTrips(async () => {
    for (const a of await page.$$('#sinsta-surface .sf-tile')) {
      const b = await a.boundingBox();
      for (const x of [0.2, 0.5, 0.8]) await page.mouse.move(b.x + b.width * x, b.y + b.height / 2, { steps: 2 });
      await page.waitForTimeout(150);
    }
    await page.mouse.move(1, 1);
  });
});

test('Round trips leave nothing behind: opening a story and closing it', async () => {
  await start();
  await roundTrips(async () => {
    await page.click('.sinsta-story');
    await page.waitForSelector('#sinsta-viewer');
    await page.waitForTimeout(500);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#sinsta-viewer', { state: 'detached' });
  });
});
