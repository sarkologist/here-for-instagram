// Your saved posts, and collections of them, in the same list or grid as
// the rest, in Instagram's page under the name; without Hide seen.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accounts, freshContext, logIn, media, NOW, ORIGIN, page, requestLog, saveCalls } from './stand-in.mjs';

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
  const seen = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('sinsta-seen:')).map((k) => k.slice(12)));
  assert.deepEqual(await seen(), ['Va2']); // (what's kept is where this looks)
  await page.hover('#sinsta-surface .sf-tile[href="/p/Va3/"]');
  await page.waitForTimeout(1300);
  await page.click('#sinsta-surface .sf-tile[href="/p/Va3/"]');
  await page.waitForSelector('#sinsta-reel-player');
  await page.waitForTimeout(1300);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  // Nor scrolling past them in the list.
  await page.mouse.move(5, 5);
  await page.keyboard.press('g');
  await page.waitForSelector('#sinsta-surface .sf-post');
  await page.mouse.move(640, 600);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(400);
  }
  assert.deepEqual(await seen(), ['Va2']);
  assert.equal(await page.evaluate(() => document.querySelectorAll('#sinsta-surface :is(.sf-seen, .sf-mark)').length), 0);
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
  await page.waitForSelector('.sf-saveto', { state: 'detached' });
  await page.keyboard.press('g');
  await page.waitForFunction(() => document.querySelectorAll('main #sinsta-surface.sf-inline .sf-post').length === 2);
});

test('Saved posts: your collections, saved audio and a page that can\'t be loaded stay Instagram\'s', async () => {
  await openSaved('/me/saved/');
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-surface') || getComputedStyle(document.querySelector('main')).visibility !== 'visible'), false);
  await openSaved('/me/saved/audio/');
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-surface') || getComputedStyle(document.querySelector('main .grid')).display === 'none'), false);
  assert.equal(asked('/feed/collection/') + asked('/feed/saved/'), 0);
  await openSaved(ALL, GRID, (a) => { a.saved = null; });
  await page.waitForFunction(() => !document.querySelector('#sinsta-surface') && getComputedStyle(document.querySelector('main .grid')).display !== 'none'
    && getComputedStyle(document.querySelector('main')).visibility === 'visible', null, { timeout: 8000 });
});

test('An empty collection shows Instagram\'s note without waiting', async () => {
  await openSaved(TRIPS, GRID, (a) => { a.saved[171] = []; });
  await page.waitForFunction(() => document.querySelector('main .none') && getComputedStyle(document.querySelector('main .none')).visibility === 'visible', null, { timeout: 1500 });
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-surface')), false);
});

// `slow`: past the time Instagram's page is kept hidden for (it shows then,
// without ours).
for (const [ms, slow] of [[700, false], [2600, true]]) test(`From one collection to another${slow ? ', slowly' : ''}: the first's page doesn't show with the second's posts${slow ? '' : ', nor without ours'}`, async () => {
  await openSaved(TRIPS);
  await inline(2);
  await page.evaluate((slow) => {
    window.__bad = [];
    const look = () => {
      const main = document.querySelector('main');
      const shows = main && getComputedStyle(main).visibility === 'visible';
      const head = document.querySelector('main .head');
      const name = head && head.getClientRects().length ? head.textContent.trim() : ''; // (hidden with its page once ours stands alone)
      const ours = [...document.querySelectorAll('#sinsta-surface .sf-tile')].map((a) => a.getAttribute('href'));
      // (The page before, whole, is fine for the frame till the next sync.)
      const whole = name === 'trips' ? '/p/Vt1/,/p/Vt2/' : '/p/Vf1/';
      if (shows && ours.join() !== whole && !(slow && !ours.length)) window.__bad.push([name, ours]);
      requestAnimationFrame(look);
    };
    look();
  }, slow);
  await nav(FOOD, ms);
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
  // Taken out here, it goes.
  await page.hover('#sinsta-surface .sf-tile[href="/p/Va2/"]');
  await page.click('#sinsta-surface .sf-tile[href="/p/Va2/"] [data-act="save"]');
  await page.waitForFunction(() => [...document.querySelectorAll('.sf-toast')].some((t) => /Removed from saved/.test(t.textContent)));
  assert.ok(!(await hrefs()).includes('/p/Va2/'));
  accounts['111'].saved[''] = [media('Vnew', 'dan'), ...accounts['111'].saved[''].filter((m) => m.code !== 'Va2')];
  await page.mouse.move(5, 5);
  await nav(FOOD);
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vf1/"]');
  let open;
  accounts['111'].savedGate = new Promise((r) => { open = r; });
  await nav(ALL);
  await inline(11); // (those known, the answer still to come)
  open();
  await page.waitForFunction(() => document.querySelector('#sinsta-surface .sf-tile').getAttribute('href') === '/p/Vnew/');
  assert.ok(!(await hrefs()).includes('/p/Va2/'));
});

test('Pages without posts that say there are more are asked for at a distance, and not without end', async () => {
  await openSaved(ALL, GRID, (a) => { a.savedBare = true; });
  await page.waitForTimeout(5000);
  const n = asked('/feed/saved/posts/');
  assert.ok(n >= 1 && n <= 4, `${n} requests in 5 s`);
});

// All 20 of them loaded, and the reader at the end.
async function toTheEnd() {
  await inline(12);
  await page.mouse.move(640, 600);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 800);
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-tile').length === 20, null, { timeout: 10000 });
}
// Its Save button pressed, and the answer in.
async function press(code) {
  const tile = `#sinsta-surface .sf-tile[href="/p/${code}/"]`;
  const before = saveCalls.length;
  await page.hover(tile);
  await page.click(`${tile} [data-act="save"]`);
  while (saveCalls.length === before) await page.waitForTimeout(20);
  await page.waitForTimeout(150);
  await page.mouse.move(5, 5);
}
// Taken out and put back, in the player, which stays on it.
async function outAndIn(code) {
  await page.click(`#sinsta-surface .sf-tile[href="/p/${code}/"]`);
  await page.waitForSelector('#sinsta-reel-player');
  for (let i = 0; i < 2; i++) {
    const before = saveCalls.length;
    await page.keyboard.press('s');
    while (saveCalls.length === before) await page.waitForTimeout(20);
    await page.waitForTimeout(150);
  }
  await page.keyboard.press('Escape'); // (the collections)
  if (await page.$('#sinsta-reel-player')) await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  await page.mouse.move(5, 5);
}
async function takeOut(code) {
  await press(code);
  accounts['111'].saved[''] = accounts['111'].saved[''].filter((m) => m.code !== code);
}
// `first`: the post to wait for once back.
async function awayAndBack(first = '/reel/Va1/') {
  await nav(FOOD);
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vf1/"]');
  await nav(ALL);
  await page.waitForSelector(`#sinsta-surface .sf-tile[href="${first}"]`);
}

test('A long list that loads again after a change keeps what was loaded past its first page, less what was taken out', async () => {
  await openSaved();
  await toTheEnd();
  await takeOut('Va18');
  const before = asked('/feed/saved/posts/');
  await awayAndBack();
  await page.waitForFunction(() => !document.querySelector('#sinsta-surface .sf-tile[href="/p/Va18/"]'), null, { timeout: 5000 });
  const got = await hrefs();
  assert.equal(got.length, 19);
  assert.equal(new Set(got).size, 19);
  assert.ok(got.includes('/p/Va20/'));
  assert.equal(asked('/feed/saved/posts/'), before + 1);
});

test('Loading again that fails keeps the posts known, and the next visit tries again', async () => {
  await openSaved();
  await inline(12);
  await takeOut('Va2');
  const { saved } = accounts['111'];
  accounts['111'].saved = { ...saved, '': null };
  await awayAndBack();
  await page.waitForTimeout(4500); // (three tries, 1 s and 2 s apart)
  assert.ok((await hrefs()).length >= 11, 'the posts known stay');
  accounts['111'].saved = saved;
  await awayAndBack();
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-tile').length >= 12 && !document.querySelector('#sinsta-surface .sf-tile[href="/p/Va2/"]'), null, { timeout: 5000 });
});

test('Saved again from another view, whose copy says it isn\'t, a post stays in the collection it\'s in', async () => {
  await openSaved(TRIPS, GRID, (a) => {
    a.saved[171] = Array.from({ length: 20 }, (_, i) => media(`Vt${i + 1}`, `user${i}`));
    a.feeds.following = [a.saved[171][17], media('Fb', 'carol')];
  });
  await toTheEnd();
  await nav('/?variant=following');
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vt18/"]');
  await press('Vt18');
  // Another taken out of it, so it loads again.
  await nav(TRIPS);
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vt1/"]');
  await press('Vt2');
  accounts['111'].saved[171] = accounts['111'].saved[171].filter((m) => m.code !== 'Vt2');
  await nav(FOOD);
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vf1/"]');
  await nav(TRIPS);
  await page.waitForFunction(() => document.querySelector('#sinsta-surface .sf-tile[href="/p/Vt1/"]') && !document.querySelector('#sinsta-surface .sf-tile[href="/p/Vt2/"]'), null, { timeout: 5000 });
  const got = await hrefs();
  assert.equal(got.length, 19);
  assert.ok(got.includes('/p/Vt18/'));
});

test('A post taken out while the list loads again stays out, though the answer says it\'s in', async () => {
  await openSaved();
  await inline(12);
  await outAndIn('Va2');
  await nav(FOOD);
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vf1/"]');
  let open;
  accounts['111'].savedGate = new Promise((r) => { open = r; });
  await nav(ALL);
  await inline(12);
  saveCalls.length = 0;
  await press('Va3');
  open();
  await page.waitForTimeout(1200);
  assert.ok(!(await hrefs()).includes('/p/Va3/'));
  assert.ok((await hrefs()).includes('/p/Va2/'));
  assert.deepEqual(saveCalls.map((c) => c.kind), ['unsave']);
});

test('Loading again after one post moved to the end of the first page loses none of those before it', async () => {
  await openSaved();
  await toTheEnd();
  await outAndIn('Va15');
  const all = accounts['111'].saved[''];
  const moved = all.find((m) => m.code === 'Va15');
  accounts['111'].saved[''] = [...Array.from({ length: 11 }, (_, i) => media(`Vn${i}`, 'dan')), moved, ...all.filter((m) => m !== moved)];
  await awayAndBack('/p/Vn0/');
  await page.mouse.move(640, 600);
  await page.waitForFunction(() => {
    window.scrollBy(0, 300);
    window.dispatchEvent(new WheelEvent('wheel'));
    return /everything saved here/.test(document.querySelector('#sinsta-surface .sr-status').textContent);
  }, null, { timeout: 15000, polling: 200 });
  assert.equal((await hrefs()).length, 31);
});

test('From one collection to another of the same name, or its name there before the address: it shows', async () => {
  // (Instagram's row kept as it is.)
  await openSaved(TRIPS);
  await inline(2);
  await page.evaluate((p) => {
    history.pushState({}, '', p);
    window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  }, '/me/saved/trips/172/');
  await page.waitForSelector('main #sinsta-surface .sf-tile[href="/p/Vf1/"]', { timeout: 4000 });

  await openSaved(TRIPS);
  await inline(2);
  await page.evaluate(async (p) => {
    document.querySelector('main').outerHTML = (await (await fetch(p)).text()).match(/<main>[\s\S]*<\/main>/)[0];
    setTimeout(() => {
      history.pushState({}, '', p);
      window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
    }, 100);
  }, FOOD);
  await page.waitForSelector('main #sinsta-surface .sf-tile[href="/p/Vf1/"]', { timeout: 4000 });
});

// From the collection `from` to `to` ([address, name, tiles]), Instagram's
// page coming 700 ms after: frames with one's name over the other's posts.
async function wrongNames(from, to) {
  await page.evaluate((whole) => {
    window.__bad = [];
    const look = () => {
      const main = document.querySelector('main');
      const name = document.querySelector('main .head')?.textContent.trim();
      const ours = [...document.querySelectorAll('#sinsta-surface .sf-tile')].map((a) => a.getAttribute('href')).join();
      if (main && getComputedStyle(main).visibility === 'visible' && ours && ours !== whole[name]) window.__bad.push([name, ours]);
      requestAnimationFrame(look);
    };
    look();
  }, { [from[1]]: from[2], [to[1]]: to[2] });
  await nav(to[0], 700);
  await page.waitForFunction((tiles) => [...document.querySelectorAll('main #sinsta-surface .sf-tile')].map((a) => a.getAttribute('href')).join() === tiles, to[2], { timeout: 5000 });
  return page.evaluate(() => window.__bad);
}

test('A collection whose name came in after its row, or whose address has the next one\'s name: its name isn\'t shown over the next one\'s posts', async () => {
  const trips = [TRIPS, 'trips', '/p/Vt1/,/p/Vt2/'];
  await openSaved(TRIPS);
  await inline(2);
  const name = (text) => page.evaluate((t) => { document.querySelector('main .head span').textContent = t; }, text);
  for (const first of ['', 'Loading']) {
    await name(first);
    await page.waitForTimeout(200);
    await name('trips');
    await page.waitForTimeout(1200);
  }
  assert.deepEqual(await wrongNames(trips, [FOOD, 'food', '/p/Vf1/']), []);

  const at = (id) => `/me/saved/collection/${id}/`;
  await openSaved(at(171), GRID, (a) => { a.collections = [{ id: '171', name: '旅行' }, { id: '172', name: '食べ物' }]; });
  await inline(2);
  assert.deepEqual(await wrongNames([at(171), '旅行', trips[2]], [at(172), '食べ物', '/p/Vf1/']), []);
});

test('The list coming again while a post is being taken out, or once on another view, leaves the buttons right', async () => {
  const on = () => page.evaluate(() => document.querySelector('.sf-tile[href="/p/Va3/"] [data-act="save"]').hasAttribute('data-on'));
  const gate = (name) => {
    let open;
    accounts['111'][name] = new Promise((r) => { open = r; });
    return open;
  };
  const again = async () => {
    await openSaved(ALL, GRID, (a) => { a.feeds.following = [a.saved[''][2], media('Fb', 'carol')]; });
    await inline(12);
    await press('Va2');
    await nav(FOOD);
    await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vf1/"]');
    const open = gate('savedGate');
    await nav(ALL);
    await inline(11);
    saveCalls.length = 0;
    return open;
  };
  let open = await again();
  const done = gate('saveGate');
  await press('Va3');
  open();
  await page.waitForTimeout(800);
  assert.ok(!(await hrefs()).includes('/p/Va3/'), 'the list, asked for before, doesn\'t bring it back');
  done();
  await page.waitForFunction(() => [...document.querySelectorAll('.sf-toast')].some((t) => /Removed from saved/.test(t.textContent)));
  assert.ok(!(await hrefs()).includes('/p/Va3/'));

  open = await again();
  await nav('/?variant=following');
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Va3/"]');
  open();
  await page.waitForTimeout(800);
  assert.equal(await on(), false); // (as that view's copy says)
  await press('Va3');
  assert.deepEqual([await on(), saveCalls.at(-1).kind], [true, 'save']);
});

// Instagram's own page for All posts may have no grid to take the place of:
// it gives up on the whole list over one post it can't read.
for (const [native, opened] of [['empty', false], ['empty', true], ['loading', false], ['loading', true], ['blank', false], ['blank', true], ['link', false], ['linkLoading', false]]) test(`All posts, where Instagram's page ${{ empty: 'says nothing is saved', loading: 'never stops loading', blank: 'is blank', link: 'has its link back alone', linkLoading: 'never stops loading under its link back' }[native]}${opened ? ', after a collection' : ''}: ours shows, alone`, async () => {
  await openSaved(opened ? TRIPS : ALL, GRID, (a) => { a.savedNative = native; });
  if (opened) {
    await inline(2);
    await nav(ALL);
  }
  await page.waitForFunction(() => document.querySelector('main #sinsta-surface.sf-inline .sf-tile[href="/reel/Va1/"]'), null, { timeout: 6000 });
  await page.waitForTimeout(2500); // (past when Instagram's page would be let show)
  const got = await page.evaluate(() => {
    const shown = (q) => [...document.querySelectorAll(q)].some((n) => n.getClientRects().length && getComputedStyle(n).visibility === 'visible');
    return { tiles: shown('main #sinsta-surface .sf-tile'), note: shown('main .none'), loading: shown('main svg[aria-label="Loading..."]'), name: shown('main .head') };
  });
  assert.deepEqual(got, { tiles: true, note: false, loading: false, name: native === 'empty' });
  assert.equal(await page.evaluate(async () => {
    let n = 0;
    const watch = new MutationObserver((r) => { n += r.length; });
    watch.observe(document.querySelector('main'), { childList: true });
    for (const e of document.querySelectorAll('main > *')) watch.observe(e, { childList: true });
    await new Promise((r) => setTimeout(r, 500));
    return n;
  }), 0, 'it stays put');
  // And it leaves with the page.
  await nav(FOOD);
  await page.waitForFunction(() => [...document.querySelectorAll('main #sinsta-surface .sf-tile')].map((a) => a.getAttribute('href')).join() === '/p/Vf1/');
  assert.equal(await page.evaluate(() => document.querySelector('main .head').textContent.trim()), 'food');
});

test('All posts still loading in Instagram\'s page: ours moves under the name once that is in', async () => {
  await openSaved(ALL, GRID, (a) => { a.savedNative = 'loading'; });
  await inline(12);
  accounts['111'].savedNative = null;
  await page.evaluate(async (p) => {
    const main = new DOMParser().parseFromString(await (await fetch(p)).text(), 'text/html').querySelector('main');
    document.querySelector('main > :not(#sinsta-surface)').replaceWith(...main.children); // (React keeps <main>)
  }, ALL);
  await page.waitForFunction(() => document.querySelector('.head').nextElementSibling?.matches('#sinsta-surface, .grid')
    && document.querySelector('.saved #sinsta-surface .sf-tile') && getComputedStyle(document.querySelector('main .grid')).display === 'none');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.head')).visibility + getComputedStyle(document.querySelector('.saved')).display), 'visibleblock');
});

test('Saved posts: one that can\'t be read is left out, and the rest show', async () => {
  await openSaved(ALL, GRID, (a) => {
    const odd = media('Vodd', 'ann', { slides: 2 });
    odd.carousel_media[1] = null;
    a.saved[''].splice(2, 0, odd);
  });
  await inline(11);
  const got = await hrefs(); // (column by column)
  assert.deepEqual(['/reel/Va1/', '/p/Va2/', '/p/Va3/', '/p/Vodd/'].map((h) => got.includes(h)), [true, true, true, false]);
});

// ---- Taken out: gone at once ----------------------------------------------

const has = async (...codes) => {
  const got = await hrefs();
  return codes.map((c) => got.includes(`/p/${c}/`));
};
const kinds = () => saveCalls.map((c) => c.kind);

test('A post unsaved goes from the grid at once, before Instagram answers, and comes back where it was if that fails', async () => {
  await openSaved();
  await inline(12);
  const before = await hrefs();
  let open;
  accounts['111'].saveGate = new Promise((r) => { open = r; });
  accounts['111'].saveFails = true;
  await press('Va3');
  assert.deepEqual(await has('Va2', 'Va3', 'Va4'), [true, false, true]);
  open();
  await page.waitForFunction(() => [...document.querySelectorAll('.sf-toast')].some((t) => /Couldn't remove/.test(t.textContent)));
  assert.deepEqual(await hrefs(), before);
  accounts['111'].saveFails = false;
  await press('Va3');
  assert.deepEqual(await has('Va2', 'Va3', 'Va4'), [true, false, true]);
});

test('In the list too, the rest keeping its place', async () => {
  await openSaved(ALL, { 'sinsta-surface': { layout: 'list', cols: { saved: 3 } } });
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-post').length >= 5);
  const pk = accounts['111'].saved[''][1].pk;
  await page.hover(`#sinsta-surface .sf-post[data-pk="${pk}"]`);
  await page.keyboard.press('s');
  await page.waitForFunction((k) => !document.querySelector(`#sinsta-surface .sf-post[data-pk="${k}"]`), pk, { timeout: 2000 });
  assert.deepEqual(kinds(), ['unsave']);
});

test('A double click on the bookmark, or S held down, takes out one post, not the next to move up too', async () => {
  await openSaved();
  await inline(12);
  const tile = '#sinsta-surface .sf-tile[href="/p/Va2/"]';
  await page.hover(tile);
  const at = await (await page.$(`${tile} [data-act="save"]`)).boundingBox();
  await page.mouse.dblclick(at.x + at.width / 2, at.y + at.height / 2);
  await page.waitForTimeout(700);
  assert.deepEqual(kinds(), ['unsave']);
  assert.equal(await page.$('#sinsta-reel-player'), null);
  assert.equal(await page.$('.sf-saveto'), null);
  await page.mouse.move(5, 5);
  await page.hover('#sinsta-surface .sf-tile[href="/p/Va5/"]');
  await page.keyboard.down('s');
  for (let i = 0; i < 12; i++) {
    await page.waitForTimeout(80);
    await page.keyboard.down('s'); // (again while down: a repeat)
  }
  await page.keyboard.up('s');
  assert.deepEqual(kinds(), ['unsave', 'unsave']);
});

test('Taken out of the collection on the page, a post goes at once; its collections stay open, to move it to another', async () => {
  await openSaved(TRIPS, GRID, (a) => { a.saved[171] = Array.from({ length: 12 }, (_, i) => media(`Vt${i + 1}`, `user${i}`)); });
  await inline(12);
  await page.mouse.move(640, 500);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(400);
  await page.hover('#sinsta-surface .sf-tile[href="/p/Vt8/"]');
  await page.hover('#sinsta-surface .sf-tile[href="/p/Vt8/"] [data-act="save"]');
  await page.waitForSelector('.sf-saveto-row');
  const row = (name) => page.locator('.sf-saveto-row', { hasText: name });
  await row('trips').click();
  await page.waitForFunction(() => !document.querySelector('#sinsta-surface .sf-tile[href="/p/Vt8/"]'), null, { timeout: 2000 });
  await page.waitForTimeout(600);
  await row('food').click();
  await page.waitForFunction(() => [...document.querySelectorAll('.sf-toast')].some((t) => /Saved to "food"/.test(t.textContent)));
  assert.equal(saveCalls.length, 2);
  assert.deepEqual(await has('Vt7', 'Vt8', 'Vt9'), [true, false, true]);
  // Back in, it's there again.
  await row('trips').click();
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vt8/"]');
  // Another collection changed: it stays.
  await row('food').click();
  await page.waitForFunction(() => [...document.querySelectorAll('.sf-toast')].some((t) => /Removed from "food"/.test(t.textContent)));
  assert.deepEqual(await has('Vt8'), [true]);
});

test('Unsaved in the player: gone from the grid behind, the player stays on it, goes on to the next, and can put it back', async () => {
  await openSaved();
  await inline(12);
  const before = await hrefs();
  await page.click('#sinsta-surface .sf-tile[href="/p/Va3/"]');
  await page.waitForSelector('#sinsta-reel-player');
  await page.keyboard.press('s');
  await page.waitForFunction(() => !document.querySelector('#sinsta-surface .sf-tile[href="/p/Va3/"]'));
  assert.match(page.url(), /\/p\/Va3\/$/);
  await page.waitForFunction(() => [...document.querySelectorAll('.sf-toast')].some((t) => /Removed from saved/.test(t.textContent))); // (till then S does nothing)
  await page.keyboard.press('ArrowDown');
  await page.waitForURL(/\/p\/Va4\/$/);
  await page.keyboard.press('ArrowUp');
  await page.waitForURL(/\/p\/Va3\/$/);
  await page.keyboard.press('s');
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Va3/"]', { state: 'attached' });
  assert.deepEqual(await hrefs(), before);
});

test('The last post taken out of a collection: an empty page that says so, not Instagram\'s grid', async () => {
  await openSaved(FOOD);
  await inline(1);
  await press('Vf1');
  await page.waitForTimeout(500);
  const got = await page.evaluate(() => ({
    tiles: document.querySelectorAll('#sinsta-surface .sf-tile').length,
    native: getComputedStyle(document.querySelector('main .grid')).display,
    status: document.querySelector('#sinsta-surface .sr-status').textContent,
  }));
  assert.equal(got.tiles, 0);
  assert.equal(got.native, 'none');
  assert.match(got.status, /everything saved here/);
});

test('Closing the player on a post taken out lands on the next one, as far down', async () => {
  await openSaved();
  await toTheEnd();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('#sinsta-surface .sf-tile[href="/p/Va2/"]');
  await page.waitForSelector('#sinsta-reel-player');
  for (let i = 3; i <= 16; i++) {
    await page.keyboard.press('ArrowDown');
    await page.waitForURL(new RegExp(`/p/Va${i}/$`));
  }
  await page.keyboard.press('s');
  await page.waitForFunction(() => !document.querySelector('#sinsta-surface .sf-tile[href="/p/Va16/"]'));
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  const got = await page.evaluate(() => {
    const r = document.querySelector('#sinsta-surface .sf-tile[href="/p/Va17/"]').getBoundingClientRect();
    return [r.top >= -1 && r.bottom <= innerHeight + 1, document.activeElement.getAttribute('href')];
  });
  assert.deepEqual(got, [true, '/p/Va17/']);
});

test('The collections open by a post close as the page goes to another', async () => {
  await openSaved(TRIPS);
  await inline(2);
  await page.hover('#sinsta-surface .sf-tile[href="/p/Vt1/"]');
  await page.hover('#sinsta-surface .sf-tile[href="/p/Vt1/"] [data-act="save"]');
  await page.waitForSelector('.sf-saveto-row');
  await page.locator('.sf-saveto-row').first().hover();
  await page.waitForTimeout(400);
  assert.ok(await page.$('.sf-saveto'));
  await nav(ALL);
  await inline(12);
  assert.equal(await page.$('.sf-saveto'), null);
});

test('Two collections changed at once as the list comes again: the post taken out doesn\'t come back meanwhile', async () => {
  await openSaved(TRIPS);
  await inline(2);
  await outAndIn('Vt2'); // (so it loads again; now in no collection)
  await nav(FOOD);
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vf1/"]');
  let list;
  accounts['111'].savedGate = new Promise((r) => { list = r; });
  await nav(TRIPS);
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vt1/"]');
  await page.hover('#sinsta-surface .sf-tile[href="/p/Vt1/"]');
  await page.hover('#sinsta-surface .sf-tile[href="/p/Vt1/"] [data-act="save"]');
  await page.waitForSelector('.sf-saveto-row');
  const held = [];
  await page.route('**/api/graphql*', async (route) => {
    const vars = new URLSearchParams(route.request().postData() || '').get('variables') || '';
    if (vars.includes('"collection_id"')) await new Promise((r) => held.push(r)); // (not the notifications check, which may come now)
    return route.fallback();
  });
  await page.locator('.sf-saveto-row', { hasText: 'food' }).click();
  await page.locator('.sf-saveto-row', { hasText: 'trips' }).click();
  while (held.length < 2) await page.waitForTimeout(20);
  held[0]();
  await page.waitForFunction(() => [...document.querySelectorAll('.sf-toast')].some((t) => /Saved to "food"/.test(t.textContent)));
  list();
  await page.waitForTimeout(800);
  assert.ok(!(await hrefs()).includes('/p/Vt1/'));
  held[1]();
  await page.waitForFunction(() => [...document.querySelectorAll('.sf-toast')].some((t) => /Removed from "trips"/.test(t.textContent)));
  assert.ok(!(await hrefs()).includes('/p/Vt1/'));
});

test('Saved posts, none of the first page readable, where Instagram shows none: the next page\'s show', async () => {
  await openSaved(ALL, GRID, (a) => {
    a.savedNative = 'blank';
    for (const m of a.saved[''].slice(0, 12)) m.image_versions2 = { candidates: [null, null] };
  });
  await page.waitForFunction(() => document.querySelectorAll('main #sinsta-surface .sf-tile').length === 8, null, { timeout: 9000 });
});

// Instagram keeps <main>, what's in it going as the next page comes in.
test('All posts once alone in its page doesn\'t go in over the page before, the next time', async () => {
  const to = (path, ms) => page.evaluate(async ([p, wait]) => {
    const next = new DOMParser().parseFromString(await (await fetch(p)).text(), 'text/html').querySelector('main');
    history.pushState({}, '', p);
    window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
    setTimeout(() => {
      const main = document.querySelector('main');
      for (const n of [...main.childNodes]) if (n.id !== 'sinsta-surface') n.remove();
      main.prepend(...next.childNodes);
    }, wait);
  }, [path, ms]);
  await openSaved(ALL, GRID, (a) => { a.savedNative = 'loading'; });
  await inline(12);
  accounts['111'].savedNative = null;
  await to(ALL, 0);
  await page.waitForSelector('main .saved #sinsta-surface .sf-tile');
  await to('/me/saved/', 0);
  await page.waitForSelector('main .collections');
  await page.waitForFunction(() => !document.querySelector('#sinsta-surface'));
  await page.evaluate(() => {
    window.__over = 0;
    const look = () => {
      if (document.querySelector('main .collections') && document.querySelector('#sinsta-surface .sf-tile')) window.__over++;
      requestAnimationFrame(look);
    };
    look();
  });
  await to(ALL, 800);
  await page.waitForSelector('main .saved #sinsta-surface .sf-tile');
  assert.equal(await page.evaluate(() => window.__over), 0);
  assert.equal(await page.evaluate(() => document.querySelectorAll('main [data-sinsta-replaced]').length), 1);
});

// ---- Undo -----------------------------------------------------------------

const note = (text) => page.waitForFunction((t) => [...document.querySelectorAll('.sf-toast > span')].some((n) => n.textContent === t), text);
const undoLabel = () => page.evaluate(() => document.querySelector('.sf-toast .sf-undo')?.textContent);
const inputs = () => saveCalls.map((c) => [c.kind, c.input.media_id, c.input.collection_id].filter(Boolean).join(' '));
const pkOf = (code, list = '') => accounts['111'].saved[list].find((m) => m.code === code).pk;

test('Undo puts an unsaved post back where it was, at once, and in the collections it was in', async () => {
  await openSaved(ALL, GRID, (a) => { a.saved[''][2].saved_collection_ids = ['171', '172']; });
  await inline(12);
  const before = await hrefs();
  await press('Va3');
  await note('Removed from saved.');
  assert.equal(await undoLabel(), 'Undo');
  let open;
  accounts['111'].saveGate = new Promise((r) => { open = r; });
  saveCalls.length = 0;
  await page.click('.sf-undo');
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Va3/"]', { state: 'attached' });
  assert.deepEqual(await hrefs(), before);
  await page.click('.sf-undo'); // (again, while it's at it)
  open();
  await note('Saved again.');
  const pk = pkOf('Va3');
  assert.deepEqual(inputs(), [`save ${pk}`, `add ${pk} 171`, `add ${pk} 172`]);
  assert.equal(await undoLabel(), undefined);
  // Its collections are ticked again.
  await page.hover('#sinsta-surface .sf-tile[href="/p/Va3/"]');
  await page.hover('#sinsta-surface .sf-tile[href="/p/Va3/"] [data-act="save"]');
  await page.waitForSelector('.sf-saveto-row');
  assert.equal(await page.locator('.sf-saveto-row[data-on]').count(), 2);
});

test('Undo puts a post back in the collection it was taken out of, and saves nothing again', async () => {
  await openSaved(TRIPS);
  await inline(2);
  const before = await hrefs();
  await page.hover('#sinsta-surface .sf-tile[href="/p/Vt1/"]');
  await page.hover('#sinsta-surface .sf-tile[href="/p/Vt1/"] [data-act="save"]');
  await page.waitForSelector('.sf-saveto-row');
  await page.locator('.sf-saveto-row', { hasText: 'trips' }).click();
  await note('Removed from "trips".');
  assert.deepEqual(await has('Vt1', 'Vt2'), [false, true]);
  assert.equal(await page.locator('.sf-toast a').textContent(), 'View collection');
  await page.click('.sf-undo');
  await note('Put back in "trips".');
  assert.deepEqual(await hrefs(), before);
  const pk = pkOf('Vt1', '171');
  assert.deepEqual(inputs(), [`remove ${pk} 171`, `add ${pk} 171`]);
});

test('Several unsaved in a row: Undo puts them back one at a time, the latest first', async () => {
  await openSaved();
  await inline(12);
  const before = await hrefs();
  for (const code of ['Va2', 'Va5', 'Va7']) await press(code);
  assert.equal(await undoLabel(), 'Undo (3)');
  await page.click('.sf-undo');
  await page.waitForFunction(() => document.querySelector('.sf-undo')?.textContent === 'Undo (2)');
  assert.deepEqual(await has('Va2', 'Va5', 'Va7'), [false, false, true]);
  await page.click('.sf-undo');
  await page.waitForFunction(() => document.querySelector('.sf-undo')?.textContent === 'Undo');
  await page.click('.sf-undo');
  await note('Saved again.');
  assert.deepEqual(await hrefs(), before);
  assert.deepEqual(kinds(), ['unsave', 'unsave', 'unsave', 'save', 'save', 'save']);
});

test('Undo that fails: the post goes again, and the note offers to try again', async () => {
  await openSaved();
  await inline(12);
  const before = await hrefs();
  await press('Va3');
  accounts['111'].saveFails = true;
  await page.click('.sf-undo');
  await note("Couldn't put the post back.");
  assert.deepEqual(await has('Va3'), [false]);
  assert.equal(await undoLabel(), 'Try again');
  accounts['111'].saveFails = false;
  await page.click('.sf-undo');
  await note('Saved again.');
  assert.deepEqual(await hrefs(), before);
});

test('Undo that fails at a collection: the post is saved, and trying again does only what is left', async () => {
  await openSaved(ALL, GRID, (a) => { a.saved[''][2].saved_collection_ids = ['171', '172']; });
  await inline(12);
  await press('Va3');
  accounts['111'].saveFails = ['add'];
  await page.click('.sf-undo');
  await note("Saved again, but couldn't put it back in all its collections.");
  assert.deepEqual(await has('Va3'), [true]);
  assert.ok(!kinds().includes('remove'));
  assert.ok(!inputs().some((c) => c.endsWith(' 172')), 'the rest is not asked for after one failed');
  accounts['111'].saveFails = false;
  saveCalls.length = 0;
  await page.click('.sf-undo');
  await note('Saved again.');
  assert.deepEqual(inputs(), [`add ${pkOf('Va3')} 171`, `add ${pkOf('Va3')} 172`]);
});

test('The note with Undo stays ten seconds, and while the pointer is on it', async () => {
  await openSaved();
  await inline(12);
  await press('Va3');
  await page.waitForTimeout(6500);
  assert.equal(await undoLabel(), 'Undo');
  await page.hover('.sf-toast');
  await page.waitForTimeout(5500);
  assert.equal(await undoLabel(), 'Undo');
  await page.mouse.move(5, 5);
  await page.waitForSelector('.sf-toast', { state: 'detached', timeout: 3000 });
  // One taken out after it went is on its own.
  await press('Va5');
  assert.equal(await undoLabel(), 'Undo');
});

test('Undo from another page: the post is in both the collection and All posts when gone to', async () => {
  await openSaved(TRIPS);
  await inline(2);
  await press('Vt2');
  await note('Removed from saved.');
  await nav(FOOD);
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vf1/"]');
  await page.click('.sf-undo');
  await note('Saved again.');
  let open;
  accounts['111'].savedGate = new Promise((r) => { open = r; });
  await nav(TRIPS);
  await inline(2); // (before it's come again)
  assert.deepEqual(await has('Vt1', 'Vt2'), [true, true]);
  open();
});

test('Undo in the player: the post it is on is saved again, there and in the grid behind', async () => {
  await openSaved();
  await inline(12);
  const before = await hrefs();
  await page.click('#sinsta-surface .sf-tile[href="/p/Va3/"]');
  await page.waitForSelector('#sinsta-reel-player');
  await page.keyboard.press('s');
  await note('Removed from saved.');
  await page.click('.sf-undo');
  await note('Saved again.');
  assert.ok(await page.$('#sinsta-reel-player .sr-act[data-on][title^="Remove from saved"]'));
  assert.deepEqual(await hrefs(), before);
  // With the keys: Enter on Undo.
  await page.keyboard.press('s');
  await note('Removed from saved.');
  await page.focus('.sf-undo');
  await page.keyboard.press('Enter');
  await note('Saved again.');
  assert.deepEqual(await hrefs(), before);
});

test('One of several saved again by hand is left out of Undo', async () => {
  await openSaved();
  await inline(12);
  await press('Va2');
  await page.click('#sinsta-surface .sf-tile[href="/p/Va5/"]');
  await page.waitForSelector('#sinsta-reel-player');
  await page.keyboard.press('s');
  await page.waitForFunction(() => document.querySelector('.sf-undo')?.textContent === 'Undo (2)');
  await page.keyboard.press('s'); // (its collections open; the note stays)
  await page.waitForSelector('.sf-saveto');
  await page.waitForFunction(() => document.querySelector('.sf-undo')?.textContent === 'Undo');
  assert.ok(await page.$('.sf-saveto'), 'its collections stay open as the grid behind makes room for it');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  assert.equal(await undoLabel(), 'Undo');
  await page.click('.sf-undo');
  await note('Saved again.');
  assert.deepEqual(await has('Va2', 'Va5'), [true, true]);
  assert.deepEqual(kinds(), ['unsave', 'unsave', 'save', 'save']);
});

const undone = async (text = 'Saved again.') => {
  await page.click('.sf-undo');
  await note(text);
};
const gate = (name) => {
  let open;
  accounts['111'][name] = new Promise((r) => { open = r; });
  return open;
};
// As Instagram has it, once unsaved.
const unsavedThere = (code) => {
  for (const [id, list] of Object.entries(accounts['111'].saved)) accounts['111'].saved[id] = list.filter((m) => m.code !== code);
};

test('Undo once the list has come again without the post: it is back where it was', async () => {
  await openSaved();
  await inline(12);
  const before = await hrefs();
  await press('Va3');
  unsavedThere('Va3');
  await nav(FOOD);
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vf1/"]');
  const n = asked('/feed/saved/posts/');
  await nav(ALL);
  while (asked('/feed/saved/posts/') === n) await page.waitForTimeout(20);
  await page.waitForTimeout(500);
  assert.deepEqual(await has('Va2', 'Va3', 'Va4'), [true, false, true]);
  await undone();
  assert.deepEqual((await hrefs()).filter((h) => before.includes(h)), before);
});

test('Undo as the list comes again without the post: it stays', async () => {
  await openSaved();
  await inline(12);
  await press('Va3');
  unsavedThere('Va3');
  await nav(FOOD);
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vf1/"]');
  const open = gate('savedGate');
  await nav(ALL);
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Va2/"]');
  await undone();
  assert.deepEqual(await has('Va3'), [true]);
  open();
  await page.waitForTimeout(800);
  assert.deepEqual(await has('Va2', 'Va3', 'Va4'), [true, true, true]);
});

test('Undo on a list that never had the post: it goes on top', async () => {
  await openSaved(TRIPS);
  await inline(2);
  await press('Vt2');
  unsavedThere('Vt2');
  await nav(ALL);
  await inline(12);
  assert.deepEqual(await has('Vt2'), [false]);
  await undone();
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vt2/"]', { state: 'attached' });
  assert.equal((await hrefs())[0], '/p/Vt2/');
});

test('A collection unticked while Undo is at work stays out', async () => {
  await openSaved(ALL, GRID, (a) => { a.saved[''][2].saved_collection_ids = ['171', '172']; });
  await inline(12);
  await press('Va3');
  const open = gate('saveGate');
  saveCalls.length = 0;
  await page.click('.sf-undo');
  await page.hover('#sinsta-surface .sf-tile[href="/p/Va3/"]');
  await page.hover('#sinsta-surface .sf-tile[href="/p/Va3/"] [data-act="save"]');
  await page.waitForSelector('.sf-saveto-row');
  const row = page.locator('.sf-saveto-row', { hasText: 'food' });
  await row.click();
  assert.equal(await row.getAttribute('data-on'), null);
  await page.waitForTimeout(200);
  open();
  await note('Removed from "food".');
  const pk = pkOf('Va3');
  assert.deepEqual(inputs(), [`save ${pk}`, `add ${pk} 171`, `add ${pk} 172`, `remove ${pk} 172`]);
  assert.equal(await row.getAttribute('data-on'), null);
});

test('Undo of the first post, at the top of the list or a single column: it shows', async () => {
  for (const [layout, cls] of [['list', '.sf-post'], ['grid', '.sf-tile']]) {
    await openSaved(ALL, { 'sinsta-surface': { layout, cols: { following: 3, saved: 1 } } });
    await page.waitForFunction((c) => document.querySelectorAll(`#sinsta-surface.sf-inline ${c}`).length > 8, cls);
    // What the stand-in has above is taller than Instagram's.
    await page.evaluate(() => {
      for (let n = document.querySelector('#sinsta-surface'); n && n !== document.body; n = n.parentElement) {
        for (let p = n.previousElementSibling; p; p = p.previousElementSibling) if (p.offsetHeight > 300) p.style.setProperty('display', 'none', 'important');
      }
    });
    await page.waitForTimeout(400);
    const first = () => page.evaluate((c) => {
      const n = document.querySelector(`#sinsta-surface ${c}`);
      return [n.dataset.pk, Math.round(n.getBoundingClientRect().top)];
    }, cls);
    const before = await first();
    const n = saveCalls.length;
    await page.evaluate((c) => document.querySelector(`#sinsta-surface ${c} [data-act="save"]`).click(), cls);
    while (saveCalls.length === n) await page.waitForTimeout(20);
    await note('Removed from saved.');
    assert.notEqual((await first())[0], before[0]);
    await undone();
    await page.waitForTimeout(400);
    assert.deepEqual(await first(), before, layout);
  }
});

test('Another note goes above the one with Undo, which stays', async () => {
  await openSaved();
  await inline(12);
  await press('Va3');
  accounts['111'].saveFails = true;
  await press('Va5');
  await note("Couldn't remove the post from saved.");
  const [undo, other] = await page.evaluate(() => [...document.querySelectorAll('.sf-toast')].map((t) => t.getBoundingClientRect()).map((r) => [r.top, r.bottom]));
  assert.ok(other[1] <= undo[0], 'they don\'t overlap');
  assert.equal(await undoLabel(), 'Undo');
  accounts['111'].saveFails = false;
  await undone();
  assert.deepEqual(await has('Va3', 'Va5'), [true, true]);
  assert.equal(await page.locator('.sf-toast').count(), 1);
});

test('A post whose saving again by hand fails can still be put back with Undo', async () => {
  await openSaved();
  await inline(12);
  await page.click('#sinsta-surface .sf-tile[href="/p/Va3/"]');
  await page.waitForSelector('#sinsta-reel-player');
  await page.keyboard.press('s');
  await note('Removed from saved.');
  accounts['111'].saveFails = true;
  await page.keyboard.press('s');
  await note("Couldn't save the post.");
  accounts['111'].saveFails = false;
  assert.equal(await undoLabel(), 'Undo');
  // Space presses it too, rather than pausing.
  await page.focus('.sf-undo');
  await page.keyboard.press('Space');
  await note('Saved again.');
  assert.deepEqual(await has('Va3'), [true]);
});

test('Undo of one while another is still at it waits for that, and nothing is left running', async () => {
  await openSaved();
  await inline(12);
  await press('Va3');
  const open = gate('saveGate');
  saveCalls.length = 0;
  await page.click('.sf-undo');
  while (!saveCalls.length) await page.waitForTimeout(20);
  accounts['111'].saveGate = null; // (held: Va3's alone)
  await press('Va5');
  await page.click('.sf-undo');
  await page.waitForTimeout(400);
  assert.deepEqual(kinds(), ['save', 'unsave']);
  assert.deepEqual(await has('Va3', 'Va5'), [true, true]);
  open();
  while (saveCalls.length < 3) await page.waitForTimeout(20);
  await note('Saved again.');
  assert.deepEqual(inputs(), [`save ${pkOf('Va3')}`, `unsave ${pkOf('Va5')}`, `save ${pkOf('Va5')}`]);
  await page.waitForSelector('.sf-toast', { state: 'detached', timeout: 8000 });
});

test('A collection emptied, then gone to again: Instagram\'s own empty page, and Undo still brings the post back', async () => {
  await openSaved(FOOD);
  await inline(1);
  await press('Vf1');
  unsavedThere('Vf1');
  await nav(TRIPS);
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Vt1/"]');
  await nav(FOOD);
  await page.waitForFunction(() => {
    const n = document.querySelector('main .none');
    return n && n.offsetParent && getComputedStyle(n).visibility === 'visible' && !document.querySelector('#sinsta-surface')?.offsetParent;
  }, null, { timeout: 4000 });
  await page.waitForTimeout(500);
  assert.ok(await page.evaluate(() => !!document.querySelector('main .none').offsetParent), 'it stays');
  await undone();
  await page.waitForFunction(() => document.querySelector('#sinsta-surface .sf-tile[href="/p/Vf1/"]')?.offsetParent, null, { timeout: 4000 });
});

test('A post put in a long collection that lists it further down: what was loaded stays, with it', async () => {
  await openSaved(TRIPS, GRID, (a) => {
    a.saved[171] = Array.from({ length: 20 }, (_, i) => media(`Vt${i + 1}`, `user${i}`));
    a.saved[''][1].saved_collection_ids = [];
  });
  await toTheEnd();
  await nav(ALL);
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Va2/"]');
  await page.hover('#sinsta-surface .sf-tile[href="/p/Va2/"]');
  await page.hover('#sinsta-surface .sf-tile[href="/p/Va2/"] [data-act="save"]');
  await page.waitForSelector('.sf-saveto-row');
  await page.locator('.sf-saveto-row', { hasText: 'trips' }).click();
  await note('Saved to "trips".');
  accounts['111'].saved[171].splice(15, 0, accounts['111'].saved[''][1]);
  await page.mouse.move(5, 5);
  const n = asked('/feed/collection/171/');
  await nav(TRIPS);
  while (asked('/feed/collection/171/') === n) await page.waitForTimeout(20);
  await page.waitForTimeout(800);
  const got = await hrefs();
  assert.equal(got.length, 21);
  assert.equal(new Set(got).size, 21);
  assert.ok(got.includes('/p/Va2/'));
});

test('A collection picked while an Undo that fails is at work: nothing more is sent', async () => {
  await openSaved();
  await inline(12);
  await press('Va3');
  const open = gate('saveGate');
  saveCalls.length = 0;
  accounts['111'].saveFails = true;
  await page.click('.sf-undo');
  await page.hover('#sinsta-surface .sf-tile[href="/p/Va3/"]');
  await page.hover('#sinsta-surface .sf-tile[href="/p/Va3/"] [data-act="save"]');
  await page.waitForSelector('.sf-saveto-row');
  await page.locator('.sf-saveto-row', { hasText: 'food' }).click();
  open();
  await note("Couldn't put the post back.");
  await page.waitForTimeout(800);
  assert.deepEqual(kinds(), ['save', 'save']); // (tried twice, as any save)
  assert.equal(await page.locator('.sf-toast').count(), 1);
});

// ---- The list of collections ------------------------------------------------

const listOn = async (code) => {
  await page.mouse.move(5, 5);
  await page.waitForSelector('.sf-saveto', { state: 'detached' });
  await page.hover(`#sinsta-surface .sf-tile[href="/p/${code}/"]`);
  await page.hover(`#sinsta-surface .sf-tile[href="/p/${code}/"] [data-act="save"]`);
  await page.waitForSelector('.sf-saveto-row');
};
const rows = () => page.evaluate(() => [...document.querySelectorAll('.sf-saveto-row')].map((r) => (r.hasAttribute('data-on') ? '+' : '') + r.querySelector('.sf-saveto-name').textContent));
const many = (n) => Array.from({ length: n }, (_, i) => ({ id: `${i + 1}`, name: `c${i + 1}` }));

test('Hovering Save in the player focuses collection search, including collections on later pages', async () => {
  await openSaved(ALL, GRID, (a) => {
    a.collections = many(45);
    a.collections[42].name = 'Night trips';
    a.collections[43].name = 'Day trips';
  });
  await inline(12);
  await page.click('.sf-tile[href="/p/Va3/"]');
  await page.waitForURL(/\/p\/Va3\/$/);
  await page.locator('#sinsta-reel-player .sr-actions').getByTitle('Remove from saved (S)').hover();
  const search = page.getByRole('searchbox', { name: 'Search collections' });
  await search.waitFor();
  assert.equal(await search.evaluate((input) => document.activeElement === input), true);

  await page.keyboard.type('  TRIPS  ');
  const result = page.getByRole('button', { name: 'Night trips' });
  const next = page.getByRole('button', { name: 'Day trips' });
  await next.waitFor();
  assert.equal(await page.locator('.sf-saveto-row:visible').count(), 2);
  assert.deepEqual(accounts['111'].collectionCalls, [0, 20, 40]);
  assert.ok(page.url().endsWith('/p/Va3/'));

  await search.clear();
  await search.hover();
  const before = await search.boundingBox();
  await search.fill('no match');
  await page.getByText('No matching collections.').waitFor();
  assert.equal(await search.getAttribute('aria-activedescendant'), null);
  await page.keyboard.press('Enter');
  assert.deepEqual(saveCalls, []);
  assert.deepEqual(await search.boundingBox(), before, 'the field stays under the pointer when the list shrinks');
  await search.clear();
  assert.equal(await page.locator('.sf-saveto-row:visible').count(), 45);
  await search.fill('trips');
  assert.equal(await search.getAttribute('aria-activedescendant'), await result.getAttribute('id'));
  await page.keyboard.press('ArrowDown');
  assert.equal(await search.getAttribute('aria-activedescendant'), await next.getAttribute('id'));
  assert.ok(page.url().endsWith('/p/Va3/'));
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await note('Saved to "Night trips".');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.sf-saveto', { state: 'detached' });
  assert.ok(await page.locator('#sinsta-reel-player').isVisible());
});

test('Collection search starts on the first row and scrolls with the arrow keys', async () => {
  await openSaved(ALL, GRID, (a) => {
    a.collections = many(9);
    a.saved[''][2].saved_collection_ids = ['1'];
  });
  await inline(12);
  await listOn('Va3');
  const search = page.getByRole('searchbox', { name: 'Search collections' });
  const active = () => search.evaluate((input) => document.getElementById(input.getAttribute('aria-activedescendant'))?.textContent);
  assert.equal(await active(), 'c1');
  await page.keyboard.press('ArrowUp');
  assert.equal(await active(), 'c1');
  await page.keyboard.press('Enter');
  const first = page.getByRole('button', { name: 'c1', exact: true });
  assert.equal(await first.getAttribute('aria-pressed'), 'true');

  // Scrolling rows under the stationary pointer should leave the arrows in charge.
  await first.hover();
  for (let i = 0; i < 7; i++) await page.keyboard.press('ArrowDown');
  assert.equal(await active(), 'c8');
  assert.ok(await page.locator('.sf-saveto-list').evaluate((list) => list.scrollTop > 0));
  await page.keyboard.press('ArrowUp');
  assert.equal(await active(), 'c7');
  assert.equal(await search.evaluate((input) => document.activeElement === input), true);
  await page.keyboard.press('Enter');
  await note('Saved to "c7".');
  assert.deepEqual(kinds(), ['add']);
});

test('The collection highlight follows the last mouse movement or arrow key', async () => {
  await openSaved();
  await inline(12);
  await listOn('Va3');
  const search = page.getByRole('searchbox', { name: 'Search collections' });
  const trips = page.getByRole('button', { name: 'trips', exact: true });
  const food = page.getByRole('button', { name: 'food', exact: true });
  const active = () => search.evaluate((input) => document.getElementById(input.getAttribute('aria-activedescendant'))?.textContent);
  const shade = (row) => row.evaluate((button) => getComputedStyle(button).backgroundColor);
  const grey = await shade(trips);
  const plain = await shade(food);
  assert.notEqual(grey, plain);
  assert.equal(await active(), 'trips');
  assert.equal(await trips.evaluate((button) => getComputedStyle(button).outlineStyle), 'none');
  assert.equal(await search.evaluate((input) => getComputedStyle(input).outlineWidth), '1px');

  await food.hover({ position: { x: 16, y: 16 } });
  assert.equal(await active(), 'food');
  assert.deepEqual([await shade(trips), await shade(food)], [plain, grey]);

  await page.keyboard.press('ArrowUp');
  assert.equal(await active(), 'trips');
  assert.equal(await food.evaluate((button) => button.matches(':hover')), true);
  assert.deepEqual([await shade(trips), await shade(food)], [grey, plain]);

  await food.hover({ position: { x: 24, y: 16 } });
  assert.equal(await active(), 'food');
  await page.keyboard.press('Enter');
  await note('Saved to "food".');

  const focused = () => page.evaluate(() => document.activeElement.textContent);
  await page.keyboard.press('Tab');
  assert.equal(await focused(), 'trips');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(), 'food');
  await trips.hover();
  assert.equal(await active(), 'trips');
  assert.equal(await focused(), 'trips');
  await page.keyboard.press('Enter');
  await note('Saved to "trips".');
});

test('The collections a post is in come first in the list, which keeps its order while open', async () => {
  await openSaved(ALL, GRID, (a) => {
    a.collections = many(6);
    a.saved[''][2].saved_collection_ids = ['5', '3'];
  });
  await inline(12);
  await listOn('Va3');
  assert.deepEqual(await rows(), ['+c3', '+c5', 'c1', 'c2', 'c4', 'c6']);
  await page.locator('.sf-saveto-row').nth(4).click();
  await note('Saved to "c4".');
  await page.locator('.sf-saveto-row').nth(0).click();
  await note('Removed from "c3".');
  assert.deepEqual(await rows(), ['c3', '+c5', 'c1', 'c2', '+c4', 'c6']);
  // The next time it opens, sorted again; another post by its own.
  await listOn('Va3');
  assert.deepEqual(await rows(), ['+c4', '+c5', 'c1', 'c2', 'c3', 'c6']);
  await listOn('Va5');
  assert.deepEqual(await rows(), ['c4', 'c1', 'c2', 'c3', 'c5', 'c6']);
  assert.deepEqual(accounts['111'].collectionCalls, [0]);
});

test('Recent collections keep selection order through overlapping saves and pagination', async () => {
  await openSaved(ALL, GRID, (a) => { a.collections = many(25); });
  await inline(12);
  await listOn('Va3');
  const finish = gate('collectionsGate');
  const account = accounts['111'];
  const row = (name) => page.getByRole('button', { name, exact: true });
  try {
    await page.locator('.sf-saveto-list').evaluate((list) => { list.scrollTop = list.scrollHeight; });
    for (let i = 0; account.collectionCalls.length < 2 && i < 100; i++) await page.waitForTimeout(20);
    assert.deepEqual(account.collectionCalls, [0, 20]);
    const finishFirstSave = gate('saveGate');
    try {
      await row('c16').click();
      for (let i = 0; !saveCalls.length && i < 100; i++) await page.waitForTimeout(20);
      assert.deepEqual(kinds(), ['add']);
      account.saveGate = null;
      await row('c18').click();
      await note('Saved to "c18".');
    } finally {
      finishFirstSave();
    }
    await note('Saved to "c16".');
    account.saveFails = ['add'];
    await row('c20').click();
    await note("Couldn't save to \"c20\".");
    // A later page can include a collection the first page already had.
    account.collections.splice(20, 0, account.collections[17]);
  } finally {
    finish();
  }
  await row('c25').waitFor();
  assert.deepEqual((await rows()).slice(14, 21), ['c15', '+c16', 'c17', '+c18', 'c19', 'c20', 'c21']);
  await listOn('Va5');
  assert.deepEqual(await rows(), ['c18', 'c16', ...many(25).map((c) => c.name).filter((name) => name !== 'c18' && name !== 'c16')]);
  assert.deepEqual(account.collectionCalls, [0, 20], 'reopening uses the cached order');
});

test('A collection past the first 20 comes first too, if the post is in it; the rest load on scrolling, after', async () => {
  await openSaved(ALL, GRID, (a) => {
    a.collections = many(70);
    a.saved[''][2].saved_collection_ids = ['2', '33'];
  });
  await inline(12);
  await listOn('Va5');
  assert.equal((await rows()).length, 20);
  assert.deepEqual(accounts['111'].collectionCalls, [0], 'no more than needed');
  await listOn('Va3');
  let got = await rows();
  assert.deepEqual(got.slice(0, 4), ['+c2', '+c33', 'c1', 'c3']);
  assert.equal(got.length, 40);
  assert.deepEqual(accounts['111'].collectionCalls, [0, 20]);
  const at = await page.evaluate(() => {
    const l = document.querySelector('.sf-saveto-list');
    l.scrollTop = l.scrollHeight;
    return l.scrollTop;
  });
  await page.waitForFunction(() => document.querySelectorAll('.sf-saveto-row').length === 60);
  assert.deepEqual((await rows()).slice(0, 40), got);
  assert.equal(await page.evaluate(() => document.querySelector('.sf-saveto-list').scrollTop), at, 'the list stays where it was');
  got = await rows();
  assert.equal(new Set(got).size, 60);
});

test('Looking for a collection that isn\'t listed stops after a few pages, or one that fails, for good', async () => {
  await openSaved(ALL, GRID, (a) => {
    a.collections = many(200);
    for (const i of [2, 4]) a.saved[''][i].saved_collection_ids = ['gone'];
  });
  await inline(12);
  for (const code of ['Va3', 'Va5', 'Va3']) await listOn(code);
  assert.deepEqual(accounts['111'].collectionCalls, [0, 20, 40, 60, 80]);
  await openSaved(ALL, GRID, (a) => {
    a.collections = many(200);
    a.collectionsFail = true;
    for (const i of [2, 4]) a.saved[''][i].saved_collection_ids = ['50'];
  });
  accounts['111'].collectionCalls = [];
  await inline(12);
  for (const code of ['Va3', 'Va5', 'Va3']) await listOn(code);
  assert.equal((await rows()).length, 20);
  assert.deepEqual(accounts['111'].collectionCalls, [0, 20]);
  // Scrolling to the end still asks.
  accounts['111'].collectionsFail = false;
  await page.evaluate(() => {
    const l = document.querySelector('.sf-saveto-list');
    l.scrollTop = l.scrollHeight;
  });
  await page.waitForFunction(() => document.querySelectorAll('.sf-saveto-row').length === 40);
});
