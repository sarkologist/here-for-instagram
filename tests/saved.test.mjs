// Your saved posts, and collections of them, in the same list or grid as
// the rest, in Instagram's page under the name; without Hide seen.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accounts, freshContext, logIn, media, NOW, ORIGIN, page, requestLog } from './stand-in.mjs';

const GRID = { 'sinsta-surface': { layout: 'grid', cols: { following: 3, saved: 3 } } };
const ALL = '/me/saved/all-posts/';
const TRIPS = '/me/saved/trips/171/';
const FOOD = '/me/saved/food/172/';

async function openSaved(path = ALL, storage = GRID, set = () => {}) {
  await freshContext(storage);
  await logIn('111');
  const trips = [media('Vt1', 'ann'), media('Vt2', 'bob', { slides: 3 })];
  accounts['111'].collections = [{ id: '171', name: 'trips' }, { id: '172', name: 'food' }];
  accounts['111'].saved = {
    '': [media('Va1', 'ann', { video: true }), ...Array.from({ length: 19 }, (_, i) => media(`Va${i + 2}`, `user${i}`))],
    171: trips,
    172: [media('Vf1', 'cat')],
  };
  accounts['111'].feeds.following = [media('Fa', 'alice'), media('Fb', 'carol')];
  set(accounts['111']);
  await page.goto(ORIGIN + path);
}
const hrefs = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sf-tile')].map((a) => a.getAttribute('href')));
const inline = (n) => page.waitForFunction((k) => document.querySelectorAll('main #sinsta-surface.sf-inline .sf-tile').length >= k, n);
const asked = (part) => requestLog.filter((r) => r.path.includes(part)).length;

// Instagram's router: the address, then (after `ms`) its page for it.
const nav = (path, ms = 0) => page.evaluate(async ([p, wait]) => {
  const main = (await (await fetch(p)).text()).match(/<main>[\s\S]*<\/main>/)[0];
  history.pushState({}, '', p);
  window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  setTimeout(() => { document.querySelector('main').outerHTML = main; }, wait);
}, [path, ms]);

test('Saved posts: the same tiles, under the name, with no Hide seen and no tabs; more load on scrolling', async () => {
  await openSaved();
  await inline(12);
  const got = await page.evaluate(() => {
    const surface = document.querySelector('#sinsta-surface');
    const shows = (q) => [...surface.querySelectorAll(q)].some((n) => n.offsetParent);
    return {
      underName: document.querySelector('.head').getBoundingClientRect().bottom <= surface.getBoundingClientRect().top + 1,
      name: getComputedStyle(document.querySelector('.head')).visibility,
      native: getComputedStyle(document.querySelector('main .grid')).display,
      wide: surface.getBoundingClientRect().width > 900,
      toggle: shows('.sinsta-toggle'),
      tabs: shows('.sinsta-tab'),
      gear: shows('.sinsta-gear'),
      title: document.title,
    };
  });
  assert.deepEqual(got, { underName: true, name: 'visible', native: 'none', wide: true, toggle: false, tabs: false, gear: true, title: 'Saved • Instagram' });
  assert.equal((await hrefs())[0], '/reel/Va1/');
  await page.mouse.move(640, 600);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 800);
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-tile').length === 20, null, { timeout: 10000 });
  await page.waitForFunction(() => /everything saved here/.test(document.querySelector('#sinsta-surface .sr-status').textContent));
});

test('Saved posts: ones seen before show as any other, and looking at them marks nothing', async () => {
  await openSaved(ALL, { ...GRID, 'sinsta-seen': { Va2: NOW - 86400 } });
  await inline(12);
  assert.ok((await hrefs()).includes('/p/Va2/'));
  assert.equal(await page.evaluate(() => document.querySelectorAll('#sinsta-surface :is(.sf-seen, .sf-mark)').length), 0);
  const seen = () => page.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('sinsta-seen')).map(([, v]) => v).join());
  await page.hover('#sinsta-surface .sf-tile[href="/p/Va3/"]');
  await page.waitForTimeout(1300);
  await page.click('#sinsta-surface .sf-tile[href="/p/Va3/"]');
  await page.waitForSelector('#sinsta-reel-player');
  await page.waitForTimeout(1300);
  assert.ok(!(await seen()).includes('Va3'));
});

test('A collection: its posts, in the list too, saved and ticked as in it', async () => {
  await openSaved(TRIPS);
  await inline(2);
  assert.deepEqual(await hrefs(), ['/p/Vt1/', '/p/Vt2/']);
  assert.equal(asked('/feed/collection/171/posts/'), 1);
  assert.equal(asked('/feed/saved/posts/'), 0);
  await page.hover('#sinsta-surface .sf-tile[href="/p/Vt1/"]');
  assert.ok(await page.evaluate(() => document.querySelector('.sf-tile[href="/p/Vt1/"] [data-act="save"]').hasAttribute('data-on')));
  await page.hover('#sinsta-surface .sf-tile[href="/p/Vt1/"] [data-act="save"]');
  await page.waitForFunction(() => [...document.querySelectorAll('[aria-pressed="true"][data-on]')].some((n) => n.textContent.includes('trips')));
  await page.mouse.move(5, 5);
  await page.keyboard.press('g');
  await page.waitForFunction(() => document.querySelectorAll('main #sinsta-surface.sf-inline .sf-post').length === 2);
});

test('Saved posts: your collections, saved audio and a page that can\'t be loaded stay Instagram\'s', async () => {
  await openSaved('/me/saved/');
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-surface') || getComputedStyle(document.querySelector('main')).visibility !== 'visible'), false);
  await openSaved(ALL, GRID, (a) => { a.saved = null; });
  await page.waitForFunction(() => !document.querySelector('#sinsta-surface') && getComputedStyle(document.querySelector('main .grid')).display !== 'none'
    && getComputedStyle(document.querySelector('main')).visibility === 'visible', null, { timeout: 8000 });
});

test('An empty collection shows Instagram\'s note without waiting', async () => {
  await openSaved(TRIPS, GRID, (a) => { a.saved[171] = []; });
  await page.waitForFunction(() => document.querySelector('main .none') && getComputedStyle(document.querySelector('main .none')).visibility === 'visible', null, { timeout: 1500 });
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-surface')), false);
});

test('From one collection to another: the first\'s page doesn\'t show with the second\'s posts, nor without ours', async () => {
  await openSaved(TRIPS);
  await inline(2);
  await page.evaluate(() => {
    window.__bad = [];
    const look = () => {
      const main = document.querySelector('main');
      const shows = main && getComputedStyle(main).visibility === 'visible';
      const name = document.querySelector('main .head')?.textContent.trim();
      const ours = [...document.querySelectorAll('#sinsta-surface .sf-tile')].map((a) => a.getAttribute('href'));
      // (The page before, whole, is fine for the frame till the next sync.)
      const whole = name === 'trips' ? '/p/Vt1/,/p/Vt2/' : '/p/Vf1/';
      if (shows && ours.join() !== whole) window.__bad.push([name, ours]);
      requestAnimationFrame(look);
    };
    look();
  });
  await nav(FOOD, 700);
  await page.waitForFunction(() => document.querySelector('#sinsta-surface .sf-tile[href="/p/Vf1/"]') && document.querySelector('main .head').textContent.trim() === 'food');
  await page.waitForTimeout(200);
  assert.deepEqual(await page.evaluate(() => window.__bad), []);
  assert.deepEqual(await hrefs(), ['/p/Vf1/']);
});

test('Saved posts come again after something was saved or taken out, those known showing meanwhile', async () => {
  await openSaved();
  await inline(12);
  // Gone to and come back to with nothing saved: not asked again.
  await nav(FOOD);
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vf1/"]');
  const before = asked('/feed/saved/posts/');
  await nav(ALL);
  await inline(12);
  assert.equal(asked('/feed/saved/posts/'), before);
  // Taken out here, it stays, to put back.
  await page.hover('#sinsta-surface .sf-tile[href="/p/Va2/"]');
  await page.click('#sinsta-surface .sf-tile[href="/p/Va2/"] [data-act="save"]');
  await page.waitForFunction(() => /Removed from saved/.test(document.querySelector('.sf-toast')?.textContent || ''));
  assert.ok((await hrefs()).includes('/p/Va2/'));
  accounts['111'].saved[''] = [media('Vnew', 'dan'), ...accounts['111'].saved[''].filter((m) => m.code !== 'Va2')];
  await page.mouse.move(5, 5);
  await nav(FOOD);
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vf1/"]');
  let open;
  accounts['111'].savedGate = new Promise((r) => { open = r; });
  await nav(ALL);
  await inline(12); // (those known, the answer still to come)
  open();
  await page.waitForFunction(() => document.querySelector('#sinsta-surface .sf-tile').getAttribute('href') === '/p/Vnew/');
  assert.ok(!(await hrefs()).includes('/p/Va2/'));
});
