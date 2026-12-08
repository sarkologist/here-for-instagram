// Moving around within the app costs no requests it doesn't need: no page
// loads (Instagram's router changes the page, as on its own links), and
// nothing already loaded is asked for again. Each request is time a person
// waits, and traffic that could get their account flagged.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, accounts, media, page, freshContext, logIn, settled, queryLog, requestLog, FAVS } from './stand-in.mjs';

const BADGE = '26853171684350625'; // the notifications check, on a timer of its own
const REELS = '28739385832429456'; // favourites' stories, for the row
const GRID = { 'sinsta-surface': { layout: 'grid', cols: { following: 3, favorites: 3 } } };

function feeds() {
  accounts['111'].feeds.following = Array.from({ length: 30 }, (_, i) => media(`Cf${i}`, ['alice', 'carol', 'dave'][i % 3], { ago: 100 * (i + 1) }));
  accounts['111'].feeds.favorites = Array.from({ length: 6 }, (_, i) => media(`Cv${i}`, 'fav_of_a', { ago: 150 * (i + 1) }));
  accounts['111'].posts = { alice: Array.from({ length: 6 }, (_, i) => media(`Pa${i}`, 'alice')) };
}

// Page loads (documents) after the first, and API requests, from here on.
async function counting() {
  const docs = [];
  page.on('request', (r) => {
    if (r.resourceType() === 'document' && r.frame() === page.mainFrame()) docs.push(new URL(r.url()).pathname);
  });
  const from = { q: queryLog.length, r: requestLog.length };
  return {
    docs,
    queries: () => queryLog.slice(from.q).map((q) => q.vars?.variant || q.vars?.username || q.doc).filter((q) => q !== BADGE),
    requests: () => requestLog.slice(from.r).map((r) => r.path),
  };
}

// A stand-in for Instagram's router: on popstate, the page for the address
// goes into main.
async function router(paths) {
  await page.evaluate(async (ps) => {
    const pages = { [location.pathname]: document.querySelector('main').outerHTML };
    for (const p of ps) pages[p] = (await (await fetch(p)).text()).match(/<main>[\s\S]*<\/main>/)[0];
    addEventListener('popstate', () => {
      if (pages[location.pathname]) document.querySelector('main').outerHTML = pages[location.pathname];
    });
  }, paths);
}

const tiles = () => settled(() => page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sf-tile')]
  .filter((t) => t.offsetParent).map((t) => t.getAttribute('href'))));
const playing = (code) => page.waitForFunction((c) => location.pathname === `/p/${c}/` && document.querySelector('#sinsta-reel-player .sr-track'), code);

async function open() {
  await freshContext({ ...GRID, ...FAVS }); // favourites' list started: that asks once, whenever it does
  await logIn('111');
  feeds();
  await page.goto(`${ORIGIN}/?variant=following`);
  await tiles();
  await page.waitForTimeout(500);
}

test('Switching views and back redraws what was loaded: no page load, no feed asked for again', async () => {
  await open();
  const n = await counting();
  for (const view of ['favorites', 'following', 'favorites', 'following']) {
    await page.click(`#sinsta-bar .sinsta-tab[href*="${view}"]`);
    await page.waitForFunction((v) => location.search.includes(v), view);
    await tiles();
  }
  assert.deepEqual(n.docs, []);
  // Favourites' feed and its stories once, on its first visit; nothing else.
  assert.deepEqual(n.queries().sort(), [REELS, 'favorites'].sort());
});

test('Player: stepping, Back and Forward through posts, and closing ask Instagram for nothing again', async () => {
  await open();
  await router([]);
  const n = await counting();
  await page.click('.sf-tile[href="/p/Cf0/"]');
  await playing('Cf0');
  for (const code of ['Cf1', 'Cf2', 'Cf3']) {
    await page.keyboard.press('ArrowDown');
    await playing(code);
  }
  for (const code of ['Cf2', 'Cf1', 'Cf0']) {
    await page.evaluate(() => history.back());
    await playing(code);
  }
  for (const code of ['Cf1', 'Cf2']) {
    await page.evaluate(() => history.forward());
    await playing(code);
  }
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  await page.waitForTimeout(500);
  assert.deepEqual(n.docs, []);
  assert.deepEqual(n.queries(), []);
  // Per post at most its song and its comments, once each, whichever way
  // it was reached.
  const rest = n.requests();
  assert.ok(rest.every((p) => /^\/api\/v1\/media\/\d+\/(info|comments)\/$/.test(p)), `other requests: ${rest}`);
  assert.equal(new Set(rest).size, rest.length, `repeated: ${rest}`);
});

test('Home to a profile and back, twice: no page load; neither the feed nor the profile asked for again', async () => {
  await open();
  await router(['/alice/']);
  const n = await counting();
  for (let i = 0; i < 2; i++) {
    // As a name's link does (go(): Instagram's router, no page load).
    await page.evaluate(() => {
      history.pushState({}, '', '/alice/');
      dispatchEvent(new PopStateEvent('popstate'));
    });
    await page.waitForFunction(() => document.querySelector('main #sinsta-surface.sf-inline .sf-tile'));
    await page.evaluate(() => history.back());
    await page.waitForFunction(() => location.pathname === '/' && document.documentElement.hasAttribute('data-sinsta-surface'));
    await tiles();
  }
  await page.waitForTimeout(500);
  assert.deepEqual(n.docs, []);
  // The profile's posts on the first visit only; the feed not again.
  assert.deepEqual(n.queries(), ['alice']);
});
