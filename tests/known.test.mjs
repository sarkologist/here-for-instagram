// What a view already knows draws at once, without waiting on the network:
// a profile's or search's posts known from earlier go in under Instagram's
// header as soon as that is in, not once Instagram's own grid has loaded.
// Each test holds Instagram (or the stand-in's answer) back and checks the
// known parts show.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, accounts, media, page, freshContext, logIn, settled, queryLog } from './stand-in.mjs';

const GRID = { 'sinsta-surface': { layout: 'grid', cols: { following: 3, profile: 3 } } };
const LIST = { 'sinsta-surface': { layout: 'list' } };
const GRID_DOC = '39818828461098125'; // a profile's posts

function feeds() {
  accounts['111'].feeds.following = [media('Calice1', 'alice', { ago: 100 }), media('Ccarol1', 'carol', { ago: 200 }), media('Calice2', 'alice', { ago: 300 })];
  accounts['111'].posts = {
    alice: Array.from({ length: 12 }, (_, i) => media(`Pa${i + 1}`, 'alice', { ago: 1000 + i })),
    carol: Array.from({ length: 3 }, (_, i) => media(`Pc${i + 1}`, 'carol', { ago: 1000 + i })),
  };
}

// Instagram's page for `path`, as its router puts it in: its main, with
// (`grid` false) its grid not loaded yet.
const mainOf = (path, { grid = true } = {}) => page.evaluate(async ([p, g]) => {
  let main = (await (await fetch(p)).text()).match(/<main>[\s\S]*<\/main>/)[0];
  if (!g) main = main.replace(/<div class="grid">[\s\S]*?<\/div><\/div>(?=<\/div><\/main>)/, '').replace(/(<div class="grid">)[\s\S]*?(<\/div><div class="loader">)/, '$1$2');
  return main;
}, [path, grid]);
// As Instagram's router: a new address, a new page in main.
const nav = (path, html) => page.evaluate(([p, h]) => {
  window.__navAt = Date.now();
  history.pushState({}, '', p);
  document.querySelector('main').outerHTML = h;
}, [path, html]);
// Our tiles that show in Instagram's page (not held back with it).
const ours = () => page.evaluate(() => [...document.querySelectorAll('main #sinsta-surface.sf-inline .sf-tile')]
  .filter((t) => t.offsetParent && getComputedStyle(t).visibility === 'visible').map((t) => t.getAttribute('href')));
const shows = (n) => page.waitForFunction((k) => [...document.querySelectorAll('main #sinsta-surface.sf-inline .sf-tile')]
  .filter((t) => t.offsetParent && getComputedStyle(t).visibility === 'visible').length >= k, n, { timeout: 1000 });

// Pictures that load (16px).
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGNoIBEwjGoY1TB8NQAAJYSAEGy7FvQAAAAASUVORK5CYII=', 'base64');
async function start(storage) {
  await freshContext(storage);
  await logIn('111');
  feeds();
  await page.route('**/test/pic/**', (route) => route.fulfill({ contentType: 'image/png', body: PNG }));
}

async function openFollowing(storage = GRID) {
  await start(storage);
  await page.goto(`${ORIGIN}/?variant=following`);
  await settled(() => page.evaluate(() => document.querySelectorAll('#sinsta-surface .sf-tile, #sinsta-surface .sf-post').length));
}

test('Profile: back to one whose posts are known, they show under its header while Instagram\'s grid loads, and stay as it comes', async () => {
  await openFollowing();
  const home = await page.evaluate(() => document.querySelector('main').outerHTML);
  await nav('/alice/', await mainOf('/alice/'));
  await shows(12);
  await nav('/?variant=following', home);
  await page.waitForFunction(() => !document.querySelector('main #sinsta-surface'));
  // Instagram's header and tabs are in; its grid isn't.
  await nav('/alice/', await mainOf('/alice/', { grid: false }));
  await shows(12);
  await page.waitForFunction(() => [...document.querySelectorAll('#sinsta-surface .sf-tile img')].some((i) => i.complete && i.naturalWidth));
  const before = await page.evaluate(() => {
    const s = document.querySelector('#sinsta-surface');
    window.__imgs = [...s.querySelectorAll('.sf-tile img')].filter((i) => i.complete && i.naturalWidth);
    return {
      afterTabs: document.querySelector('.tabs').getBoundingClientRect().bottom <= s.getBoundingClientRect().top + 1,
      header: getComputedStyle(document.querySelector('main header')).visibility,
      pictures: window.__imgs.length > 0,
    };
  });
  assert.deepEqual(before, { afterTabs: true, header: 'visible', pictures: true });
  // Instagram's grid comes: it hides, ours stays where it is, its
  // pictures as they were.
  await page.evaluate(() => document.querySelector('main .profile').insertAdjacentHTML('beforeend', '<div class="grid"><div><a href="/p/Pnative/"><img alt=""></a></div></div>'));
  await page.waitForTimeout(100);
  assert.deepEqual(await page.evaluate(() => ({
    native: getComputedStyle(document.querySelector('main .grid')).display,
    after: document.querySelector('main .grid').nextElementSibling === document.querySelector('#sinsta-surface'),
    kept: window.__imgs.every((i) => i.isConnected && i.complete && i.naturalWidth && getComputedStyle(i).visibility === 'visible'),
  })), { native: 'none', after: true, kept: true });
  assert.equal((await ours()).length, 12);
});

test('Profile: opened from a name whose card loaded its grid, it shows without asking again or waiting on Instagram\'s grid', async () => {
  await openFollowing(LIST);
  const home = await page.evaluate(() => document.querySelector('main').outerHTML);
  // Another profile first, where the grid's place in Instagram's page is learned.
  await nav('/carol/', await mainOf('/carol/'));
  await page.waitForFunction(() => document.querySelectorAll('main #sinsta-surface .sf-post').length === 3);
  await nav('/?variant=following', home);
  await page.waitForSelector('#sinsta-surface:not(.sf-inline) .sf-post');
  await page.hover('#sinsta-surface .sf-post');
  await page.hover('#sinsta-surface .sf-post .sf-user');
  await page.waitForFunction(() => document.querySelectorAll('.sinsta-card-posts a').length === 9);
  const asked = queryLog.filter((q) => q.doc === GRID_DOC && q.vars.username === 'alice').length;
  assert.equal(asked, 1);
  await page.mouse.move(5, 890);
  await nav('/alice/', await mainOf('/alice/', { grid: false }));
  await page.waitForFunction(() => document.querySelectorAll('main #sinsta-surface.sf-inline .sf-post').length === 12, null, { timeout: 1000 });
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('main')).visibility), 'visible');
  await page.waitForTimeout(300);
  assert.equal(queryLog.filter((q) => q.doc === GRID_DOC && q.vars.username === 'alice').length, asked);
});

test('Profile: its posts are asked for as it opens, not once Instagram\'s grid is in', async () => {
  await openFollowing();
  // An account whose posts show here: asked for on arrival, before
  // Instagram's page has said it's a profile.
  await nav('/alice/', '<main><div></div></main>');
  await page.waitForTimeout(300);
  const q = queryLog.find((x) => x.doc === GRID_DOC && x.vars.username === 'alice');
  assert.ok(q, 'asked for on arrival');
  // Instagram's grid then comes in long after: ours goes in with it.
  await page.evaluate(async () => {
    const main = (await (await fetch('/alice/')).text()).match(/<main>[\s\S]*<\/main>/)[0];
    document.querySelector('main').outerHTML = main;
  });
  await shows(12);
});

test('Search results: back to a search, its results show under the query while Instagram\'s load', async () => {
  await start(GRID);
  accounts['111'].search = { '#sunset': Array.from({ length: 12 }, (_, i) => media(`Ps${i + 1}`, `user${i % 4}`, { following: null })) };
  await page.goto(`${ORIGIN}/explore/search/keyword/?q=%23sunset`);
  await shows(6);
  const search = await mainOf('/explore/search/keyword/?q=%23sunset');
  const held = search.replace(/(<div class="grid">)[\s\S]*?(<\/div><div class="loader">)/, '$1$2');
  assert.notEqual(held, search);
  await nav('/alice/', await mainOf('/alice/'));
  await shows(12);
  await nav('/explore/search/keyword/?q=%23sunset', held);
  await shows(6);
  assert.deepEqual(await page.evaluate(() => {
    const s = document.querySelector('#sinsta-surface');
    return {
      heading: getComputedStyle(document.querySelector('main .head span')).visibility,
      under: document.querySelector('main .head').getBoundingClientRect().bottom <= s.getBoundingClientRect().top + 1,
      first: !!s.querySelector('.sf-tile[href="/p/Ps1/"]'),
    };
  }), { heading: 'visible', under: true, first: true });
});

// ---- Stored pages: reopening the tab ------------------------------------

const ONE = { 'sinsta-surface': { layout: 'grid', cols: { following: 1, favorites: 1, algo: 1 } } };
// Cache tests compare the same posts across visits, even when the first
// visit lasted long enough to mark them seen.
const showAll = (storage) => ({ ...storage, 'sinsta-prefs': { hideSeen: false } });
// The feed queries wait until let go (`gate.open()`).
async function holdFeeds() {
  let open;
  const held = new Promise((r) => { open = r; });
  await page.route('**/graphql/query', async (route) => {
    if (/variant/.test(route.request().postData() || '')) await held;
    route.fallback().catch(() => {}); // (the page may have gone)
  });
  return { open };
}
const codes = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sf-tile')].map((t) => t.getAttribute('href').split('/')[2]));
const codesSoon = (want) => page.waitForFunction((w) => [...document.querySelectorAll('#sinsta-surface .sf-tile')]
  .map((t) => t.getAttribute('href').split('/')[2]).join() === w.join(), want, { timeout: 1000 }).catch(async () => assert.deepEqual(await codes(), want));
const stored = () => page.waitForTimeout(1300); // stored pages are written a moment after they come
const newOnes = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sf-tile:has(> .sf-new)')].map((t) => t.getAttribute('href').split('/')[2]));

test('Reopening the tab with Hide seen skips the hovered tile even before the feed answers', async () => {
  await openFollowing(ONE);
  await page.hover('.sf-tile[href="/p/Calice1/"]');
  await page.waitForSelector('.sf-tile[href="/p/Calice1/"] .sf-mark[data-on]', { state: 'attached', timeout: 4000 });
  await stored(); // also past the whole second of the mark
  const gate = await holdFeeds();
  try {
    await page.reload();
    await codesSoon(['Ccarol1', 'Calice2']);
  } finally {
    gate.open();
  }
});

test('Reopening the tab: Following\'s last posts show before its feed answers; a newer post then goes on top, the pictures kept', async () => {
  await openFollowing(showAll(ONE));
  await stored();
  accounts['111'].feeds.following.unshift(media('Cnew', 'carol', { ago: 10 }));
  const gate = await holdFeeds();
  // The newer post's picture is held back too.
  let letGo;
  const pic = new Promise((r) => { letGo = r; });
  await page.route('**/test/pic/Cnew-0.jpg', async (route) => {
    await pic;
    route.fulfill({ contentType: 'image/png', body: PNG }).catch(() => {});
  });
  await page.reload();
  await codesSoon(['Calice1', 'Ccarol1', 'Calice2']);
  await page.waitForFunction(() => [...document.querySelectorAll('#sinsta-surface .sf-tile img')].some((i) => i.complete && i.naturalWidth));
  await page.evaluate(() => { window.__imgs = [...document.querySelectorAll('#sinsta-surface .sf-tile .sf-cell > img')].filter((i) => i.complete && i.naturalWidth); });
  gate.open();
  // Until it's in, the stored posts stay as they are: no empty tile on top.
  await page.waitForTimeout(500);
  assert.deepEqual(await codes(), ['Calice1', 'Ccarol1', 'Calice2']);
  letGo();
  await codesSoon(['Cnew', 'Calice1', 'Ccarol1', 'Calice2']);
  assert.equal(await page.evaluate(() => document.querySelector('#sinsta-surface .sf-tile[href="/p/Cnew/"] .sf-cell > img').complete), true);
  assert.equal(await page.evaluate(() => window.__imgs.every((i) => i.isConnected && i.complete && i.naturalWidth)), true);
  assert.equal(await page.$('.sf-newer'), null);
  assert.equal(await page.evaluate(() => document.querySelector('#sinsta-surface').scrollTop), 0);
  // The newer post is marked new; the stored ones aren't.
  assert.deepEqual(await newOnes(), ['Cnew']);
});

// The tab reopened on a stored page that starts with `names`' videos, whose
// stored addresses no longer work; the feed, held until gate.open(), sends
// them with new ones. `asked`: the videos asked for since.
async function reopenedClips(storage, names) {
  await start(showAll(storage));
  const clips = names.map((c, i) => media(c, 'alice', { ago: 50 + i, video: true }));
  accounts['111'].feeds.following.unshift(...clips);
  await page.route('**/test/vid/*-old.mp4', (route) => route.fulfill({ status: 403, body: '' }));
  const address = (tag) => clips.forEach((m, i) => { m.video_versions = [{ url: `${ORIGIN}/test/vid/${names[i]}-${tag}.mp4` }]; });
  address('old');
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('#sinsta-surface [data-pk]');
  await stored();
  address('new');
  const asked = [];
  page.on('request', (r) => r.url().includes('/test/vid/') && asked.push(r.url().split('/').pop()));
  const gate = await holdFeeds();
  await page.reload();
  await page.waitForSelector('#sinsta-surface [data-pk]');
  return { gate, asked, clips };
}
const until = async (ok, what) => {
  for (let i = 0; i < 60 && !ok(); i++) await page.waitForTimeout(50);
  assert.ok(ok(), what());
};

test('Reopening the tab: a stored post\'s video plays on hover from the address that just came, its picture kept', async () => {
  const { gate, asked } = await reopenedClips(ONE, ['Cclip']);
  const tile = '#sinsta-surface .sf-tile[href="/reel/Cclip/"]';
  await page.waitForFunction((s) => document.querySelector(`${s} .sf-cell > img`)?.naturalWidth, tile);
  await page.evaluate((s) => { window.__img = document.querySelector(`${s} .sf-cell > img`); }, tile);
  // (A newer post shows when the answer is in.)
  accounts['111'].feeds.following.unshift(media('Cnew', 'carol', { ago: 10 }));
  gate.open();
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Cnew/"]');
  await page.hover(tile);
  await page.waitForSelector(`${tile} .sr-preview.sr-on`, { timeout: 3000 });
  assert.ok(asked.includes('Cclip-new.mp4'), asked.join());
  assert.equal(await page.evaluate(() => window.__img.isConnected), true, 'its picture kept');
});

test('Reopening the tab on the list: a stored post\'s video that failed plays once its new address comes', async () => {
  const { gate, asked } = await reopenedClips(LIST, ['Cclip']);
  await until(() => asked.includes('Cclip-old.mp4'), () => `asked: ${asked}`);
  await page.waitForTimeout(300);
  assert.equal(await page.$('.sf-post .sr-preview.sr-on'), null);
  gate.open();
  await page.waitForSelector('.sf-post .sr-preview.sr-on', { timeout: 3000 });
  assert.ok(asked.includes('Cclip-new.mp4'), asked.join());
});

test('Reopening the tab: the player\'s next video, failed from its stored address, is asked for at its new one', async () => {
  const { gate, asked, clips } = await reopenedClips(LIST, ['Cone', 'Ctwo']);
  await page.click(`.sf-post[data-pk="${clips[0].pk}"] .sf-media`);
  await page.waitForSelector('#sinsta-reel-player .sr-video');
  await until(() => asked.includes('Ctwo-old.mp4'), () => `asked: ${asked}`);
  const came = page.waitForResponse((r) => /graphql/.test(r.url()) && /variant/.test(r.request().postData() || ''));
  gate.open();
  await came;
  await page.waitForTimeout(500);
  await page.keyboard.press('ArrowDown');
  await until(() => asked.includes('Ctwo-new.mp4'), () => `asked: ${asked}`);
});

test('Reopening the tab after scrolling: the newer post goes above, the reader\'s place kept, and a pill takes them there', async () => {
  await openFollowing(showAll(ONE));
  await stored();
  accounts['111'].feeds.following.unshift(media('Cnew', 'carol', { ago: 10 }));
  const gate = await holdFeeds();
  await page.reload();
  await codesSoon(['Calice1', 'Ccarol1', 'Calice2']);
  await page.mouse.move(640, 500);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(300);
  const top = () => page.evaluate(() => Math.round(document.querySelector('#sinsta-surface .sf-tile[href="/p/Ccarol1/"]').getBoundingClientRect().top));
  const before = await top();
  assert.equal(await page.$('.sf-newer'), null);
  gate.open();
  await codesSoon(['Cnew', 'Calice1', 'Ccarol1', 'Calice2']);
  assert.ok(Math.abs(await top() - before) <= 2, 'kept in place');
  // A pill counts the newer posts above, and takes the reader there.
  assert.equal(await page.textContent('#sinsta-surface .sf-newer button'), '1 newer ↑');
  // It is over the marks on the posts that scroll under it.
  assert.ok(await page.evaluate(() => {
    const z = (s) => Number(getComputedStyle(document.querySelector(`#sinsta-surface ${s}`)).zIndex);
    return z('.sf-newer') > z('.sf-mark');
  }));
  assert.deepEqual(await newOnes(), ['Cnew']);
  await page.click('#sinsta-surface .sf-newer button');
  await page.waitForFunction(() => document.querySelector('#sinsta-surface').scrollTop === 0);
  assert.equal(await page.$('.sf-newer'), null);
});

test('Reopening the tab after only pointing, three columns: the newer post goes in on screen, marked new, and no pill counts it', async () => {
  await openFollowing(showAll(GRID));
  await stored();
  accounts['111'].feeds.following.unshift(media('Cnew', 'carol', { ago: 10 }));
  const gate = await holdFeeds();
  await page.reload();
  await codesSoon(['Calice1', 'Ccarol1', 'Calice2']);
  await page.mouse.move(640, 500);
  await page.mouse.move(650, 510);
  gate.open();
  await page.waitForSelector('#sinsta-surface .sf-tile[href="/p/Cnew/"]');
  await page.waitForTimeout(300);
  const box = await page.evaluate(() => {
    const r = document.querySelector('#sinsta-surface .sf-tile[href="/p/Cnew/"]').getBoundingClientRect();
    const v = document.querySelector('#sinsta-surface').getBoundingClientRect();
    return { top: r.top - v.top, bottom: v.bottom - r.bottom };
  });
  assert.ok(box.top >= -1 && box.bottom >= -1, `on screen: ${JSON.stringify(box)}`);
  assert.equal(await page.$('.sf-newer'), null);
  assert.deepEqual(await newOnes(), ['Cnew']);
});

test('Reopening the tab on Algo: its stored suggestions stay put, what comes goes after them', async () => {
  await start(showAll(ONE));
  accounts['111'].feeds.home = [{ explore_story: { media: media('Hs1', 'stranger', { following: false }) } }, { explore_story: { media: media('Hs2', 'other', { following: false }) } }];
  await page.goto(`${ORIGIN}/`);
  await codesSoon(['Hs1', 'Hs2']);
  await stored();
  accounts['111'].feeds.home = [{ explore_story: { media: media('Hs3', 'third', { following: false }) } }, accounts['111'].feeds.home[1]];
  const gate = await holdFeeds();
  await page.reload();
  await codesSoon(['Hs1', 'Hs2']);
  gate.open();
  await codesSoon(['Hs1', 'Hs2', 'Hs3']);
});

test('Reopening the tab: Favourites\' first visit shows its stored posts at once; another account\'s stay its own', async () => {
  await start(showAll(ONE));
  accounts['111'].feeds.favorites = [media('Cfav1', 'fav_of_a', { ago: 200 }), media('Cfav2', 'fav_of_a', { ago: 300 })];
  await page.goto(`${ORIGIN}/?variant=favorites`);
  await codesSoon(['Cfav1', 'Cfav2']);
  await stored();
  await page.goto(`${ORIGIN}/?variant=following`);
  await codesSoon(['Calice1', 'Ccarol1', 'Calice2']);
  const gate = await holdFeeds();
  await page.click('.sinsta-tab[data-view="favorites"]');
  await codesSoon(['Cfav1', 'Cfav2']);
  gate.open();
  // Someone else logged in on the same browser: nothing of the first account's.
  await logIn('222');
  await page.goto(`${ORIGIN}/?variant=favorites`);
  await page.waitForTimeout(500);
  assert.deepEqual((await codes()).filter((c) => ['Cfav1', 'Cfav2'].includes(c)), []);
});

test('Stored grid: the author and collaborator have cards before the feed answers', async () => {
  await freshContext(showAll(GRID), { asInstalled: true });
  await logIn('111');
  accounts['111'].feeds.following = [media('Cpair', 'alice', { coauthors: [{ username: 'carol', following: true }] })];
  await page.goto(ORIGIN + '/?variant=following');
  await page.waitForSelector('.sf-tile');
  await stored();
  const gate = await holdFeeds();
  try {
    await page.reload();
    queryLog.length = 0;
    for (const [selector, name] of [['.sf-tuser > span:first-child', 'alice'], ['.sf-co', 'carol']]) {
      await page.hover('.sf-tile');
      await page.hover('.sf-tile ' + selector);
      await page.waitForSelector('.sinsta-card-user', { timeout: 4000 });
      assert.equal(await page.textContent('.sinsta-card-user'), name);
      await page.mouse.move(2, 2);
      await page.waitForSelector('.sinsta-card', { state: 'detached' });
    }
    assert.deepEqual(queryLog.filter(q => q.vars.userID).map(q => q.vars.userID), ['1', '2']);
  } finally {
    gate.open();
  }
});

test('A profile card uses the exact pk_id even when the feed omits pk', async () => {
  await start(GRID);
  const post = media('Conly', 'alice');
  post.user.pk_id = post.user.pk;
  delete post.user.pk;
  accounts['111'].feeds.following = [post];
  // The independent card response still has the full account.
  accounts['111'].feeds.home = [media('Cfull', 'alice')];
  await page.goto(ORIGIN + '/?variant=following');
  await page.hover('.sf-tile');
  await page.hover('.sf-tile .sf-tuser');
  await page.waitForSelector('.sinsta-card-user', { timeout: 4000 });
  assert.equal(await page.textContent('.sinsta-card-user'), 'alice');
  assert.deepEqual(queryLog.filter(q => q.vars.userID).map(q => q.vars.userID), ['1']);
});

test('An older stored page resumes only the hover still under the pointer when IDs arrive', async () => {
  await openFollowing(showAll(GRID));
  await stored();
  await page.evaluate(() => {
    const key = 'sinsta-stored:111';
    const pages = JSON.parse(localStorage.getItem(key));
    delete pages.following.authors;
    localStorage.setItem(key, JSON.stringify(pages));
  });
  const gate = await holdFeeds();
  try {
    await page.reload();
    queryLog.length = 0;
    for (const code of ['Calice1', 'Ccarol1']) {
      const tile = page.locator('.sf-tile[href="/p/' + code + '/"]');
      await tile.hover();
      await tile.locator('.sf-tuser').hover();
      await page.waitForFunction(n => Sinsta.diagnosticReport().split('Skipped, no account ID').length === n,
        code === 'Calice1' ? 2 : 3, { timeout: 4000 });
    }
    assert.equal(queryLog.some(q => q.vars.userID), false);
    gate.open();
    await page.waitForSelector('.sinsta-card-user', { timeout: 4000 });
    assert.equal(await page.textContent('.sinsta-card-user'), 'carol');
    assert.deepEqual(queryLog.filter(q => q.vars.userID).map(q => q.vars.userID), ['2']);
  } finally {
    gate.open();
  }
});

test('A stale stored ID never shows another account and the same hover recovers', async () => {
  await openFollowing(showAll(GRID));
  await stored();
  await page.evaluate(() => {
    const key = 'sinsta-stored:111';
    const pages = JSON.parse(localStorage.getItem(key));
    pages.following.authors.alice = '2';
    localStorage.setItem(key, JSON.stringify(pages));
  });
  // Hold back the other source of Alice's ID too: her profile grid.
  accounts['111'].posts = {};
  const gate = await holdFeeds();
  try {
    await page.reload();
    await page.hover('.sf-tile');
    await page.hover('.sf-tile .sf-tuser');
    await page.waitForFunction(() => Sinsta.diagnosticReport().includes('stored account changed'), null, { timeout: 4000 });
    assert.equal(await page.locator('.sinsta-card').count(), 0);
    gate.open();
    await page.waitForSelector('.sinsta-card-user', { timeout: 4000 });
    assert.equal(await page.textContent('.sinsta-card-user'), 'alice');
  } finally {
    gate.open();
  }
});
