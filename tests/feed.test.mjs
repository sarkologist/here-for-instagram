// What Home's views and Reels show when the extension draws them (feed.js),
// on the stand-in for instagram.com (stand-in.mjs).
//
// Usage: cd tests && npm ci && npx playwright install firefox && npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORIGIN, NOW, accounts, media, ad, suggested, page, freshContext, logIn, settled, songLookups, saveCalls, followCalls, queryLog, requestLog, searchCalls, tabCalls, lite, sendCalls, shareUser, shareGroup, newTab, storedSeen, openFromChat } from './stand-in.mjs';

const LIST = { 'sinsta-surface': { layout: 'list' } };
const GRID = { 'sinsta-surface': { layout: 'grid', cols: { following: 3 } } };

function feeds111() {
  accounts['111'].feeds.following = [
    media('Calice1', 'alice', { ago: 100, caption: 'first line\nsecond line #space' }),
    media('Cfav1', 'fav_of_a', { ago: 200 }),
    media('Ccarol1', 'carol', { ago: 300, slides: 3 }),
    media('Calice2', 'alice', { ago: 400, video: true }),
  ];
  accounts['111'].feeds.favorites = [media('Cfav1', 'fav_of_a', { ago: 200 })];
  accounts['111'].feeds.home = [
    media('Halice', 'alice'),
    suggested(media('Hstranger', 'stranger', { following: false })),
    ad(media('Had', 'brand', { following: false })),
    suggested(media('Hother', 'other', { following: false })),
  ];
}

// The usernames of the posts on screen, in feed order.
const posts = () => settled(() => page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sf-post .sf-user')]
  .map((a) => a.textContent)));

async function open(view, storage) {
  await freshContext(storage);
  await logIn('111');
  feeds111();
  await page.goto(`${ORIGIN}/?variant=${view}`);
}

test('Following: newest first, without favourites, over a hidden Instagram page', async () => {
  await open('following', LIST);
  assert.deepEqual(await posts(), ['alice', 'carol', 'alice']);
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-sinsta-surface')), true);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('main')).visibility), 'hidden');
  // Only the surface scrolls: the page under it shows no scrollbar of its own.
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY), 'hidden');
  // The tab bar sits atop the surface, its stories row included.
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-surface #sinsta-bar .sinsta-stories')), true);
});

test('The feed loads with whichever of Instagram\'s two feed query ids the session accepts', async () => {
  for (const doc of ['40856843000596438', '29639616438977013']) {
    await freshContext(LIST);
    await logIn('111');
    feeds111();
    accounts['111'].feedDocs = [doc];
    await page.goto(`${ORIGIN}/?variant=following`);
    assert.deepEqual(await posts(), ['alice', 'carol', 'alice'], doc);
  }
});

test('The feed loads when scripts can\'t read the csrftoken cookie: the token comes from the page', async () => {
  await freshContext(LIST);
  await logIn('111');
  feeds111();
  accounts['111'].requireCsrf = true; // and the stand-in sets no csrftoken cookie
  await page.goto(`${ORIGIN}/?variant=following`);
  assert.deepEqual(await posts(), ['alice', 'carol', 'alice']);
  await page.click('#sinsta-bar .sinsta-gear');
  assert.equal(await page.evaluate(() => document.querySelector('.sf-lay[title^="Grid"]').disabled), false);
});

test('When Instagram turns the session down, Here asks once, doesn\'t retry, and Grid says why', async () => {
  await freshContext(LIST);
  await logIn('111');
  feeds111();
  accounts['111'].blocked = true;
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.click('#sinsta-bar .sinsta-gear'); // (Grid is in the settings)
  await page.waitForFunction(() => document.querySelector('.sf-lay[title*="turned down"]')?.disabled === true);
  await page.waitForTimeout(3500); // past when the retries would have come
  const FEED = ['40856843000596438', '29639616438977013'];
  assert.equal(queryLog.filter((q) => FEED.includes(q.doc)).length, 1);
  assert.equal(await page.evaluate(() => Sinsta.heldBack()), true);
});

test('Profile cards: passing over names fetches nothing; resting on one fetches its card once', async () => {
  await open('following', LIST);
  await posts();
  const CARD = ['28949219061332276', '39818828461098125']; // the card and the profile's grid
  const cardQueries = () => queryLog.filter((q) => CARD.includes(q.doc)).length;
  const count = await page.evaluate(() => document.querySelectorAll('.sf-post').length);
  for (let i = 1; i <= count; i++) {
    await page.hover(`.sf-post:nth-child(${i})`);
    await page.hover(`.sf-post:nth-child(${i}) .sf-user`);
    await page.waitForTimeout(150);
  }
  await page.mouse.move(5, 890);
  await page.waitForTimeout(800);
  assert.equal(cardQueries(), 0);
  for (let i = 0; i < 2; i++) {
    await page.hover('.sf-post');
    await page.hover('.sf-post .sf-user');
    await page.waitForSelector('.sinsta-card');
    await page.mouse.move(5, 890);
    await page.waitForSelector('.sinsta-card', { state: 'detached' });
  }
  assert.equal(cardQueries(), 2);
});

test('Favourites: only favourites', async () => {
  await open('favorites', LIST);
  assert.deepEqual(await posts(), ['fav_of_a']);
});

// What the status line under the feed says, once it settles.
const statusText = () => settled(() => page.evaluate(() => document.querySelector('#sinsta-surface .sr-status')?.textContent || ''));

test('Algo: only accounts you don\'t follow, no ads', async () => {
  await open('', LIST);
  assert.deepEqual(await posts(), ['stranger', 'other']);
  // Suggestions have no "further back", and where they stop, Explore goes on.
  assert.match(await statusText(), /^That's all Instagram suggests for now\.Explore has more from accounts you don't follow/);
  await page.click('#sinsta-surface .sr-status button:has-text("More in Explore")');
  await page.waitForFunction(() => location.pathname === '/explore/');
});

// Clicks Instagram's Home link (the stand-in's sidebar lies under the
// surface: clicked from the page).
const clickHome = () => page.evaluate(() => document.querySelector('nav a[href="/"]').click());
// What the settings hold, as the gear opens them: List / Grid and the
// column count, and Feedback.
async function inSettings() {
  await page.click('#sinsta-bar .sinsta-gear');
  const got = await page.evaluate(() => ({
    layout: !!document.querySelector('#sinsta-settings .sf-switch')?.offsetParent,
    feedback: !!document.querySelector('#sinsta-settings .sinsta-feedback')?.offsetParent,
  }));
  await page.keyboard.press('Escape');
  return got;
}

const clickLogo = () => page.locator('nav svg[aria-label="Instagram"]').dispatchEvent('click', { button: 0 });
const addLogo = () => page.evaluate(() => {
  document.querySelector('nav').insertAdjacentHTML('beforeend', '<a href="/"><svg aria-label="Instagram"></svg></a>');
});

test('Instagram logo scrolls the current feed first, then opens Following', async () => {
  await freshContext(LIST);
  await logIn('111');
  feeds111();
  accounts['111'].explore = Array.from({ length: 8 }, (_, i) => media(`Ex${i}`, `user${i}`, { following: false }));
  await page.goto(ORIGIN + '/explore/');
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-post').length >= 6);
  await addLogo();
  const surface = page.locator('#sinsta-surface');
  await surface.evaluate((n) => { n.scrollTop = n.scrollHeight; });
  assert.ok(await surface.evaluate((n) => n.scrollTop > 0));
  await clickLogo();
  assert.equal(await surface.evaluate((n) => n.scrollTop), 0);
  assert.equal(page.url(), ORIGIN + '/explore/');
  await clickLogo();
  await page.waitForURL(ORIGIN + '/?variant=following', { timeout: 3000 });
  assert.deepEqual(await posts(), ['alice', 'carol', 'alice']);
});

test('Instagram logo uses the page scroll on profiles and skips the last tab', async () => {
  await openProfile({ ...GRID, 'sinsta-prefs': { lastTab: 'favorites' } });
  await page.waitForSelector('#sinsta-surface .sf-tile', { timeout: 5000 });
  await addLogo();
  await page.evaluate(() => window.scrollTo(0, 300));
  assert.ok(await page.evaluate(() => window.scrollY > 0));
  await clickLogo();
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  assert.equal(page.url(), ORIGIN + '/alice/');
  await clickLogo();
  await page.waitForURL(ORIGIN + '/?variant=following', { timeout: 3000 });
});

test('On a tab of the bar, Instagram\'s Home link scrolls it back to its top and stays', async () => {
  for (const [href, lastView] of [['/', undefined], ['/', 'algo'], ['/?variant=following', 'following'], ['/explore/', 'following']]) {
    const label = `${href} ${lastView}`;
    await freshContext({ ...LIST, ...(lastView ? { 'sinsta-prefs': { lastView } } : {}) });
    await logIn('111');
    feeds111();
    accounts['111'].feeds.home = Array.from({ length: 8 }, (_, i) => suggested(media(`Hs${i}`, `stranger${i}`, { following: false })));
    accounts['111'].feeds.following = Array.from({ length: 8 }, (_, i) => media(`Cf${i}`, 'alice', { ago: 100 * (i + 1) }));
    accounts['111'].explore = Array.from({ length: 8 }, (_, i) => media(`Ex${i}`, `user${i}`, { following: false }));
    await page.goto(ORIGIN + href);
    await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-post').length >= 6, null, { timeout: 5000 });
    await page.evaluate(() => {
      window.stillHere = true; // (gone if the click loaded the page again)
      const root = document.querySelector('#sinsta-surface');
      root.scrollTop = root.scrollHeight;
    });
    assert.ok(await page.evaluate(() => document.querySelector('#sinsta-surface').scrollTop > 100), label);
    await clickHome();
    await page.waitForFunction(() => document.querySelector('#sinsta-surface').scrollTop === 0, null, { timeout: 3000 });
    assert.equal(await page.evaluate(() => window.stillHere), true, label);
    assert.equal(await page.evaluate(() => location.pathname + location.search), href, label);
  }
});

test('Off the bar\'s tabs, Instagram\'s Home link opens the last tab, Explore as its grid', async () => {
  for (const [lastTab, to] of [['explore', '/explore/'], ['following', '/?variant=following'], [undefined, '/']]) {
    await openProfile(GRID);
    accounts['111'].explore = Array.from({ length: 8 }, (_, i) => media(`Ex${i}`, `user${i}`, { following: false }));
    feeds111();
    await page.evaluate((t) => {
      localStorage.setItem('sinsta-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('sinsta-prefs') || '{}'), lastTab: t }));
      sessionStorage.setItem('sinsta-explore-mode', 'search'); // (Search, last time)
    }, lastTab);
    await page.reload();
    await page.waitForSelector('#sinsta-surface .sf-tile[href*="/p/Pa2/"]');
    await clickHome();
    await page.waitForFunction((h) => location.pathname + location.search === h, to, { timeout: 3000 });
    if (lastTab === 'explore') await page.waitForSelector('#sinsta-surface .sf-tile[href*="/p/Ex0/"]', { timeout: 5000 });
    else if (lastTab) await page.waitForSelector('#sinsta-surface .sf-tile[href*="Calice1"]', { timeout: 5000 });
  }
  // From Search, on /explore/ already: the grid, in place.
  // The previous Home page can still save Algo as the last tab.
  await freshContext({ ...GRID, 'sinsta-prefs': { lastTab: 'explore' } });
  await logIn('111');
  accounts['111'].explore = Array.from({ length: 8 }, (_, i) => media(`Ex${i}`, `user${i}`, { following: false }));
  await page.addInitScript(() => sessionStorage.setItem('sinsta-explore-mode', 'search'));
  await page.goto(ORIGIN + '/explore/');
  await page.waitForFunction(() => { const box = document.querySelector('main input'); return box && getComputedStyle(box).visibility === 'visible'; }, null, { timeout: 5000 });
  const entries = await page.evaluate(() => history.length);
  await clickHome();
  await page.waitForSelector('#sinsta-surface .sf-tile[href*="/p/Ex0/"]', { timeout: 5000 });
  assert.equal(await page.evaluate(() => history.length), entries);
});

test('Instagram\'s Home link clicked before the last tab is read opens it once it is', async () => {
  for (const [lastTab, path, search, to] of [
    ['explore', '/alice/', false, '/explore/'],
    ['explore', '/explore/', true, '/explore/'], // (Search: the grid, in place)
    [undefined, '/alice/', false, '/'], // (Algo: left to Instagram)
  ]) {
    const label = `${lastTab} from ${path}`;
    await freshContext({ ...GRID, 'sinsta-prefs': lastTab ? { lastTab } : {} });
    await logIn('111');
    accounts['111'].posts = { alice: [media('Pa1', 'alice'), media('Pa2', 'alice')] };
    accounts['111'].explore = Array.from({ length: 8 }, (_, i) => media(`Ex${i}`, `user${i}`, { following: false }));
    feeds111();
    if (search) await page.addInitScript(() => sessionStorage.setItem('sinsta-explore-mode', 'search'));
    // The state waits on the seen marks: they're held until released.
    await page.route('**/test/ext/seen.js', async (route) => {
      await route.fulfill({ contentType: 'text/javascript', body: `${readFileSync(new URL('../seen.js', import.meta.url), 'utf8')}
;{ const load = Sinsta.seenStore.load; let release; const held = new Promise((r) => { release = r; });
  window.__release = release; Sinsta.seenStore.load = () => held.then(load); }` });
    });
    await page.goto(ORIGIN + path);
    await page.waitForFunction(() => typeof Sinsta === 'object' && Sinsta.home && Sinsta.home.ready && document.querySelector('nav a[href="/"]'));
    const entries = await page.evaluate(() => { window.stillHere = true; return history.length; });
    await clickHome();
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => location.pathname + location.search), path, label);
    await page.evaluate(() => window.__release());
    await page.waitForFunction((h) => location.pathname + location.search === h, to, { timeout: 3000 });
    if (lastTab === 'explore') await page.waitForSelector('#sinsta-surface .sf-tile[href*="/p/Ex0/"]', { timeout: 5000 });
    assert.equal(await page.evaluate(() => window.stillHere), true, label);
    if (search) assert.equal(await page.evaluate(() => history.length), entries, label);
  }
});

test('Algo: Hide seen leaves out suggestions seen before this visit', async () => {
  const seen = { 'sinsta-seen': { Hstranger: NOW - 86400 } };
  await open('', { ...LIST, ...seen });
  assert.deepEqual(await posts(), ['other']);
  assert.match(await statusText(), /You're caught up: you've seen the rest of Instagram's suggestions for now\./);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sr-status button')].map((b) => b.textContent)),
    ['More in Explore', "Show posts you've seen"]);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.sinsta-toggle')).visibility), 'visible');
  await page.waitForFunction(() => document.querySelector('.sinsta-toggle .sinsta-count').textContent === '1');
  // Off, it shows dimmed.
  await page.click('.sinsta-toggle');
  assert.deepEqual(await posts(), ['stranger', 'other']);
  assert.equal(await page.evaluate(() => document.querySelectorAll('.sf-post.sf-seen').length), 1);
});

test('Algo falls back to Instagram\'s page when the feed doesn\'t say whom you follow', async () => {
  await freshContext(LIST);
  await logIn('111');
  feeds111();
  accounts['111'].feeds.home = [media('Hx', 'x', { following: null }), media('Hy', 'y', { following: null })];
  await page.goto(ORIGIN + '/');
  const covered = await settled(() => page.evaluate(() => (document.documentElement.hasAttribute('data-sinsta-surface') ? 'surface' : 'page')
    + (document.querySelector('main #sinsta-bar') ? '+bar' : '')), 3000);
  assert.equal(covered, 'page+bar');
  // Its Home link is Instagram's again, which refreshes its feed (in the
  // stand-in, by loading the page again).
  await page.evaluate(() => { window.stillHere = true; });
  await Promise.all([page.waitForEvent('load'), clickHome()]);
  assert.equal(await page.evaluate(() => window.stillHere), undefined);
});

test('A feed that fails to load falls back to Instagram\'s page', async () => {
  await freshContext(LIST);
  await logIn('111');
  await page.goto(`${ORIGIN}/?variant=following`);
  // Three tries, a second and then two apart.
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-sinsta-surface') && document.querySelector('main #sinsta-bar'), null, { timeout: 8000 });
  await page.click('#sinsta-bar .sinsta-gear');
  assert.equal(await page.evaluate(() => document.querySelector('.sf-lay[title^="Grid"], .sf-lay[disabled]') !== null), true);
});

test('Hide seen leaves out posts seen before this visit; off, they show dimmed', async () => {
  const seen = { 'sinsta-seen': { Ccarol1: NOW - 86400 } };
  await open('following', { ...LIST, ...seen });
  assert.deepEqual(await posts(), ['alice', 'alice']);
  await open('following', { ...LIST, ...seen, 'sinsta-prefs': { hideSeen: false } });
  assert.deepEqual(await posts(), ['alice', 'carol', 'alice']);
  assert.equal(await page.evaluate(() => document.querySelectorAll('.sf-post.sf-seen').length), 1);
});

test('Every request to Instagram goes through one limiter: a burst of 4, then one per 300 ms, 60 a minute', async () => {
  await freshContext(LIST);
  await logIn('111');
  feeds111();
  accounts['111'].feeds.following = Array.from({ length: 24 }, (_, i) => media(`Cl${i}`, `user${i}`, { ago: 100 + i }));
  await page.goto(`${ORIGIN}/?variant=following`);
  await posts();
  // A busy minute: through the player as fast as the keys go, each post
  // loading its comments and looking up its song, names hovered on the way.
  await page.click('.sf-post .sf-media');
  await page.waitForSelector('#sinsta-reel-player .sr-cuser');
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('ArrowDown');
    if (i % 4 === 0) await page.hover('#sinsta-reel-player .sr-cuser');
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(3000);
  const at = requestLog.map((r) => r.at);
  assert.ok(at.length > 12, `only ${at.length} requests`);
  for (let i = 0; i < at.length; i++) {
    for (let j = i + 1; j < at.length; j++) {
      // A little slack for the time between the page sending and the stand-in hearing.
      const allowed = 4 + Math.floor((at[j] - at[i] + 60) / 300);
      assert.ok(j - i + 1 <= allowed, `${j - i + 1} requests in ${at[j] - at[i]} ms`);
    }
    assert.ok(at.filter((t) => t >= at[i] && t < at[i] + 60000).length <= 60);
  }
});

const FEED_DOCS = ['40856843000596438', '29639616438977013'];
const followingPages = () => queryLog.filter((q) => FEED_DOCS.includes(q.doc) && q.vars.variant === 'following');
const scrollForMore = (timeout) => page.waitForFunction(() => /Scroll for more/.test(document.querySelector('#sinsta-surface')?.innerText), null, { timeout });

test('Feed pages are paced: 2.5 s apart, three on their own once the screen is full, then more only as you scroll', async () => {
  // Two posts fill the screen; then a favourite's posts, which Following
  // leaves out, so the posts never reach a screen and a half down.
  await freshContext(LIST);
  await logIn('111');
  feeds111();
  accounts['111'].feeds.following = Array.from({ length: 200 }, (_, i) => media(`Cs${i}`, i < 2 ? 'alice' : 'fav_of_a', { ago: 100 + i }));
  await page.goto(`${ORIGIN}/?variant=following`);
  await scrollForMore(15000);
  await page.waitForTimeout(3000); // nothing more comes on its own
  const pages = followingPages;
  assert.equal(pages().length, 4); // the first page, then three to keep posts below the fold
  const gaps = pages().slice(1).map((q, i) => q.at - pages()[i].at);
  assert.ok(gaps.every((g) => g >= 2400), `gaps: ${gaps}`);
  await page.mouse.move(640, 450);
  await page.mouse.wheel(0, 400);
  await page.waitForFunction(() => !/Scroll for more/.test(document.querySelector('#sinsta-surface').innerText), null, { timeout: 5000 });
  for (let i = 0; i < 50 && pages().length < 5; i++) await page.waitForTimeout(100);
  assert.equal(pages().length, 5);
});

test('The grid fills the screen without waiting for a scroll, up to ten pages', async () => {
  // One post in twelve shows: a page adds a tile, and eight columns of them
  // take more than three pages to reach the bottom.
  await freshContext({ 'sinsta-surface': { layout: 'grid', cols: { following: 8 } } });
  await logIn('111');
  feeds111();
  accounts['111'].feeds.following = Array.from({ length: 300 }, (_, i) => media(`Cs${i}`, i % 12 ? 'fav_of_a' : 'alice', { ago: 100 + i }));
  await page.goto(`${ORIGIN}/?variant=following`);
  await scrollForMore(40000);
  const pages = followingPages().length;
  assert.ok(pages > 4, `only ${pages} pages`);
  const full = await page.evaluate(() => {
    const s = document.querySelector('#sinsta-surface');
    const tiles = [...s.querySelectorAll('.sf-tile')];
    return tiles.length && tiles.at(-1).getBoundingClientRect().bottom > s.getBoundingClientRect().bottom;
  });
  assert.ok(full || pages === 11, `waiting with the screen short after ${pages} pages`);
  const gaps = followingPages().slice(1).map((q, i) => q.at - followingPages()[i].at);
  assert.ok(gaps.every((g) => g >= 2400), `gaps: ${gaps}`);
});

test('An empty screen stops after ten pages till you scroll', async () => {
  await freshContext(LIST);
  await logIn('111');
  feeds111();
  accounts['111'].feeds.following = Array.from({ length: 300 }, (_, i) => media(`Cs${i}`, 'fav_of_a', { ago: 100 + i }));
  await page.goto(`${ORIGIN}/?variant=following`);
  await scrollForMore(40000);
  await page.waitForTimeout(3000);
  assert.equal(followingPages().length, 11); // the first page, then ten to fill the screen
});

test('Hide seen: past a run of seen posts, one deep first page reaches the posts after it', async () => {
  const codes = Array.from({ length: 60 }, (_, i) => `Cs${i}`);
  await freshContext({ ...LIST, 'sinsta-seen': Object.fromEntries(codes.map((c) => [c, NOW - 86400])) });
  await logIn('111');
  feeds111();
  accounts['111'].feeds.following = [
    ...codes.map((c, i) => media(c, 'alice', { ago: 100 + i })),
    ...['Cn1', 'Cn2', 'Cn3'].map((c, i) => media(c, 'carol', { ago: 1000 + i })),
  ];
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-post').length === 3, null, { timeout: 15000 });
  assert.deepEqual(await posts(), ['carol', 'carol', 'carol']);
  const FEED = ['40856843000596438', '29639616438977013'];
  // A first page of 24 seen posts, then the top again, as far as the run of
  // seen posts may go (120).
  assert.deepEqual(queryLog.filter((q) => FEED.includes(q.doc) && q.vars.variant === 'following').map((q) => [q.vars.after, q.vars.first]), [[null, 24], [null, 120]]);
  assert.match(await page.textContent('#sinsta-surface .sr-status'), /that's as far back as this feed goes/);
});

test('Hide seen off: the feed pages on through seen posts', async () => {
  const codes = Array.from({ length: 30 }, (_, i) => `Cs${i}`);
  await freshContext({ ...LIST, 'sinsta-seen': Object.fromEntries(codes.map((c) => [c, NOW - 86400])), 'sinsta-prefs': { hideSeen: false } });
  await logIn('111');
  feeds111();
  accounts['111'].feeds.following = codes.map((c, i) => media(c, 'alice', { ago: 100 + i }));
  await page.goto(`${ORIGIN}/?variant=following`);
  await posts();
  await page.waitForTimeout(3000);
  const FEED = ['40856843000596438', '29639616438977013'];
  // The first page (24), then pages on from it: no jump back to the top.
  const pages = queryLog.filter((q) => FEED.includes(q.doc) && q.vars.variant === 'following');
  assert.deepEqual(pages.map((q) => [q.vars.after === null, q.vars.first]), pages.map((_, i) => [i === 0, i ? 12 : 24]));
});

test('Hide seen: the first page asks at once for as many as got past the run of seen posts at the top last time', async () => {
  const seen = Array.from({ length: 40 }, (_, i) => `Cs${i}`);
  await freshContext({ ...LIST, 'sinsta-seen': Object.fromEntries(seen.map((c) => [c, NOW - 86400])) });
  await logIn('111');
  feeds111();
  // Two new posts, the run of 40 seen, then 30 not seen.
  accounts['111'].feeds.following = [
    ...['Cn0', 'Cn1'].map((c, i) => media(c, 'carol', { ago: 50 + i })),
    ...seen.map((c, i) => media(c, 'alice', { ago: 100 + i })),
    ...Array.from({ length: 30 }, (_, i) => media(`Cu${i}`, 'carol', { ago: 1000 + i })),
  ];
  const FEED = ['40856843000596438', '29639616438977013'];
  const firsts = () => queryLog.filter((q) => FEED.includes(q.doc) && q.vars.variant === 'following' && !q.vars.after).map((q) => q.vars.first);
  // Nothing kept from before: 24, then the jump past the run (see the test above).
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForFunction(() => /as far back as this feed goes/.test(document.querySelector('#sinsta-surface .sr-status')?.textContent), null, { timeout: 15000 });
  assert.deepEqual(firsts(), [24, 122]);
  await page.waitForTimeout(1300); // (stored pages are written a moment after they come)
  // The next visit: the 42 posts it took to get past the run, and a page more.
  queryLog.length = 0;
  await page.reload();
  await posts();
  await page.waitForTimeout(500);
  assert.deepEqual(firsts(), [66]);
  // Hide seen off: a first page as ever.
  await page.evaluate(() => localStorage.setItem('sinsta-prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('sinsta-prefs') || '{}'), hideSeen: false })));
  queryLog.length = 0;
  await page.reload();
  await posts();
  await page.waitForTimeout(500);
  assert.deepEqual(firsts(), [24]);
});

test('Hide seen counts the posts it leaves out', async () => {
  const seen = { 'sinsta-seen': { Ccarol1: NOW - 86400 } };
  await open('following', { ...LIST, ...seen });
  await posts();
  await page.waitForFunction(() => document.querySelector('.sinsta-toggle .sinsta-count').textContent === '1');
  assert.match(await page.getAttribute('.sinsta-toggle', 'title'), /Hiding 1 post you saw/);
  // Off, nothing is left out.
  await page.click('.sinsta-toggle');
  await page.waitForFunction(() => document.querySelector('.sinsta-toggle .sinsta-count').hidden);
});

test('A post\'s seen mark comes on once it counts as seen, and marks it either way', async () => {
  await open('following', LIST);
  await posts();
  const first = '.sf-post[data-pk]:first-child .sf-mark';
  // On screen for a second: seen.
  await page.waitForSelector(`${first}[data-on]`, { state: 'attached', timeout: 4000 });
  assert.match(await page.getAttribute(first, 'title'), /^Seen \d+m ago/);
  const stored = () => storedSeen();
  assert.ok((await stored()).Calice1);
  // Clicking it marks the post as not seen, which stays while it's on screen.
  await page.hover('.sf-post[data-pk]:first-child');
  await page.click(first);
  assert.equal(await page.evaluate((s) => document.querySelector(s).hasAttribute('data-on'), first), false);
  await page.mouse.wheel(0, 40);
  await page.mouse.wheel(0, -40);
  assert.equal((await stored()).Calice1, undefined);
  assert.equal(await page.evaluate((s) => document.querySelector(s).hasAttribute('data-on'), first), false);
  assert.equal(await page.evaluate(() => document.querySelectorAll('#sinsta-reel-player').length), 0);
  // And back.
  await page.click(first);
  assert.ok((await stored()).Calice1);
});

test('Two tabs keep each other\'s seen marks, and hear them as they\'re made', async () => {
  await open('following', LIST);
  await posts();
  const other = await newTab();
  await other.goto(`${ORIGIN}/?variant=following`);
  await other.waitForSelector('#sinsta-surface .sf-post');
  // Each tab marks a post the other has never seen. (Each once saved its own
  // copy of the whole list, so the later one wiped the other's.)
  await page.evaluate(() => Sinsta.home.markSeen('Xone'));
  await other.evaluate(() => Sinsta.home.markSeen('Xtwo'));
  const stored = await storedSeen();
  assert.ok(stored.Xone && stored.Xtwo, JSON.stringify(stored));
  await other.waitForFunction(() => Sinsta.home.seenAt('Xone') !== undefined);
  await page.waitForFunction(() => Sinsta.home.seenAt('Xtwo') !== undefined);
  // Marked as not seen in one tab: not seen in the other either.
  await page.evaluate(() => Sinsta.home.setSeen('Xtwo', false));
  await other.waitForFunction(() => Sinsta.home.seenAt('Xtwo') === undefined);
  assert.equal((await storedSeen(other)).Xtwo, undefined);
  await other.close();
});

test('A tab loading its seen history keeps marks and removals made after the snapshot', async () => {
  await open('following', { ...GRID, 'sinsta-seen:Xold': NOW - 10 });
  await page.evaluate(() => Sinsta.home.ready);
  const other = await newTab();
  await other.route('**/test/ext/seen.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: readFileSync(new URL('../seen.js', import.meta.url), 'utf8') + `
      ;{ const load = Sinsta.seenStore.load;
        Sinsta.seenStore.load = async () => {
          const snapshot = await load();
          await new Promise((resolve) => { window.releaseSnapshot = resolve; });
          return snapshot;
        };
      }`,
  }));
  await other.goto(ORIGIN + '/?variant=following');
  await other.waitForFunction(() => !!window.releaseSnapshot);
  await other.evaluate(() => {
    window.delivered = new Promise((done) => {
      window.addEventListener('storage', (e) => { if (e.key === 'sinsta-seen:Xold') done(true); });
    });
  });
  await page.evaluate(() => {
    Sinsta.home.markSeen('Xnew');
    Sinsta.home.setSeen('Xold', false);
  });
  await other.evaluate(() => window.delivered);
  const result = await other.evaluate(async () => {
    window.releaseSnapshot();
    await Sinsta.home.ready;
    return [!!Sinsta.home.seenAt('Xnew'), !!Sinsta.home.seenAt('Xold')];
  });
  assert.deepEqual(result, [true, false]);
  await other.close();
});

for (const on of [true, false]) {
  test(`A failed seen ${on ? 'write' : 'removal'} warns and keeps the change in this tab`, async () => {
    await open('following', { ...GRID, ...(!on && { 'sinsta-seen:Xfailed': NOW - 10 }) });
    await page.evaluate(() => Sinsta.home.ready);
    const result = await page.evaluate(async (on) => {
      const method = on ? 'setItem' : 'removeItem';
      const original = Storage.prototype[method];
      Storage.prototype[method] = function (key, ...args) {
        if (key === 'sinsta-seen:Xfailed') {
          const error = new DOMException('storage unavailable', 'QuotaExceededError');
          throw error;
        }
        return original.call(this, key, ...args);
      };
      Sinsta.home.setSeen('Xfailed', on);
      return !!Sinsta.home.seenAt('Xfailed');
    }, on);
    assert.equal(result, on);
    await page.getByText("Couldn't save seen history.", { exact: false }).waitFor({ timeout: 3000 });
    assert.equal(!!(await storedSeen()).Xfailed, !on);
  });
}

test('Seen marks kept as one list move to one per post; old ones go', async () => {
  const day = 86400;
  await open('following', { ...LIST, 'sinsta-seen': { Cold: NOW - day, Cancient: NOW - 61 * day }, 'sinsta-seen:Cexpired': NOW - 61 * day, 'sinsta-seen:Ckept': NOW - 2 * day });
  await posts();
  const stored = await storedSeen();
  assert.deepEqual(Object.keys(stored).filter((c) => !/^C(alice|carol|fav)/.test(c)).sort(), ['Ckept', 'Cold']);
  assert.equal(stored.Cold, NOW - day);
  assert.equal(await page.evaluate(() => localStorage.getItem('sinsta-seen')), null);
  assert.equal(await page.evaluate(() => Sinsta.home.seenBefore('Cold') && Sinsta.home.seenBefore('Ckept')), true);
});

test('Grid: a seen post\'s tile shows the mark; clicking it doesn\'t open the post', async () => {
  const seen = { 'sinsta-seen': { Ccarol1: NOW - 86400 } };
  await open('following', { ...GRID, ...seen, 'sinsta-prefs': { hideSeen: false } });
  await settled(() => page.evaluate(() => document.querySelectorAll('.sf-tile').length));
  const mark = '.sf-tile[href="/p/Ccarol1/"] .sf-mark';
  assert.equal(await page.evaluate((s) => document.querySelector(s).hasAttribute('data-on'), mark), true);
  assert.equal(await page.evaluate(() => document.querySelector('.sf-tile[href="/p/Ccarol1/"]').classList.contains('sf-seen')), true);
  await page.hover('.sf-tile[href="/p/Ccarol1/"]');
  await page.click(mark);
  assert.equal(await page.evaluate(() => document.querySelector('.sf-tile[href="/p/Ccarol1/"]').classList.contains('sf-seen')), false);
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => document.querySelectorAll('#sinsta-reel-player').length), 0);
});

for (const gridMosaic of [false, true]) test(`Grid: scrubbing a carousel to a photo not in yet keeps the one showing behind it until it is (mosaic ${gridMosaic})`, async () => {
  await freshContext({ ...GRID, 'sinsta-settings': { gridMosaic } });
  await logIn('111');
  feeds111();
  // Carol's last photo is held back until let go.
  let letGo;
  const held = new Promise((r) => { letGo = r; });
  // 16px, as 1px at a 1080w srcset reads as 0 wide, as if broken.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGNoIBEwjGoY1TB8NQAAJYSAEGy7FvQAAAAASUVORK5CYII=', 'base64');
  await page.route('**/test/pic/**', async (route) => {
    if (route.request().url().endsWith('/Ccarol1-2.jpg')) await held;
    route.fulfill({ contentType: 'image/png', body: png });
  });
  await page.goto(`${ORIGIN}/?variant=following`);
  const tile = '.sf-tile[href="/p/Ccarol1/"]';
  await page.waitForSelector(tile);
  const box = await page.locator(tile).boundingBox();
  const shown = () => page.evaluate((s) => {
    const t = document.querySelector(`${s} .sf-track`);
    return Math.round(t.scrollLeft / t.clientWidth);
  }, tile);
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y); // the second photo
  await page.waitForFunction((s) => document.querySelector(`${s} .sf-track`).scrollLeft > 0, tile);
  assert.equal(await shown(), 1);
  await page.mouse.move(box.x + box.width - 2, y); // the third, not in yet
  // It goes in at once, as it loads (a progressive JPEG shows blurry
  // first), with the second photo behind it until it is in.
  // A copy drawn from the one showing, not loaded again: what is behind is
  // painted (the stand-in photos are grey).
  const behind = () => page.evaluate((s) => {
    const c = document.querySelector(`${s} .sf-track`).children[2].querySelector('canvas.sr-still');
    return c && c.nextElementSibling?.tagName === 'IMG' && [...c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data].join();
  }, tile);
  await page.waitForFunction((s) => { const t = document.querySelector(`${s} .sf-track`); return Math.round(t.scrollLeft / t.clientWidth) === 2; }, tile);
  assert.equal(await behind(), '128,128,128,255');
  // A square photo in a portrait tile leaves space above it only in the mosaic.
  const top = await page.locator(`${tile} canvas.sr-still`).evaluate((c) =>
    c.getContext('2d').getImageData(c.width >> 1, 1, 1, 1).data[3]);
  assert.equal(top, gridMosaic ? 0 : 255);
  await page.waitForTimeout(300);
  assert.equal(await behind(), '128,128,128,255');
  letGo();
  await page.waitForFunction((s) => !document.querySelector(`${s} .sf-track canvas`), tile);
});

for (const video of [false, true]) test(`Grid: missing carousel image keeps the last photo unless a video can play (video ${video})`, async () => {
  await freshContext(GRID);
  await logIn('111');
  feeds111();
  if (video) accounts['111'].feeds.following[2].carousel_media[2].video_versions = [{ url: `${ORIGIN}/test/vid/Ccarol1.mp4` }];
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGNoIBEwjGoY1TB8NQAAJYSAEGy7FvQAAAAASUVORK5CYII=', 'base64');
  await page.route('**/test/pic/**', async (route) => {
    if (!route.request().url().endsWith('/Ccarol1-2.jpg')) return route.fulfill({ contentType: 'image/png', body: png });
    await held;
    await route.fulfill({ status: 404 });
  });
  await page.goto(`${ORIGIN}/?variant=following`);
  const tile = page.locator('.sf-tile[href="/p/Ccarol1/"]');
  const track = tile.locator('.sf-track');
  const photos = track.locator('.sf-cell > img');
  await photos.nth(1).evaluate((img) => img.decode());
  const box = await tile.boundingBox();
  const move = (i) => page.mouse.move(box.x + box.width * (i + .5) / 3, box.y + box.height / 2);
  const at = async (i) => page.waitForFunction(([t, i]) => Math.round(t.scrollLeft / t.clientWidth) === i,
    [await track.elementHandle(), i], { timeout: 3000 });
  await move(1);
  await at(1);
  await move(2);
  await at(2); // progressive loading, with the previous photo behind
  release();
  await page.waitForFunction((img) => img.complete && !img.naturalWidth, await photos.nth(2).elementHandle());
  if (video) await tile.locator('.sr-preview.sr-on').waitFor({ timeout: 3000 });
  await at(video ? 2 : 1);
  await move(0);
  await at(0);
  await move(2); // already known to be missing
  await at(video ? 2 : 0);
});

for (const leave of [false, true]) test(`Grid: scrubbing a carousel waits for decode and respects the latest selection (leave and return ${leave})`, async () => {
  await freshContext(GRID);
  await logIn('111');
  feeds111();
  // Carol's last photo's decode is held until let go; the others' go at once.
  await page.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode;
    window.__held = [];
    HTMLImageElement.prototype.decode = function () {
      if (!/Ccarol1-2\.jpg/.test(this.currentSrc || this.src)) return decode.call(this);
      return new Promise((r) => window.__held.push(r));
    };
  });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGNoIBEwjGoY1TB8NQAAJYSAEGy7FvQAAAAASUVORK5CYII=', 'base64');
  await page.route('**/test/pic/**', (route) => route.fulfill({ contentType: 'image/png', body: png }));
  await page.goto(`${ORIGIN}/?variant=following`);
  const tile = '.sf-tile[href="/p/Ccarol1/"]';
  await page.waitForSelector(tile);
  // Near the screen, its photos load, and none is decoded ahead.
  await page.waitForFunction((s) => [...document.querySelectorAll(`${s} .sf-cell > img`)].filter((i) => i.complete && i.naturalWidth).length === 3, tile);
  assert.equal(await page.evaluate(() => window.__held.length), 0);
  const box = await page.locator(tile).boundingBox();
  const shown = () => page.evaluate((s) => {
    const t = document.querySelector(`${s} .sf-track`);
    return Math.round(t.scrollLeft / t.clientWidth);
  }, tile);
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y); // the second photo
  await page.waitForFunction((s) => document.querySelector(`${s} .sf-track`).scrollLeft > 0, tile);
  await page.mouse.move(box.x + box.width - 2, y); // the third, its decode held
  await page.waitForTimeout(300);
  assert.equal(await shown(), 1);
  assert.ok(await page.evaluate(() => window.__held.length));
  if (leave) {
    await page.mouse.move(0, 0);
    await page.waitForFunction((s) => document.querySelector(`${s} .sf-track`).scrollLeft === 0, tile);
    await page.mouse.move(box.x + box.width / 2, y);
    await page.waitForFunction((s) => document.querySelector(`${s} .sf-track`).scrollLeft > 0, tile);
    assert.equal(await shown(), 1);
  }
  await page.evaluate(() => window.__held.forEach((r) => r()));
  if (leave) {
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await shown(), 1);
    return;
  }
  await page.waitForFunction((s) => { const t = document.querySelector(`${s} .sf-track`); return Math.round(t.scrollLeft / t.clientWidth) === 2; }, tile);
});

test('Grid: a sideways swipe that goes nowhere, at a carousel\'s first photo, leaves the scrub working', async () => {
  await freshContext(GRID);
  await logIn('111');
  feeds111();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGNoIBEwjGoY1TB8NQAAJYSAEGy7FvQAAAAASUVORK5CYII=', 'base64');
  await page.route('**/test/pic/**', (route) => route.fulfill({ contentType: 'image/png', body: png }));
  await page.goto(`${ORIGIN}/?variant=following`);
  const tile = '.sf-tile[href="/p/Ccarol1/"]';
  await page.waitForSelector(tile);
  await page.waitForFunction((s) => [...document.querySelectorAll(`${s} .sf-cell > img`)].filter((i) => i.complete && i.naturalWidth).length === 3, tile);
  const box = await page.locator(tile).boundingBox();
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + 4, y); // the first photo
  await page.mouse.move(box.x + 8, y);
  await page.mouse.wheel(-300, 0); // back, past the first: the track can't move
  await page.waitForTimeout(300);
  await page.mouse.move(box.x + box.width / 2, y); // the second photo
  await page.waitForFunction((s) => document.querySelector(`${s} .sf-track`).scrollLeft > 0, tile, { timeout: 3000 });
});

test('Grid: a hovered video tile plays its video at once', async () => {
  await open('following', GRID);
  await settled(() => page.evaluate(() => document.querySelectorAll('.sf-tile').length));
  const tile = '.sf-tile[href="/reel/Calice2/"]';
  await page.mouse.move(0, 0);
  await page.hover(tile);
  await page.waitForSelector(`${tile} .sr-preview.sr-on`, { timeout: 3000 });
  // Leaving the tile stops it.
  await page.mouse.move(0, 0);
  await page.waitForFunction((s) => !document.querySelector(`${s} .sr-preview.sr-on`), tile);
});

// A grid whose photos are held until go(), and whose videos' requests are
// counted (`vids`) and, while `g.holdVids`, held too.
async function heldGrid(feed, storage = GRID) {
  await freshContext(storage);
  await logIn('111');
  feeds111();
  if (feed) accounts['111'].feeds.following = feed;
  const g = { vids: [], holdVids: null };
  let go;
  const pics = new Promise((r) => { go = r; });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.route('**/test/pic/**', async (route) => {
    await pics;
    route.fulfill({ contentType: 'image/png', body: png });
  });
  await page.route('**/test/vid/**', async (route) => {
    g.vids.push(route.request().url().split('/').pop());
    if (g.holdVids) await g.holdVids;
    route.fallback().catch(() => {}); // (given up meanwhile)
  });
  await page.goto(`${ORIGIN}/?variant=following`, { waitUntil: 'domcontentloaded' }); // (the photos held)
  await settled(() => page.evaluate(() => document.querySelectorAll('.sf-tile').length));
  return { g, go };
}
// For page.evaluate, before any video is made: their shadow roots open, to see
// into (shadowVideo in page.js closes them). While window.__held, none hears
// that it can play through.
const openShadows = () => {
  const attach = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (init) {
    const shadow = attach.call(this, { ...init, mode: 'open' });
    shadow.addEventListener('canplaythrough', (e) => window.__held && e.stopImmediatePropagation(), true);
    return shadow;
  };
};
const madeAhead = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sf-tile')]
  .filter((t) => t.querySelector('.sr-preview:not(.sr-on)')).map((t) => t.getAttribute('href')));

test('Grid: video tiles on screen are made ready once every picture on screen is in; a hover then plays without asking again', async () => {
  const { g, go } = await heldGrid();
  await page.waitForTimeout(600);
  assert.deepEqual(g.vids, [], 'nothing before the pictures');
  go();
  await page.waitForFunction(() => document.querySelector('#sinsta-surface .sf-tile[href="/reel/Calice2/"] .sr-preview'));
  assert.deepEqual(await madeAhead(), ['/reel/Calice2/']);
  // Not painted while hidden (content.css): Firefox paints a video above a
  // fixed layer that is animating, its opacity aside, so it showed over
  // Instagram's sidebar as that widened (bugzilla.mozilla.org 1041179).
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.sf-tile[href="/reel/Calice2/"] .sr-preview')).visibility), 'hidden');
  while (!g.vids.length) await page.waitForTimeout(50);
  assert.deepEqual(g.vids, ['Calice2.mp4']);
  // From another tile onto it: it plays the one made, and nothing is made
  // beside it.
  await page.hover('.sf-tile[href="/p/Calice1/"]');
  await page.hover('.sf-tile[href="/reel/Calice2/"]');
  await page.waitForSelector('.sf-tile[href="/reel/Calice2/"] .sr-preview.sr-on', { timeout: 3000 });
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.sf-tile[href="/reel/Calice2/"] .sr-preview')).visibility), 'visible');
  await page.waitForTimeout(500);
  assert.deepEqual(g.vids, ['Calice2.mp4']);
  assert.equal(await page.evaluate(() => document.querySelectorAll('.sf-tile[href="/reel/Calice2/"] .sr-preview').length), 1);
});

test('Grid: a video made ready that failed to load is asked for again on hover', async () => {
  const { g, go } = await heldGrid();
  let failed = 0;
  await page.route('**/test/vid/**', (route) => (failed++ ? route.fallback() : route.abort()));
  const failure = page.waitForEvent('requestfailed', (r) => r.url().includes('/test/vid/'));
  go();
  await failure;
  await page.waitForTimeout(300);
  assert.deepEqual(g.vids, []);
  await page.hover('.sf-tile[href="/reel/Calice2/"]');
  await page.waitForSelector('.sf-tile[href="/reel/Calice2/"] .sr-preview.sr-on', { timeout: 3000 });
});

test('Player: saved quarter speeds round to tenths', async () => {
  await open('following', { 'sinsta-surface': { layout: 'grid', speed: 1, lastSpeed: 1.25 } });
  await page.click('.sf-tile[href*="Calice2"]');
  const speed = page.locator('#sinsta-reel-player .sinsta-speed');
  await speed.click();
  assert.equal(await speed.textContent(), '1.3×');
});

test('Player: a video that failed in the list, or on its tile, is asked for again', async () => {
  for (const [storage, node] of [[LIST, '.sf-post .sf-media'], [GRID, '.sf-tile']]) {
    await freshContext(storage);
    await logIn('111');
    accounts['111'].feeds.following = [media('Cclip', 'alice', { video: true })];
    let working = false;
    let asked = 0;
    await page.route('**/test/vid/**', (route) => {
      asked++;
      return working ? route.fallback() : route.abort();
    });
    await page.goto(`${ORIGIN}/?variant=following`);
    await page.hover(node);
    while (!asked) await page.waitForTimeout(50);
    await page.waitForTimeout(700);
    working = true;
    const before = asked;
    await page.click(node);
    await page.waitForSelector('#sinsta-reel-player .sr-video');
    for (let i = 0; i < 40 && asked === before; i++) await page.waitForTimeout(50);
    assert.ok(asked > before, node);
  }
});

test('List: a video stops under the story viewer, stays stopped as the view changes under it, and plays again once it closes', async () => {
  await freshContext(LIST);
  await logIn('111');
  accounts['111'].feeds.following = [media('Cclip', 'alice', { video: true }), media('Cphoto', 'carol')];
  await page.goto(`${ORIGIN}/?variant=following`);
  const playing = () => page.waitForSelector('.sf-post .sr-preview.sr-on', { timeout: 5000 });
  // None in the list for a while (one stopped could start again).
  const stopped = async () => {
    for (let i = 0; i < 8; i++) {
      assert.equal(await page.evaluate(() => !!document.querySelector('.sf-post .sr-preview')), false);
      await page.waitForTimeout(100);
    }
  };
  await playing();
  await page.click('.sinsta-story');
  await page.waitForSelector('#sinsta-viewer');
  await stopped();
  // The window made small, then large again: the post goes off screen and
  // comes back, under the viewer.
  await page.setViewportSize({ width: 1280, height: 300 });
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 1280, height: 900 });
  await stopped();
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-viewer', { state: 'detached' });
  await playing();
});

const SIX = { 'sinsta-surface': { layout: 'grid', cols: { following: 6 } } };
test('Grid: at most eight videos are made ready, one at a time, and the view moving gives up one still loading', async () => {
  const clips = Array.from({ length: 24 }, (_, i) => media(`Cclip${i}`, 'alice', { ago: 100 * (i + 1), video: true }));
  const { g, go } = await heldGrid(clips, SIX);
  let letVids;
  g.holdVids = new Promise((r) => { letVids = r; });
  go();
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sr-preview').length === 1);
  await page.waitForTimeout(500); // one at a time: no other while it loads
  assert.equal(await page.evaluate(() => document.querySelectorAll('#sinsta-surface .sr-preview').length), 1);
  // A little scroll: the tile stays on screen, its video is given up, then
  // made again once the view is still.
  await page.evaluate(() => document.getElementById('sinsta-surface').scrollBy(0, 40));
  await page.waitForFunction(() => !document.querySelector('#sinsta-surface .sr-preview'));
  letVids();
  g.holdVids = null;
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sr-preview').length === 8);
  await page.waitForTimeout(800);
  assert.equal((await madeAhead()).length, 8);
  assert.equal(new Set(g.vids).size, 8);
});

test('Grid: the videos made ready follow the pointer, the farthest given up', async () => {
  const clips = Array.from({ length: 24 }, (_, i) => media(`Cclip${i}`, 'alice', { ago: 100 * (i + 1), video: true }));
  const { go } = await heldGrid(clips, SIX);
  // Slow enough that a hovered one isn't playing yet when those near it would
  // be made: they are once it plays, without the pointer moving.
  await page.route('**/test/vid/**', async (route) => {
    await new Promise((r) => setTimeout(r, 200));
    route.fallback().catch(() => {});
  });
  go();
  // The tiles on screen, by how far their middle is from the pointer's tile,
  // and whether each has its video ready.
  const around = (i) => page.evaluate((n) => {
    const on = [...document.querySelectorAll('#sinsta-surface .sf-tile')].map((a) => ({ a, r: a.getBoundingClientRect() })).filter(({ r }) => r.top < innerHeight);
    const mid = ({ r }) => [r.left + r.width / 2, r.top + r.height / 2];
    const byPlace = on.filter((t) => mid(t)[1] < innerHeight).sort((s, t) => mid(s)[0] + mid(s)[1] - mid(t)[0] - mid(t)[1]);
    const from = byPlace.at(n);
    const [x, y] = mid(from);
    const rest = on.filter((t) => t !== from).sort((s, t) => Math.hypot(mid(s)[0] - x, mid(s)[1] - y) - Math.hypot(mid(t)[0] - x, mid(t)[1] - y));
    return { x, y, ready: rest.map(({ a }) => !!a.querySelector('.sr-preview')) };
  }, i);
  for (const corner of [0, -1]) { // top left, then bottom right
    const { x, y } = await around(corner);
    await page.mouse.move(x, y);
    for (let i = 0; i < 160; i++) {
      const { ready } = await around(corner);
      if (ready.slice(0, 4).every(Boolean) && ready.filter(Boolean).length === 8) break;
      await page.waitForTimeout(50);
    }
    const { ready } = await around(corner);
    assert.deepEqual(ready.slice(0, 4), [true, true, true, true], 'the nearest four');
    assert.equal(ready.filter(Boolean).length, 8);
  }
});

// In the page: every video has only its first frames (readyState 3), until
// `__held` is false.
const holdVideos = () => {
  const real = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'readyState').get;
  window.__held = true;
  Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get() { return Math.min(real.call(this), window.__held ? 3 : 4); } });
};

test('Grid: a hovered video shows once it can play on without a stop, or after a while on a slow network', async () => {
  const { go } = await heldGrid([media('Cclip', 'alice', { video: true }), media('Cpic', 'alice', { ago: 7200 })]);
  await page.evaluate(openShadows);
  await page.evaluate(holdVideos);
  go();
  const tile = '#sinsta-surface .sf-tile[href="/reel/Cclip/"]';
  const made = () => page.waitForFunction((s) => document.querySelector(`${s} .sr-preview:not(.sr-on)`)?.shadowRoot.firstChild.readyState === 3, tile);
  await made();
  await page.hover(tile);
  await page.waitForTimeout(600);
  assert.equal(await page.$(`${tile} .sr-preview.sr-on`), null, 'the photo stays');
  await page.evaluate((s) => {
    window.__held = false;
    document.querySelector(`${s} .sr-preview`).shadowRoot.firstChild.dispatchEvent(new Event('canplaythrough'));
  }, tile);
  await page.waitForSelector(`${tile} .sr-preview.sr-on`, { timeout: 700 });
  // Where that never comes, it plays with what it has.
  await page.evaluate(() => { window.__held = true; });
  await page.hover('#sinsta-surface .sf-tile[href="/p/Cpic/"]');
  await made();
  await page.hover(tile);
  await page.waitForTimeout(600);
  assert.equal(await page.$(`${tile} .sr-preview.sr-on`), null);
  await page.waitForSelector(`${tile} .sr-preview.sr-on`, { timeout: 3000 });
});

// A grid of videos, each as if only its first frames were in: three beside each
// other (their middles), which of those not hovered load on, and a wait for the
// outer two to be made.
async function videoRow() {
  const clips = Array.from({ length: 24 }, (_, i) => media(`Cclip${i}`, 'alice', { ago: 100 * (i + 1), video: true }));
  const { go } = await heldGrid(clips, SIX);
  await page.evaluate(openShadows);
  // Each is as if only its first frames were in.
  await page.evaluate(() => Object.defineProperty(HTMLMediaElement.prototype, 'buffered', { configurable: true, get: () => ({ length: 1, start: () => 0, end: () => 0.1 }) }));
  const row = await page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sf-tile')].map((a) => ({ href: a.getAttribute('href'), r: a.getBoundingClientRect() }))
    .sort((s, t) => s.r.top - t.r.top || s.r.left - t.r.left).slice(0, 6).map(({ href, r }) => ({ href, x: r.left + r.width / 2, y: r.top + r.height / 2 })));
  const [left, mid, right] = row.slice(1, 4);
  const loadsOn = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sf-tile')]
    .filter((a) => !a.matches(':hover') && a.querySelector('.sr-preview')?.shadowRoot.firstChild.preload === 'auto').map((a) => a.getAttribute('href')));
  const beside = () => page.waitForFunction((hrefs) => hrefs.every((h) => document.querySelector(`#sinsta-surface .sf-tile[href="${h}"] .sr-preview`)?.shadowRoot.firstChild.readyState >= 2), [left.href, right.href]);
  return { go, left, mid, right, loadsOn, beside };
}

test('Grid: the video the pointer heads for loads on, one at a time, and none under the player', async () => {
  const { go, left, mid, right, loadsOn, beside } = await videoRow();
  await page.mouse.move(mid.x, mid.y);
  go();
  await beside();
  assert.deepEqual(await loadsOn(), [], 'none while the pointer rests');
  await page.waitForSelector(`#sinsta-surface .sf-tile[href="${mid.href}"] .sr-on`);
  await page.waitForTimeout(400); // (those near it are in)
  await page.mouse.move(mid.x + 14, mid.y);
  assert.deepEqual(await loadsOn(), [right.href]);
  // To and fro near the middle: the same one goes on.
  for (const d of [-14, 14, -14, 14, -14]) await page.mouse.move(mid.x + d, mid.y);
  assert.deepEqual(await loadsOn(), [right.href]);
  // Well on the way to another: that one, and the one before is given up.
  await page.mouse.move(mid.x - 60, mid.y);
  assert.deepEqual(await loadsOn(), [left.href]);
  // None under the player.
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForSelector('#sinsta-reel-player .sr-video');
  await page.waitForFunction(() => [...document.querySelectorAll('#sinsta-surface .sr-preview')].every((h) => h.shadowRoot.firstChild.preload !== 'auto'), null, { timeout: 2000 });
  await page.mouse.move(mid.x + 20, mid.y);
  await page.waitForTimeout(300);
  assert.deepEqual(await loadsOn(), []);
});

test('Grid: nothing loads on beside a hovered video still waited for', async () => {
  const { go, mid, right, loadsOn, beside } = await videoRow();
  await page.evaluate(holdVideos);
  go();
  await beside();
  await page.mouse.move(mid.x, mid.y);
  await page.mouse.move(mid.x + 14, mid.y);
  const tile = `#sinsta-surface .sf-tile[href="${mid.href}"]`;
  assert.deepEqual(await loadsOn(), []);
  assert.equal(await page.$(`${tile} .sr-on`), null, 'still waited for');
  // Once it plays, not while the rest of it is loading: they would share
  // the link with it, and it froze on a slow one.
  await page.evaluate(() => {
    window.__loading = true;
    Object.defineProperty(HTMLMediaElement.prototype, 'networkState', { configurable: true, get() { return window.__loading ? 2 : 1; } }); // (LOADING, IDLE)
  });
  await page.evaluate((s) => {
    window.__held = false;
    document.querySelector(`${s} .sr-preview`).shadowRoot.firstChild.dispatchEvent(new Event('canplaythrough'));
  }, tile);
  await page.waitForSelector(`${tile} .sr-on`);
  await page.waitForTimeout(400);
  await page.mouse.move(mid.x + 28, mid.y);
  assert.deepEqual(await loadsOn(), [], 'while it loads');
  // Once it is in, they do again.
  await page.evaluate((s) => {
    window.__loading = false;
    document.querySelector(`${s} .sr-preview`).shadowRoot.firstChild.dispatchEvent(new Event('suspend'));
  }, tile);
  await page.waitForTimeout(400);
  await page.mouse.move(mid.x + 42, mid.y);
  assert.deepEqual(await loadsOn(), [right.href]);
});

test('Grid: a tile previews the smallest video sharp enough for it; the player plays the full one', async () => {
  await freshContext(GRID);
  await logIn('111');
  feeds111();
  const clip = media('Csizes', 'alice', { ago: 50, video: true });
  clip.video_versions = [1080, 240, 640].map((w) => ({ width: w, height: w * 16 / 9, url: `${ORIGIN}/test/vid/Csizes-${w}.mp4` }));
  accounts['111'].feeds.following.unshift(clip);
  const asked = [];
  page.on('request', (r) => { if (r.url().includes('/test/vid/Csizes')) asked.push(r.url().split('/').pop()); });
  await page.goto(`${ORIGIN}/?variant=following`);
  await settled(() => page.evaluate(() => document.querySelectorAll('.sf-tile').length));
  // Three columns of a 1280px window: over 240px wide, under 640.
  const tile = '.sf-tile[href="/reel/Csizes/"]';
  await page.hover(tile);
  await page.waitForSelector(`${tile} .sr-preview.sr-on`, { timeout: 3000 });
  assert.deepEqual(asked, ['Csizes-640.mp4']);
  await page.click(tile);
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-reel-player').length === 1);
  await settled(() => asked.length);
  assert.deepEqual(asked, ['Csizes-640.mp4', 'Csizes-1080.mp4']);
  assert.equal(await page.evaluate((s) => !!document.querySelector(`${s} .sr-preview`), tile), false);
});

test('Grid: a tile counts after scrolling past it, a partial tile counts on hover', async () => {
  await freshContext(GRID);
  await logIn('111');
  feeds111();
  accounts['111'].feeds.following = Array.from({ length: 24 }, (_, i) => media(`Cg${i}`, 'alice', { ago: 100 + i }));
  await page.goto(`${ORIGIN}/?variant=following`);
  // The second page comes a moment after the first (pages are paced).
  await page.waitForFunction(() => document.querySelectorAll('.sf-tile').length === 24, null, { timeout: 10000 });
  const on = (code) => page.evaluate((c) => document.querySelector(`.sf-tile[href="/p/${c}/"] .sf-mark`).hasAttribute('data-on'), code);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(1500);
  assert.equal(await on('Cg0'), false);
  assert.equal(await on('Cg23'), false);
  // Leave just the top half of a previously off-screen tile in view.
  const selector = '.sf-tile[href="/p/Cg12/"]';
  const point = await page.evaluate((s) => {
    const tile = document.querySelector(s);
    const root = document.querySelector('#sinsta-surface');
    const r = tile.getBoundingClientRect();
    root.scrollTop += r.top + r.height / 2 - root.getBoundingClientRect().bottom;
    return [r.left + r.width / 2, tile.getBoundingClientRect().top + r.height / 4];
  }, selector);
  await page.waitForTimeout(1300);
  assert.equal(await on('Cg0'), true);
  assert.equal(await on('Cg12'), false);
  await page.mouse.move(...point);
  await page.waitForSelector(selector + ' .sf-mark[data-on]', { state: 'attached', timeout: 3000 });
});

test('Grid: time in a hidden tab does not count towards the second on screen', async () => {
  await freshContext(GRID);
  await logIn('111');
  accounts['111'].feeds.following = Array.from({ length: 18 }, (_, i) => media(`Cg${i}`, 'alice', { ago: 100 + i }));
  await page.goto(`${ORIGIN}/?variant=following`);
  const tile = '.sf-tile[href="/p/Cg0/"]';
  await page.waitForSelector(tile);
  await page.mouse.move(0, 0);
  const hidden = (value) => page.evaluate((hidden) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  }, value);
  await hidden(true);
  await page.waitForTimeout(1200);
  const mark = page.locator(tile + ' .sf-mark');
  assert.equal(await mark.getAttribute('data-on'), null);
  await hidden(false);
  const scroll = (y) => page.evaluate((y) => document.querySelector('#sinsta-surface').scrollTop = y, y);
  await page.waitForTimeout(300);
  await scroll(1200);
  await page.waitForTimeout(300);
  assert.equal(await mark.getAttribute('data-on'), null);
  await scroll(0);
  await page.waitForTimeout(1300);
  await scroll(1200);
  await page.waitForSelector(tile + ' .sf-mark[data-on]', { state: 'attached', timeout: 2500 });
});

test('A video has a play mark, hovered or not, in the grid and the list; a carousel while it shows one', async () => {
  for (const storage of [GRID, LIST]) {
    await freshContext(storage);
    await logIn('111');
    const mixed = media('Cmixed', 'carol', { ago: 20, slides: 2 });
    Object.assign(mixed.carousel_media[1], { media_type: 2, video_versions: [{ url: `${ORIGIN}/test/vid/Cmixed.mp4` }] });
    const clip = media('Cclip', 'alice', { ago: 10, video: true });
    const pic = media('Cpic', 'alice', { ago: 30 });
    accounts['111'].feeds.following = [clip, mixed, pic];
    await page.goto(`${ORIGIN}/?variant=following`);
    await settled(() => page.evaluate(() => document.querySelectorAll('#sinsta-surface [data-pk]').length));
    // Whether it shows, and is clear of the seen mark.
    const mark = (m) => page.evaluate((pk) => {
      const node = document.querySelector(`#sinsta-surface [data-pk="${pk}"]`);
      const badge = node.querySelector('.sf-badge');
      if (!badge || !badge.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
      return badge.getBoundingClientRect().left >= node.querySelector('.sf-mark').getBoundingClientRect().right;
    }, m.pk);
    await page.mouse.move(0, 0);
    assert.deepEqual([await mark(clip), await mark(mixed), await mark(pic)], [true, false, false], storage === GRID ? 'grid' : 'list');
    await page.hover(`#sinsta-surface [data-pk="${clip.pk}"]`);
    await page.waitForSelector(`[data-pk="${clip.pk}"] .sr-preview.sr-on`);
    assert.equal(await mark(clip), true, 'while it plays');
    // The carousel, swiped to its video and back.
    await page.mouse.move(0, 0);
    for (const i of [1, 0]) {
      await page.evaluate(([pk, n]) => {
        const t = document.querySelector(`#sinsta-surface [data-pk="${pk}"] .sf-track`);
        t.scrollLeft = n * t.clientWidth;
      }, [mixed.pk, i]);
      await page.waitForFunction(([pk, n]) => document.querySelector(`#sinsta-surface [data-pk="${pk}"]`).dataset.slide === String(n), [mixed.pk, i]);
      assert.equal(await mark(mixed), i === 1);
    }
  }
});

test('List: name, buttons and caption appear only while hovered', async () => {
  await open('following', LIST);
  await posts();
  const opacity = () => page.evaluate(() => getComputedStyle(document.querySelector('.sf-post .sf-foot')).opacity);
  assert.equal(await opacity(), '0');
  await page.hover('.sf-post');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.sf-post .sf-foot')).opacity === '1');
  assert.match(await page.textContent('.sf-post .sf-cap'), /first line\nsecond line #space/);
});

test('A name the extension draws gets a profile card on hover, over the player too', async () => {
  await open('following', LIST);
  await posts();
  await page.hover('.sf-post');
  await page.hover('.sf-post .sf-user');
  await page.waitForSelector('.sinsta-card');
  const card = () => page.evaluate(() => {
    const c = document.querySelector('.sinsta-card');
    return c && {
      user: c.querySelector('.sinsta-card-user').textContent,
      stats: [...c.querySelectorAll('.sinsta-card-stat')].map((s) => s.textContent),
      posts: [...c.querySelectorAll('.sinsta-card-posts a')].map((a) => a.getAttribute('href')),
      star: !!c.querySelector('.sinsta-fav'),
      onTop: c.matches(':popover-open'),
    };
  });
  assert.deepEqual(await card(), {
    user: 'alice', stats: ['3posts', '65.6Kfollowers', '418following'], posts: ['/p/Calice1/', '/p/Calice2/', '/p/Halice/'], star: true, onTop: true,
  });
  // Onto the card and it stays; off both and it goes.
  await page.hover('.sinsta-card-stats');
  await page.waitForTimeout(400);
  assert.ok(await card());
  await page.mouse.move(5, 890);
  await page.waitForSelector('.sinsta-card', { state: 'detached' });

  // In the player, the author's name, above the player.
  await page.click('.sf-post .sf-media');
  await page.waitForSelector('#sinsta-reel-player .sr-cuser');
  await page.hover('#sinsta-reel-player .sr-cuser');
  await page.waitForSelector('.sinsta-card');
  const top = await page.evaluate(() => {
    const r = document.querySelector('.sinsta-card').getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest('.sinsta-card') !== null;
  });
  assert.ok(top);
});

test('Profile card: a grid tile\'s name and picture, and a list post\'s picture, get it too', async () => {
  for (const [storage, holder, target] of [[GRID, '.sf-tile', '.sf-tuser'], [GRID, '.sf-tile', '.sf-tpic'], [LIST, '.sf-post', '.sf-pic']]) {
    await open('following', storage);
    await page.waitForSelector(`#sinsta-surface ${holder} ${target}`);
    await page.hover(`#sinsta-surface ${holder}`);
    await page.hover(`#sinsta-surface ${holder} ${target}`);
    await page.waitForSelector('.sinsta-card');
    assert.equal(await page.evaluate(() => document.querySelector('.sinsta-card-user').textContent), 'alice', target);
    // Off it, it goes.
    await page.mouse.move(5, 890);
    await page.waitForSelector('.sinsta-card', { state: 'detached' });
  }
});

test('Profile card: favouriting the only followed author hides their collaborations from Following', async () => {
  await freshContext(LIST);
  await logIn('111');
  feeds111();
  const coauthors = [{ username: 'alice', following: true }];
  accounts['111'].feeds.following.push(
    media('Cguest', 'dan', { ago: 500, following: false, coauthors }),
    media('Cboth', 'bob', { ago: 600, coauthors }),
    media('CunknownOwner', 'erin', { ago: 700, following: null, coauthors }),
    media('CunknownGuest', 'frank', { ago: 800, following: false, coauthors: [{ username: 'alice' }] }));
  await page.goto(`${ORIGIN}/?variant=following`);
  assert.deepEqual(await posts(), ['alice', 'carol', 'alice', 'dan', 'bob', 'erin', 'frank']);
  await page.hover('.sf-post');
  await page.hover('.sf-post .sf-user');
  await page.route('**/api/graphql', (route) => {
    const form = new URLSearchParams(route.request().postData());
    if (form.get('doc_id') !== '27833939016209017') return route.fallback();
    accounts['111'].favourites.push(...JSON.parse(form.get('variables')).input.add);
    return route.fulfill({ json: { data: { xig_update_feed_favorites: {
      user_id_and_relationship_infos: [{ relationship_info: { is_feed_favorite: true } }],
    } } } });
  });
  await page.click('.sinsta-card .sinsta-fav');
  await page.mouse.move(5, 890);
  await page.waitForFunction(() => !document.querySelector('#sinsta-surface .sf-post .sf-user[href="/alice/"]'));
  assert.deepEqual(await posts(), ['carol', 'bob']);
});

test('Collab posts: "alice and bob", or "and 3 others"; the player names them all', async () => {
  for (const storage of [LIST, GRID]) {
    await freshContext(storage);
    await logIn('111');
    accounts['111'].feeds.following = [
      media('Ctwo', 'alice', { ago: 100, coauthors: [{ username: 'bob' }] }),
      media('Cfour', 'carol', { ago: 200, coauthors: [{ username: 'bob' }, { username: 'dan' }, { username: 'erin' }] }),
    ];
    await page.goto(`${ORIGIN}/?variant=following`);
    const names = storage === LIST ? '.sf-post .sf-names' : '.sf-tile .sf-tuser';
    await page.waitForFunction((sel) => document.querySelectorAll(`#sinsta-surface ${sel}`).length === 2, names);
    assert.deepEqual(await page.evaluate((sel) => [...document.querySelectorAll(`#sinsta-surface ${sel}`)].map((n) => n.textContent), names),
      ['alice and bob', 'carol and 3 others']);
    assert.equal(await page.getAttribute(`#sinsta-surface ${names} [title]`, 'title'), 'bob, dan, erin');
  }
  // A collaborator's name gets the profile card, as the owner's does.
  await page.hover('#sinsta-surface .sf-tile');
  await page.hover('#sinsta-surface .sf-tile .sf-co');
  await page.waitForSelector('.sinsta-card');
  assert.equal(await page.textContent('.sinsta-card-user'), 'bob');
  await page.mouse.move(5, 890);
  await page.waitForSelector('.sinsta-card', { state: 'detached' });

  await page.click('.sf-tile[href="/p/Cfour/"]');
  await page.waitForSelector('#sinsta-reel-player .sr-photo');
  const player = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-reel-player .sr-names')].map((n) => n.textContent));
  assert.deepEqual(await player(), ['carol and 3 others', 'carol, bob, dan and erin']);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#sinsta-reel-player .sr-ctitle a')].map((a) => a.getAttribute('href'))),
    ['/carol/', '/bob/', '/dan/', '/erin/']);
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(() => document.querySelector('#sinsta-reel-player .sr-cuser').textContent === 'alice');
  assert.deepEqual(await player(), ['alice and bob', 'alice and bob']);
  // A collaborator's name goes to their profile.
  await page.click('#sinsta-reel-player .sr-head .sf-co');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  await page.waitForFunction(() => location.pathname === '/bob/');
});

test('Collab posts: in a view for any of their authors; Following leaves out a favourite\'s', async () => {
  await freshContext(LIST);
  await logIn('111');
  feeds111();
  const f = accounts['111'].feeds;
  f.following.push(
    media('Cwithfav', 'alice', { ago: 500, coauthors: [{ username: 'fav_of_a', following: true }] }),
    media('Cwithbob', 'alice', { ago: 550, coauthors: [{ username: 'bob', following: true }] }),
    media('Cfavs', 'fav_of_a', { ago: 600, coauthors: [{ username: 'alice', following: true }] }));
  f.favorites.push(media('Cwithfav2', 'dan', { ago: 500, following: false, coauthors: [{ username: 'fav_of_a', following: true }] }));
  // A suggestion's collaborator you follow: Instagram's feed shows it for them.
  f.home.push(suggested(media('Hwithalice', 'stranger2', { following: false, coauthors: [{ username: 'alice', following: true }] })));
  await page.goto(`${ORIGIN}/?variant=following`);
  assert.deepEqual(await posts(), ['alice', 'carol', 'alice', 'alice', 'alice']);
  // After unfollowing alice, only bob still qualifies for Following.
  await page.hover('.sf-post');
  await page.hover('.sf-post .sf-user');
  await page.waitForSelector('.sinsta-card .sinsta-card-follow:not(:disabled)');
  await page.click('.sinsta-card .sinsta-card-follow');
  await page.click('.sinsta-confirm-yes');
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-post').length === 2);
  assert.deepEqual(await posts(), ['carol', 'alice']);
  assert.equal(await page.textContent('#sinsta-surface .sf-post:nth-child(2) .sf-names'), 'alice and bob');
  await page.goto(`${ORIGIN}/?variant=favorites`);
  assert.deepEqual(await posts(), ['fav_of_a', 'dan']);
  await page.goto(`${ORIGIN}/?variant=`);
  assert.deepEqual(await posts(), ['stranger', 'other']);
});

test('Profile card: filling in the grid keeps the pictures already showing', async () => {
  await open('following', LIST);
  // The profile has the card's three too, in its own order (one pinned first).
  accounts['111'].posts = {
    alice: [media('Calice2', 'alice'), media('Calice1', 'alice'), media('Halice', 'alice'),
      ...Array.from({ length: 9 }, (_, i) => media(`Pa${i + 3}`, 'alice'))],
  };
  let release;
  accounts['111'].postsGate = new Promise((r) => { release = r; });
  await posts();
  await page.hover('.sf-post');
  await page.hover('.sf-post .sf-user');
  await page.waitForSelector('.sinsta-card-slot');
  await page.evaluate(() => { window.earlyImgs = [...document.querySelectorAll('.sinsta-card img')]; });
  delete accounts['111'].postsGate;
  release();
  await page.waitForFunction(() => document.querySelectorAll('.sinsta-card-posts a').length === 9);
  assert.deepEqual(await page.evaluate(() => {
    const c = document.querySelector('.sinsta-card');
    return {
      pic: window.earlyImgs.includes(c.querySelector('.sinsta-card-pic img')),
      kept: [...c.querySelectorAll('.sinsta-card-posts a')].filter((a) => window.earlyImgs.includes(a.querySelector('img')))
        .map((a) => a.getAttribute('href')),
      order: [...c.querySelectorAll('.sinsta-card-posts a')].slice(0, 4).map((a) => a.getAttribute('href')),
    };
  }), {
    pic: true,
    kept: ['/p/Calice2/', '/p/Calice1/', '/p/Halice/'],
    order: ['/p/Calice2/', '/p/Calice1/', '/p/Halice/', '/p/Pa3/'],
  });
});

test('Profile card: the pointer gets from a grid tile\'s name to the card, across the carousel it flips', async () => {
  await freshContext(GRID);
  await logIn('111');
  accounts['111'].feeds.following = [media('Calice1', 'alice', { slides: 10 }), media('Ccarol1', 'carol'), media('Calice2', 'alice')];
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('#sinsta-surface .sf-tile .sf-tuser');
  await page.hover('#sinsta-surface .sf-tile');
  await page.hover('#sinsta-surface .sf-tile .sf-tuser');
  await page.waitForSelector('.sinsta-card');
  const [name, box] = await page.evaluate(() => [document.querySelector('#sinsta-surface .sf-tile .sf-tuser'), document.querySelector('.sinsta-card')]
    .map((n) => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }));
  // From the name to well into the card, as a hand moves: over the tile's
  // photos, which flip as the pointer crosses them.
  const from = { x: name.x + name.w / 2, y: name.y + name.h / 2 };
  const to = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.waitForTimeout(500);
  assert.ok(await page.$('.sinsta-card'));
  // A scroll that moves the name still leaves it behind.
  await page.evaluate(() => document.querySelector('#sinsta-surface').dispatchEvent(new Event('scroll')));
  await page.waitForSelector('.sinsta-card', { state: 'detached' });
});

test('Profile card: nine posts from the profile\'s grid, pinned first, when it can be read', async () => {
  await open('following', LIST);
  accounts['111'].posts = { alice: Array.from({ length: 12 }, (_, i) => media(`Pa${i}`, 'alice', { ago: 1000 + i })) };
  await posts();
  await page.hover('.sf-post');
  await page.hover('.sf-post .sf-user');
  await page.waitForSelector('.sinsta-card');
  await page.waitForFunction(() => document.querySelectorAll('.sinsta-card-posts a').length === 9);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.sinsta-card-posts a')].map((a) => a.getAttribute('href'))),
    Array.from({ length: 9 }, (_, i) => `/p/Pa${i}/`));
});

test('Profile card: shows with the card\'s three while the grid is on its way, the rest kept room for, then fills in place', async () => {
  await open('following', LIST);
  accounts['111'].posts = { alice: Array.from({ length: 12 }, (_, i) => media(`Pa${i}`, 'alice', { ago: 1000 + i })) };
  let release;
  accounts['111'].postsGate = new Promise((r) => { release = r; });
  await posts();
  await page.hover('.sf-post');
  await page.hover('.sf-post .sf-user');
  await page.waitForSelector('.sinsta-card');
  const shape = () => page.evaluate(() => {
    const c = document.querySelector('.sinsta-card');
    const r = c.getBoundingClientRect();
    return {
      posts: [...c.querySelectorAll('.sinsta-card-posts a')].map((a) => a.getAttribute('href')),
      slots: c.querySelectorAll('.sinsta-card-slot').length,
      box: [r.top, r.left, r.height].map(Math.round),
    };
  });
  const early = await shape();
  // The stand-in's card has alice's three in the feeds; she has twelve.
  assert.deepEqual(early.posts, ['/p/Calice1/', '/p/Calice2/', '/p/Halice/']);
  assert.equal(early.slots, 6);
  delete accounts['111'].postsGate;
  release();
  await page.waitForFunction(() => document.querySelectorAll('.sinsta-card-posts a').length === 9);
  const late = await shape();
  assert.deepEqual(late.posts, Array.from({ length: 9 }, (_, i) => `/p/Pa${i}/`));
  assert.equal(late.slots, 0);
  assert.deepEqual(late.box, early.box); // in place, the same size
});

async function followingMenu(stars = {}) {
  await freshContext({ 'sinsta-favourites-by-account': { 111: stars }, 'sinsta-discovery-111': { paused: true } });
  await logIn('111');
  await page.goto(ORIGIN + '/alice/');
  await page.waitForSelector('.sinsta-gear');
  await page.evaluate(() => {
    const menu = document.createElement('div');
    menu.setAttribute('role', 'dialog');
    menu.style = 'position:fixed;top:150px;left:100px;z-index:2147483647;background:white';
    menu.innerHTML = `<button><svg aria-label="Close"></svg></button><h2>alice</h2>
      <button>Add to close friends list</button>
      <div role="button" tabindex="0"><span>Add to favorites</span><svg width="20" height="20"></svg></div>
      <button>Mute</button><button>Unfollow</button>`;
    menu.querySelector('button').onclick = () => menu.remove();
    window.nativeActions = [];
    menu.onclick = e => window.nativeActions.push(e.target.closest('button, [role=button]').textContent);
    document.body.append(menu);
  });
  return page.locator('[role=dialog] [role=button]');
}

test('Following menu: a full list opens Manage with the profile pending and sends no add', async () => {
  const row = await followingMenu(Object.fromEntries(Array.from({ length: 50 }, (_, i) => [100 + i, 'quiet_' + i])));
  const calls = [];
  await page.route('**/api/graphql', route => {
    if (new URLSearchParams(route.request().postData()).get('doc_id') === '27833939016209017') calls.push('add');
    return route.fallback();
  });
  await page.getByText('Add to close friends list').click();
  await row.locator('svg').click();
  assert.deepEqual(await page.evaluate(() => nativeActions.filter(Boolean)), ['Add to close friends list']);
  await row.waitFor({ state: 'detached' });
  const add = page.getByRole('button', { name: 'Add @alice to Favourites' });
  assert.equal(await add.isDisabled(), true);
  assert.deepEqual(calls, []);
});

test('Following menu: a failed add below the known limit keeps the profile pending', async () => {
  const row = await followingMenu();
  await page.route('**/api/graphql', route => {
    if (new URLSearchParams(route.request().postData()).get('doc_id') !== '27833939016209017') return route.fallback();
    return route.fulfill({ json: { errors: [{ message: 'Failed to save' }] } });
  });
  await row.evaluate(el => {
    el.querySelector('svg').innerHTML = '<title>Favorite</title>';
    el.closest('[role=dialog]').querySelector('button svg').innerHTML = '<title>Close</title>';
  });
  await row.click();
  assert.equal(await row.count(), 0);
  const pending = page.locator('.fm-pending');
  assert.match(await pending.textContent(), /If you have 50 favourites/);
  assert.deepEqual(await pending.locator('a').allTextContents(), ['@alice']);
});

test('Following menu: a stale local favourite leaves Instagram’s Add available', async () => {
  const row = await followingMenu({ 1: 'alice' });
  await row.locator('span').click();
  assert.deepEqual(await page.evaluate(() => nativeActions), ['Add to favorites']);
  assert.match(await page.locator('.sf-toast').innerText(), /already in your local Favourites/);
});

test('Following menu: a second click while saving sends no duplicate without a Close button', async () => {
  const row = await followingMenu();
  await page.locator('[role=dialog] button').first().evaluate(b => b.remove());
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  let calls = 0;
  await page.route('**/api/graphql', async route => {
    if (new URLSearchParams(route.request().postData()).get('doc_id') !== '27833939016209017') return route.fallback();
    calls++;
    await waiting;
    return route.fulfill({ json: { data: { xig_update_feed_favorites: {
      user_id_and_relationship_infos: [{ relationship_info: { is_feed_favorite: true } }],
    } } } });
  });
  try {
    await row.dblclick();
  } finally {
    release();
  }
  await page.getByText('Added @alice to Favourites.').waitFor();
  await row.click();
  await page.getByText('@alice is already in Favourites.').waitFor();
  assert.equal(calls, 1);
  assert.deepEqual(await page.evaluate(() => nativeActions), []);
});

test('Following menu: only the matching profile adds, once, and saves the confirmed favourite', async () => {
  const row = await followingMenu();
  const heading = page.locator('[role=dialog] h2');
  await heading.evaluate(h => h.textContent = 'carol');
  await row.locator('span').click();
  await heading.evaluate(h => h.textContent = 'alice');
  const calls = [];
  await page.route('**/api/graphql', route => {
    const form = new URLSearchParams(route.request().postData());
    if (form.get('doc_id') !== '27833939016209017') return route.fallback();
    calls.push(JSON.parse(form.get('variables')).input.add);
    return route.fulfill({ json: { data: { xig_update_feed_favorites: {
      user_id_and_relationship_infos: [{ relationship_info: { is_feed_favorite: true } }],
    } } } });
  });
  await row.locator('span').click();
  assert.deepEqual(await page.evaluate(() => nativeActions.filter(Boolean)), ['Add to favorites']);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('sinsta-favourites-by-account'))?.[111]?.[1] === 'alice');
  assert.deepEqual(calls, [['1']]);
  assert.equal(await page.locator('.sf-toast').innerText({ timeout: 2000 }), 'Added @alice to Favourites.');
  assert.equal(await page.locator('#sinsta-manager').count(), 0);
});

test('Profile card: a failed add explains the possible limit with fewer than 50 known favourites', async () => {
  await open('following', LIST);
  await posts();
  await page.route('**/api/graphql', (route) => {
    const form = new URLSearchParams(route.request().postData());
    if (form.get('doc_id') !== '27833939016209017') return route.fallback();
    return route.fulfill({ json: { errors: [{ message: 'Failed to save' }] } });
  });
  await page.hover('.sf-post');
  await page.hover('.sf-post .sf-user');
  const star = page.locator('.sinsta-card .sinsta-fav');
  await star.click();
  const pending = page.locator('.fm-pending');
  assert.match(await pending.textContent(), /If you have 50 favourites/);
  await pending.getByText('Add', { exact: true }).click();
  await page.waitForSelector('.fm-note:has-text("Couldn’t")');
  assert.deepEqual(await pending.locator('a').allTextContents(), ['@alice']);
  await page.reload();
  await page.click('.sinsta-gear');
  await page.click('.sinsta-set-manage');
  await pending.getByText('Dismiss').click();
  await pending.waitFor({ state: 'detached' });
  assert.equal(await page.locator('#sinsta-manager a[href="/alice/"]').count(), 0);
});

test('Profile card: a full list carries pending accounts through removal until an explicit Add', async () => {
  const stars = Object.fromEntries(Array.from({ length: 49 }, (_, i) => [100 + i, 'quiet_' + i]));
  await open('following', { ...LIST, 'sinsta-favourites-by-account': { 111: { ...stars, 3: 'fav_of_a' } },
    'sinsta-discovery-111': { paused: true }, 'sinsta-pending-favourites': { 111: [['2', 'carol']], 222: [['4', 'dave'], ['2', 'carol']] } });
  await posts();
  const calls = [];
  await page.route('**/api/graphql', route => {
    const form = new URLSearchParams(route.request().postData());
    if (form.get('doc_id') !== '27833939016209017') return route.fallback();
    const input = JSON.parse(form.get('variables')).input;
    calls.push([input.add, input.remove]);
    return route.fulfill({ json: { data: { xig_update_feed_favorites: {
      user_id_and_relationship_infos: [{ relationship_info: { is_feed_favorite: input.add.length > 0 } }],
    } } } });
  });
  await page.hover('.sf-post');
  await page.hover('.sf-post .sf-user');
  await page.click('.sinsta-card .sinsta-fav');
  const pending = page.locator('.fm-pending');
  const add = pending.getByRole('button', { name: 'Add @alice to Favourites' });
  assert.equal(await add.isDisabled(), true);
  assert.deepEqual(await pending.locator('a').allTextContents(), ['@alice', '@carol']);
  assert.deepEqual(calls, []);
  await page.fill('#sinsta-manager input', 'quiet_0');
  await page.click('[aria-label="Remove @quiet_0 from Favourites"]');
  await page.waitForSelector('.fm-note button');
  assert.deepEqual(calls, [[[], ['100']]]);
  await add.click();
  await page.waitForSelector('.fm-note:has-text("Added @alice")');
  assert.deepEqual(calls, [[[], ['100']], [['1'], []]]);
  assert.deepEqual(await pending.locator('a').allTextContents(), ['@carol']);
  assert.equal(await page.textContent('.fm-count'), '50 / 50');
  const other = await newTab();
  await other.goto(ORIGIN + '/?variant=favorites');
  const dismiss = pending.getByRole('button', { name: 'Dismiss @carol from pending' });
  await dismiss.focus();
  await other.evaluate(() => {
    const key = 'sinsta-pending-favourites';
    const data = JSON.parse(localStorage.getItem(key));
    data[111].unshift(['4', 'dave']);
    localStorage.setItem(key, JSON.stringify(data));
  });
  await pending.getByText('@dave').waitFor({ timeout: 3000 });
  assert.ok(await dismiss.evaluate(b => document.activeElement === b));
  await other.close();
  await page.evaluate(() => {
    document.cookie = 'ds_user_id=222; path=/';
    document.querySelector('[aria-label="Dismiss @carol from pending"]').click();
  });
  await page.waitForSelector('#sinsta-manager', { state: 'detached', timeout: 3000 });
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('sinsta-pending-favourites')));
  assert.deepEqual(stored, { 111: [['4', 'dave'], ['2', 'carol']], 222: [['4', 'dave'], ['2', 'carol']] });
});

test('Profile card: public Undo sends nothing, expiry unfollows once', async () => {
  await freshContext(LIST);
  await logIn('111');
  feeds111();
  accounts['111'].feeds.following[0].user.is_private = false;
  await page.goto(`${ORIGIN}/?variant=following`);
  await posts();
  const start = async () => {
    await page.hover('.sf-post');
    await page.hover('.sf-post .sf-user');
    await page.click('.sinsta-card-follow', { timeout: 4000 });
    await page.waitForSelector('.sinsta-unfollows button', { timeout: 2000 });
    assert.equal(await page.locator('.sinsta-confirm').count(), 0);
    assert.deepEqual(followCalls, []);
  };
  await start();
  await page.click('.sf-post[data-pk] .sf-media');
  await page.waitForSelector('#sinsta-reel-player .sr-photo');
  // A real click has to reach Undo through the player's top layer.
  await page.getByRole('button', { name: 'Undo unfollow of @alice' }).click({ timeout: 2000 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  await page.waitForTimeout(5100);
  assert.deepEqual(followCalls, []);
  assert.deepEqual(await posts(), ['alice', 'carol', 'alice']);
  await start();
  await page.waitForSelector('.sinsta-unfollows', { state: 'detached', timeout: 7000 });
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-post').length === 1);
  assert.deepEqual(followCalls, [{ kind: 'unfollow', id: '1' }]);
  assert.deepEqual(await posts(), ['carol']);
});

test('Profile card: a public unfollow cannot carry over to another login', async () => {
  await freshContext(LIST);
  await logIn('111');
  feeds111();
  accounts['111'].feeds.following[0].user.is_private = false;
  await page.goto(`${ORIGIN}/?variant=following`);
  await posts();
  await page.hover('.sf-post');
  await page.hover('.sf-post .sf-user');
  await page.click('.sinsta-card-follow', { timeout: 4000 });
  await page.waitForSelector('.sinsta-unfollows button', { timeout: 2000 });
  await logIn('222');
  await page.waitForTimeout(5300);
  assert.deepEqual(followCalls, []);
});

test('Profile card: unknown privacy asks before unfollowing; Follow follows; the grid follows suit', async () => {
  await open('following', LIST);
  await posts();
  const hoverAlice = async () => {
    await page.mouse.move(5, 890);
    await page.waitForSelector('.sinsta-card', { state: 'detached' });
    await page.hover('.sf-post');
    await page.hover('.sf-post .sf-user');
    await page.waitForSelector('.sinsta-card .sinsta-card-follow:not(:disabled)');
  };
  const row = () => page.evaluate(() => ({
    button: document.querySelector('.sinsta-card .sinsta-card-follow').textContent,
    star: !!document.querySelector('.sinsta-card .sinsta-fav'),
    followers: document.querySelectorAll('.sinsta-card-stat b')[1].textContent,
  }));
  await page.hover('.sf-post');
  await page.hover('.sf-post .sf-user');
  await page.waitForSelector('.sinsta-card .sinsta-card-follow');
  assert.deepEqual(await row(), { button: 'Following', star: true, followers: '65.6K' });

  // Escape, or Cancel, leaves things as they are.
  await page.click('.sinsta-card .sinsta-card-follow');
  await page.waitForSelector('.sinsta-confirm');
  assert.equal(await page.textContent('.sinsta-confirm-text'), 'Unfollow @alice?');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.sinsta-confirm', { state: 'detached' });
  assert.deepEqual(followCalls, []);

  await hoverAlice();
  await page.click('.sinsta-card .sinsta-card-follow');
  await page.click('.sinsta-confirm-yes');
  for (let i = 0; i < 100 && !followCalls.length; i++) await page.waitForTimeout(50);
  assert.deepEqual(followCalls, [{ kind: 'unfollow', id: '1' }]);
  // Her posts leave Following at once, without waiting on the feed to reload.
  await page.waitForFunction(() => ![...document.querySelectorAll('#sinsta-surface .sf-post .sf-user')].some((a) => a.textContent === 'alice'));
  assert.deepEqual(await posts(), ['carol']);

  // In Algo, following a suggested account takes its posts out.
  await page.click('#sinsta-bar a.sinsta-tab[href="/"]');
  await page.waitForFunction(() => [...document.querySelectorAll('#sinsta-surface .sf-post .sf-user')].map((a) => a.textContent).join() === 'stranger,other');
  await page.hover('.sf-post');
  await page.hover('.sf-post .sf-user');
  await page.waitForSelector('.sinsta-card .sinsta-card-follow:not(:disabled)');
  assert.deepEqual(await row(), { button: 'Follow', star: false, followers: '65.6K' });
  await page.click('.sinsta-card .sinsta-card-follow');
  await page.waitForFunction(() => document.querySelector('.sinsta-card .sinsta-card-follow')?.textContent === 'Following');
  assert.deepEqual(followCalls.at(-1), { kind: 'follow', id: 'u-stranger' });
  assert.ok(await page.$('.sinsta-card .sinsta-fav'));
  await page.mouse.move(5, 890);
  await page.waitForFunction(() => [...document.querySelectorAll('#sinsta-surface .sf-post .sf-user')].map((a) => a.textContent).join() === 'other');
});

test('Profile card: unfollowing a favourite takes them out of Favourites', async () => {
  await freshContext(LIST);
  await logIn('111');
  feeds111();
  accounts['111'].feeds.following[1].user.is_private = true;
  await page.goto(`${ORIGIN}/?variant=favorites`);
  assert.deepEqual(await posts(), ['fav_of_a']);
  await page.hover('.sf-post');
  await page.hover('.sf-post .sf-user');
  await page.waitForSelector('.sinsta-card .sinsta-card-follow:not(:disabled)');
  await page.click('.sinsta-card .sinsta-card-follow');
  await page.click('.sinsta-confirm-yes');
  await page.waitForFunction(() => !document.querySelector('#sinsta-surface .sf-post'));
  assert.deepEqual(followCalls, [{ kind: 'unfollow', id: '3' }]);
});

test('Profile card: unfollowing keeps the grid where it was, not back at its top', async () => {
  for (const layout of ['grid', 'list']) {
    await freshContext({ 'sinsta-surface': { layout, cols: { following: 3 } } });
    await logIn('111');
    const names = ['alice', 'carol', 'dan', 'erin'];
    accounts['111'].feeds.following = Array.from({ length: 40 }, (_, i) => media(`Cp${i}`, names[i % 4], { ago: 100 + i }));
    accounts['111'].feeds.favorites = [];
    await page.goto(`${ORIGIN}/?variant=following`);
    await page.waitForSelector('#sinsta-surface [data-pk]');
    await page.evaluate(() => document.querySelector('#sinsta-surface').scrollTo(0, 1500));
    await page.waitForTimeout(300);
    // The posts on screen, top first: [pk, top, username].
    const onScreen = () => page.evaluate((name) => [...document.querySelectorAll('#sinsta-surface [data-pk]')]
      .map((n) => [n.dataset.pk, Math.round(n.getBoundingClientRect().top), n.querySelector(name)?.textContent, n.getBoundingClientRect().bottom])
      .filter(([, top, , bottom]) => bottom > 0 && top < innerHeight)
      .sort((a, b) => a[1] - b[1]), layout === 'grid' ? '.sf-tuser' : '.sf-user');
    const [pk, , user] = (await onScreen()).find(([, top]) => top > 0 && top < 600);
    await page.hover(`#sinsta-surface [data-pk="${pk}"]`);
    await page.hover(`#sinsta-surface [data-pk="${pk}"] ${layout === 'grid' ? '.sf-tuser' : '.sf-user'}`);
    await page.waitForSelector('.sinsta-card .sinsta-card-follow:not(:disabled)');
    const before = await onScreen();
    await page.click('.sinsta-card .sinsta-card-follow');
    await page.click('.sinsta-confirm-yes');
    await page.waitForFunction((pk) => !document.querySelector(`#sinsta-surface [data-pk="${pk}"]`), pk);
    const now = await onScreen();
    if (layout === 'list') {
      // The only post on screen went: the one after it takes its place.
      assert.deepEqual(now.map(([p, top]) => [p, top]), [[String(Number(pk) + 1), before[0][1]]]);
      continue;
    }
    // The first post on screen that's still drawn is where it was.
    const [kept, top] = before.find(([, , u]) => u !== user);
    assert.equal(now.find(([p]) => p === kept)?.[1], top, layout);
  }
});

test('Save: the button saves a post and opens your collections; one of them or a new one takes it too', async () => {
  await open('following', LIST);
  await posts();
  const first = await page.getAttribute('.sf-post', 'data-pk');
  await page.hover('.sf-post');
  await page.click('.sf-post .sf-save');
  await page.waitForSelector('.sf-saveto .sf-saveto-row');
  assert.ok(await page.evaluate(() => document.querySelector('.sf-post .sf-save').hasAttribute('data-on')));
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.sf-saveto-name')].map((n) => n.textContent)), ['trips', 'recipes']);
  await page.click('.sf-saveto-row:has-text("recipes")');
  await page.waitForSelector('.sf-toast:has-text("Saved to \\"recipes\\".")');
  // The list stays open, with the collection ticked.
  await page.waitForSelector('.sf-saveto-row[data-on]:has-text("recipes")');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.sf-saveto', { state: 'detached' });
  assert.deepEqual(saveCalls, [
    { kind: 'save', input: { container_module: 'feed_timeline', media_id: first, actor_id: '17841400000000001' } },
    { kind: 'add', input: { collection_id: 'c2', media_id: first, actor_id: '17841400000000001' } },
  ]);

  // In the player: S unsaves it, and saves it again; + makes a collection.
  await page.click('.sf-post .sf-media');
  await page.waitForSelector('#sinsta-reel-player .sr-act[data-on][title^="Remove from saved"]');
  await page.keyboard.press('s');
  await page.waitForSelector('.sf-toast:has-text("Removed from saved.")');
  assert.equal(saveCalls[2].kind, 'unsave');
  await page.keyboard.press('s');
  await page.waitForSelector('.sf-saveto .sf-saveto-row');
  await page.click('.sf-saveto-add');
  await page.waitForSelector('.sf-newcol .sf-newcol-name');
  // Typing the name doesn't drive the player.
  await page.keyboard.type('lakes');
  assert.ok(await page.$('#sinsta-reel-player'));
  await page.keyboard.press('Enter');
  await page.waitForSelector('.sf-toast:has-text("Saved to \\"lakes\\".")');
  assert.equal(await page.$('.sf-newcol'), null);
  assert.deepEqual(saveCalls.slice(3), [
    { kind: 'save', input: { container_module: 'feed_timeline', media_id: first, actor_id: '17841400000000001' } },
    { kind: 'new', input: { added_media_ids: [first], name: 'lakes', actor_id: '17841400000000001' } },
  ]);
  // Escape closes the collections, not the player.
  await page.keyboard.press('s');
  await page.waitForSelector('.sf-toast:has-text("Removed from saved.")');
  await page.keyboard.press('s');
  await page.waitForSelector('.sf-saveto');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.sf-saveto', { state: 'detached' });
  assert.ok(await page.$('#sinsta-reel-player'));
});

test('Send: the sheet asks once more when the list of whom you message fails', async () => {
  await open('following', LIST);
  accounts['111'].shareTo = [shareUser('71', 'fran'), shareUser('72', 'hal')];
  accounts['111'].shareListFails = 1;
  await posts();
  await page.hover('.sf-post');
  await page.click('.sf-post .sf-act[title="Send"]');
  await page.waitForSelector('.sd-sheet .sd-row:has-text("HAL")');
  assert.equal(accounts['111'].shareListFails, 0);
  await page.keyboard.press('Escape');
  await page.waitForSelector('.sd-sheet', { state: 'detached' });
});

test('Send: the paper plane sends a post from the list and from the player', async () => {
  await open('following', LIST);
  accounts['111'].shareTo = [shareUser('71', 'fran'), shareUser('72', 'hal')];
  await posts();
  const first = await page.getAttribute('.sf-post', 'data-pk');
  await page.hover('.sf-post');
  await page.click('.sf-post .sf-act[title="Send"]');
  await page.waitForSelector('.sd-sheet .sd-row');
  assert.equal(await page.$('#sinsta-reel-player'), null, "the click doesn't open the post");
  await page.click('.sd-row:has-text("HAL")');
  // Enter in the search box sends.
  await page.click('.sd-search');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.sf-toast:has-text("Sent.")');
  assert.equal(await page.$('.sd-sheet'), null);
  const sent = (pk, to) => ({ kind: 'post', data: { media_id: pk }, send: { forwarded_from_thread_id: null, is_forwarded_from_own_message: null, recipient_users: `["${to}"]`, thread_id: null } });
  const calls = () => sendCalls.map((c) => ({ ...c, send: { ...c.send, offline_threading_id: undefined } }));
  assert.deepEqual(calls(), [{ ...sent(first, '72'), send: { ...sent(first, '72').send, offline_threading_id: undefined } }]);

  // In the player: Send there sends the post it shows; Escape closes the
  // sheet and leaves the player open.
  await page.click('.sf-post .sf-media');
  await page.waitForSelector('#sinsta-reel-player .sr-act[title="Send"]');
  const firstPath = await page.evaluate(() => location.pathname);
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction((path) => location.pathname !== path, firstPath);
  const second = await page.$$eval('.sf-post', (ns) => ns[1].dataset.pk);
  await page.click('#sinsta-reel-player .sr-act[title="Send"]');
  await page.waitForSelector('.sd-sheet .sd-row');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.sd-sheet', { state: 'detached' });
  assert.ok(await page.$('#sinsta-reel-player'), 'the player stays open');
  await page.click('#sinsta-reel-player .sr-act[title="Send"]');
  await page.click('.sd-row:has-text("FRAN")');
  await page.click('.sd-go');
  await page.waitForSelector('.sd-sheet', { state: 'detached' });
  assert.equal(sendCalls.length, 2);
  assert.deepEqual(calls()[1], { ...sent(second, '71'), send: { ...sent(second, '71').send, offline_threading_id: undefined } });
});

test('Send: a message typed in the sheet goes after the post, as its own DM; a retry sends only what failed', async () => {
  await open('following', LIST);
  accounts['111'].shareTo = [shareUser('72', 'hal'), shareGroup('9001', 'Climbing', ['73', '74'])];
  accounts['111'].textFails = ['9001'];
  await posts();
  const first = await page.getAttribute('.sf-post', 'data-pk');
  await page.hover('.sf-post');
  await page.click('.sf-post .sf-act[title="Send"]');
  await page.waitForSelector('.sd-sheet .sd-row');
  assert.equal(await page.isVisible('.sd-msg'), false, 'no message box until someone is picked');
  await page.click('.sd-row:has-text("HAL")');
  await page.click('.sd-row:has-text("Climbing")');
  await page.click('.sd-msg');
  await page.keyboard.type('  look at this  ');
  // Enter in the message box sends.
  await page.keyboard.press('Enter');
  await page.waitForSelector('.sd-error:has-text("Couldn\'t send to Climbing (the message). Try again.")');
  // Each recipient's post goes before its message.
  const order = (to) => sendCalls.filter((c) => (c.kind === 'text' ? c.vars.ig_thread_igid || c.vars.recipient_igids[0] : c.send.thread_id || JSON.parse(c.send.recipient_users)[0]) === to).map((c) => c.kind);
  assert.deepEqual(order('72'), ['post', 'text']);
  assert.deepEqual(order('9001'), ['post', 'text']);
  const text = (c) => ({ ...c.vars, offline_threading_id: /^\d+$/.test(c.vars.offline_threading_id) });
  const texts = sendCalls.filter((c) => c.kind === 'text').map(text).sort((x, y) => (x.ig_thread_igid ? 1 : 0) - (y.ig_thread_igid ? 1 : 0));
  const base = {
    commands: null, forwarded_from_thread_id: null, is_forwarded_from_own_message: null, mentioned_user_ids: null, mentions: null,
    offline_threading_id: true, replied_to_item_id: null, reply_to_message_id: null, send_attribution: 'igd_web_share_sheet:comment',
    text: { sensitive_string_value: 'look at this' },
  };
  assert.deepEqual(texts, [
    { ...base, ig_thread_igid: null, recipient_igids: ['72'] },
    { ...base, ig_thread_igid: '9001', recipient_igids: null },
  ]);
  // HAL got both and is unpicked; Climbing got the post, so trying again
  // sends it only the message.
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.sd-row[data-on] .sd-name')].map((n) => n.textContent)), ['Climbing']);
  assert.equal(await page.inputValue('.sd-msg'), '  look at this  ', 'the message is kept');
  accounts['111'].textFails = [];
  const before = sendCalls.length;
  await page.click('.sd-go');
  await page.waitForSelector('.sd-sheet', { state: 'detached' });
  await page.waitForSelector('.sf-toast:has-text("Sent.")');
  assert.deepEqual(sendCalls.slice(before).map((c) => [c.kind, c.vars.ig_thread_igid]), [['text', '9001']]);
  assert.equal(sendCalls.filter((c) => c.kind === 'post' && c.data.media_id === first).length, 2);
});

test('Save: resting on the button opens your collections, ticking the ones the post is in; a click takes it out of one or puts it in', async () => {
  await freshContext(LIST);
  await logIn('111');
  feeds111();
  accounts['111'].feeds.following[0] = media('Calice1', 'alice', { ago: 100, saved: true, inCollections: ['c1'] });
  await page.goto(`${ORIGIN}/?variant=following`);
  await posts();
  const [first, second] = await page.$$eval('.sf-post', (ns) => ns.map((n) => n.dataset.pk));
  const ticked = () => page.$$eval('.sf-saveto-row[data-on] .sf-saveto-name', (ns) => ns.map((n) => n.textContent));
  const hoverSave = async (art) => {
    await page.$eval(art, (n) => n.scrollIntoView({ block: 'center' }));
    await page.hover(art);
    await page.hover(`${art} .sf-save`);
    await page.waitForSelector('.sf-saveto .sf-saveto-row');
  };

  // A saved post in "trips": out of trips, into recipes, still saved.
  const one = `.sf-post[data-pk="${first}"]`;
  await hoverSave(one);
  assert.deepEqual(await ticked(), ['trips']);
  await page.click('.sf-saveto-row:has-text("trips")');
  await page.waitForSelector('.sf-toast:has-text("Removed from \\"trips\\".")');
  await page.click('.sf-saveto-row:has-text("recipes")');
  await page.waitForSelector('.sf-toast:has-text("Saved to \\"recipes\\".")');
  assert.deepEqual(await ticked(), ['recipes']);
  assert.ok(await page.$eval(`${one} .sf-save`, (b) => b.hasAttribute('data-on')));
  assert.deepEqual(saveCalls.map((c) => [c.kind, c.input.media_id, c.input.collection_id]),
    [['remove', first, 'c1'], ['add', first, 'c2']]);
  // Leaving closes the list; it opens again as it was left.
  await page.mouse.move(0, 0);
  await page.waitForSelector('.sf-saveto', { state: 'detached' });
  await hoverSave(one);
  assert.deepEqual(await ticked(), ['recipes']);
  await page.mouse.move(0, 0);
  await page.waitForSelector('.sf-saveto', { state: 'detached' });

  // An unsaved post: putting it in a collection saves it first.
  const two = `.sf-post[data-pk="${second}"]`;
  await hoverSave(two);
  assert.deepEqual(await ticked(), []);
  await page.click('.sf-saveto-row:has-text("trips")');
  await page.waitForSelector('.sf-toast:has-text("Saved to \\"trips\\".")');
  assert.ok(await page.$eval(`${two} .sf-save`, (b) => b.hasAttribute('data-on')));
  assert.deepEqual(saveCalls.slice(2).map((c) => [c.kind, c.input.media_id, c.input.collection_id]),
    [['save', second, undefined], ['add', second, 'c1']]);
});

test('Grid: a tile\'s overlay shows whether you liked and saved the post; S on a tile saves it', async () => {
  await freshContext(GRID);
  await logIn('111');
  feeds111();
  accounts['111'].feeds.following[0] = { ...media('Calice1', 'alice', { ago: 100, saved: true }), has_liked: true };
  await page.goto(`${ORIGIN}/?variant=following`);
  await settled(() => page.evaluate(() => document.querySelectorAll('#sinsta-surface .sf-tile').length));
  const marks = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#sinsta-surface .sf-tile')]
    .map((t) => [t.getAttribute('href'), ['like', 'save'].map((a) => t.querySelector(`[data-act="${a}"]`).hasAttribute('data-on'))])));
  assert.deepEqual(await marks(), { '/p/Calice1/': [true, true], '/p/Ccarol1/': [false, false], '/reel/Calice2/': [false, false] });
  assert.equal(await page.$eval('.sf-tile[href="/p/Calice1/"] [data-act="like"]', (b) => getComputedStyle(b.querySelector('svg')).fill), 'rgb(255, 48, 64)');
  await page.hover('.sf-tile[href="/p/Ccarol1/"]');
  await page.keyboard.press('s');
  await page.waitForSelector('.sf-tile[href="/p/Ccarol1/"] [data-act="save"][data-on]');
  assert.equal(saveCalls[0].kind, 'save');
});

test('Grid: the heart and bookmark on a tile like and save it, keeping the photo it shows', async () => {
  await freshContext(GRID);
  await logIn('111');
  feeds111();
  await page.goto(`${ORIGIN}/?variant=following`);
  await settled(() => page.evaluate(() => document.querySelectorAll('#sinsta-surface .sf-tile').length));
  const likes = [];
  await page.route('**/api/graphql*', (route) => {
    const form = new URLSearchParams(route.request().postData() || '');
    const on = { '27182485238052618': true, '27345296031770102': false }[form.get('doc_id')];
    if (on === undefined) return route.fallback();
    likes.push([on, JSON.parse(form.get('variables')).input.media_id]);
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: { done: { status: 'ok' } } }) });
  });
  const tile = '.sf-tile[href="/p/Ccarol1/"]';
  const pk = await page.$eval(tile, (t) => t.dataset.pk);
  const heart = `${tile} [data-act="like"]`;
  // A tap's click where the buttons are (the overlay shows on hover only)
  // opens the post. (A click of a tap's type: the tests have no touch.)
  const press = (type) => page.$eval(heart, (b, pointerType) => b.dispatchEvent(new PointerEvent('click', { bubbles: true, cancelable: true, button: 0, pointerType })), type);
  await page.mouse.move(0, 0);
  await press('touch');
  await page.waitForSelector('#sinsta-reel-player .sr-cuser');
  assert.deepEqual(likes, []);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  // A pen's too, while the overlay isn't showing.
  await press('pen');
  await page.waitForSelector('#sinsta-reel-player .sr-cuser');
  assert.deepEqual(likes, []);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });

  // A mouse press on it likes it however far the overlay has faded in (a
  // mouse can only reach it on hover): here not at all.
  await press('mouse');
  assert.deepEqual(await page.$eval(heart, (b) => [b.hasAttribute('data-on'), b.textContent, b.title]), [true, '13', 'Unlike (L)']);
  assert.equal(await page.$('#sinsta-reel-player'), null);

  const sent = async (calls, n) => {
    for (let i = 0; calls.length < n && i < 100; i++) await page.waitForTimeout(20);
  };
  await sent(likes, 1);
  await page.waitForTimeout(150); // (till it's answered, another press does nothing)

  // On the first photo of the carousel, then along to the heart: still the first.
  await page.hover(tile, { position: { x: 4, y: 4 } });
  await page.click(heart);
  assert.deepEqual(await page.$eval(heart, (b) => [b.hasAttribute('data-on'), b.textContent, b.title]), [false, '12', 'Like (L)']);
  assert.equal(await page.$eval(`${tile} .sf-track`, (t) => t.scrollLeft), 0);
  await sent(likes, 2);
  assert.deepEqual(likes, [[true, pk], [false, pk]]);

  // The bookmark saves it, and opens the collections above it, which stay
  // open as the pointer goes up to them over the photos (flipping them).
  await page.click(`${tile} [data-act="save"]`);
  await page.waitForSelector(`${tile} [data-act="save"][data-on]`);
  await page.waitForSelector('.sf-saveto');
  await sent(saveCalls, 1);
  assert.equal(saveCalls[0].kind, 'save');
  assert.equal(await page.$('#sinsta-reel-player'), null);
  const box = await page.$eval('.sf-saveto', (n) => { const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(box.x, box.y, { steps: 12 });
  await page.waitForTimeout(400);
  assert.ok(await page.$('.sf-saveto'));
});

test('Grid: tiles in columns; clicking one opens the player with the caption beside it', async () => {
  await open('following', GRID);
  const tiles = await settled(() => page.evaluate(() => document.querySelectorAll('#sinsta-surface .sf-col .sf-tile').length));
  assert.equal(tiles, 3);
  assert.equal(await page.evaluate(() => document.querySelectorAll('#sinsta-surface .sf-col').length), 3);
  await page.click('.sf-tile[href="/p/Calice1/"]');
  await page.waitForSelector('#sinsta-reel-player .sr-photo');
  assert.equal(await page.textContent('#sinsta-reel-player .sr-cuser'), 'alice');
  assert.match(await page.textContent('#sinsta-reel-player .sr-cap'), /first line/);
  // Down goes to the next post, a carousel: right goes through its photos.
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.querySelector('#sinsta-reel-player .sr-cuser').textContent === 'carol');
  assert.equal(await page.evaluate(() => document.querySelectorAll('#sinsta-reel-player .sr-dots i').length), 3);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => [...document.querySelectorAll('#sinsta-reel-player .sr-dots i')].findIndex((d) => d.classList.contains('sr-on')) === 1);
  // Opening a post counts as seeing it.
  const stored = await storedSeen();
  assert.ok(stored.Calice1 && stored.Ccarol1);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
});

test('Player: the next post\'s photo not in yet, it comes in over the last one\'s, which stays under it until it is', async () => {
  await freshContext(GRID);
  await logIn('111');
  accounts['111'].feeds.following = ['Ca', 'Cb', 'Cc'].map((c, i) => media(c, `u${i}`, { ago: 100 * (i + 1) }));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  // Every picture a real one; the posts' photos held back until let go,
  // but the one opened on.
  const gates = {};
  const gate = (f) => gates[f] || (gates[f] = (() => { let go; const p = new Promise((r) => { go = r; }); p.go = go; return p; })());
  const first = 'Ca-0.jpg';
  await page.route('**/test/pic/**', async (route) => {
    const f = route.request().url().split('/').pop();
    if (f !== first && /^C/.test(f)) await gate(f);
    route.fulfill({ contentType: 'image/png', body: png });
  });
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('.sf-tile');
  const tracks = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-reel-player .sr-track')]
    .map((t) => (t.classList.contains('sr-leaving') ? 'leaving ' : '') + t.querySelector('img').getAttribute('src').split('/').pop()));
  await page.click('.sf-tile[href="/p/Ca/"]');
  await page.waitForFunction(() => document.querySelector('#sinsta-reel-player .sr-photo')?.complete);
  assert.deepEqual(await tracks(), [first]);
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-reel-player .sr-track').length === 2);
  const [, b] = await tracks();
  await page.waitForTimeout(300);
  assert.deepEqual(await tracks(), [`leaving ${first}`, b]);
  // On again before it's in: the first photo still shows, until the third's is in.
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction((b) => document.querySelector('#sinsta-reel-player .sr-track:not(.sr-leaving) img').getAttribute('src').split('/').pop() !== b, b);
  const [, c] = await tracks();
  assert.deepEqual(await tracks(), [`leaving ${first}`, c]);
  gate(b).go();
  await page.waitForTimeout(300);
  assert.deepEqual(await tracks(), [`leaving ${first}`, c]);
  gate(c).go();
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-reel-player .sr-track').length === 1);
  assert.deepEqual(await tracks(), [c]);
});

test('Player: a post opens, and the next comes on, at once in the picture its tile has, the full-size photo coming in over it', async () => {
  await freshContext(GRID);
  await logIn('111');
  // Each photo in two sizes: the tiles load the smaller; the full-size ones
  // are held back until let go.
  accounts['111'].feeds.following = ['Ca', 'Cb', 'Cc'].map((c, i) => {
    const m = media(c, `u${i}`, { ago: 100 * (i + 1) });
    m.image_versions2.candidates.push({ width: 640, height: 800, url: `${ORIGIN}/test/pic/${c}-0-s.jpg` });
    return m;
  });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const gates = {};
  const gate = (f) => gates[f] || (gates[f] = (() => { let go; const p = new Promise((r) => { go = r; }); p.go = go; return p; })());
  await page.route('**/test/pic/**', async (route) => {
    const f = route.request().url().split('/').pop();
    if (/^C\w-0\.jpg$/.test(f)) await gate(f);
    route.fulfill({ contentType: 'image/png', body: png });
  });
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForFunction(() => [...document.querySelectorAll('.sf-cell img')].length === 3
    && [...document.querySelectorAll('.sf-cell img')].every((i) => i.complete && i.naturalWidth));
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('.sf-cell img')].every((i) => i.currentSrc.endsWith('-0-s.jpg'))));
  // What the stage's current post shows: [its picture in, which file].
  const stage = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-reel-player .sr-track')].map((t) => {
    const sub = t.querySelector('.sr-standin');
    const photo = t.querySelector('.sr-photo');
    const shown = photo.complete && photo.naturalWidth ? photo : sub;
    return `${t.classList.contains('sr-leaving') ? 'leaving ' : ''}${shown && shown.complete ? shown.getAttribute('src').split('/').pop() : 'nothing'}`;
  }));
  await page.click('.sf-tile[href="/p/Ca/"]');
  await page.waitForSelector('#sinsta-reel-player .sr-track');
  assert.deepEqual(await stage(), ['Ca-0-s.jpg']);
  gate('Ca-0.jpg').go();
  await page.waitForFunction(() => !document.querySelector('#sinsta-reel-player .sr-standin'));
  assert.deepEqual(await stage(), ['Ca-0.jpg']);
  // On to the next: its tile's picture at once, the last post gone.
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.querySelector('#sinsta-reel-player .sr-cuser')?.textContent === 'u1'
    && !document.querySelector('#sinsta-reel-player .sr-leaving'), null, { timeout: 2000 });
  assert.deepEqual(await stage(), ['Cb-0-s.jpg']);
  gate('Cb-0.jpg').go();
  await page.waitForFunction(() => !document.querySelector('#sinsta-reel-player .sr-standin'));
  assert.deepEqual(await stage(), ['Cb-0.jpg']);
  gate('Cc-0.jpg').go();
  await page.keyboard.press('Escape');
});

// Three posts whose photos come in three sizes (at 3 columns, 427 px, the
// tiles load the 480s); `asked` lists the files asked for, and the 1080s
// wait for `hold()`'s promise, when set.
async function sizedGrid() {
  await freshContext(GRID);
  await logIn('111');
  accounts['111'].feeds.following = ['Ca', 'Cb', 'Cc'].map((c, i) => {
    const m = media(c, `u${i}`, { ago: 100 * (i + 1) });
    m.image_versions2.candidates = [1080, 480, 320].map((w) => ({ width: w, height: w * 1.25, url: `${ORIGIN}/test/pic/${c}-${w}.jpg` }));
    return m;
  });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const g = { asked: [], gate: null, hold() { let go; g.gate = new Promise((r) => { go = r; }); return go; } };
  await page.route('**/test/pic/**', async (route) => {
    const f = route.request().url().split('/').pop();
    g.asked.push(f);
    if (/-1080\.jpg$/.test(f)) await g.gate;
    route.fulfill({ contentType: 'image/png', body: png });
  });
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForFunction(() => [...document.querySelectorAll('.sf-cell img')].filter((i) => i.complete && i.naturalWidth).length === 3);
  return g;
}
// What each post's cell shows (its photo, else what is behind it), in any
// order (columns reorder them).
const cellsShow = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sf-cell')].map((c) => {
  const i = [...c.querySelectorAll('img')].reverse().find((x) => x.naturalWidth); // (a bigger size coming: not complete, still shown)
  return i ? i.currentSrc.split('/').pop() : 'nothing';
}).sort());
const colsAre = (n) => page.waitForFunction((n) => document.querySelectorAll('#sinsta-surface .sf-col').length === n, n);
const SMALL = ['Ca-480.jpg', 'Cb-480.jpg', 'Cc-480.jpg'];
const BIG = ['Ca-1080.jpg', 'Cb-1080.jpg', 'Cc-1080.jpg'];

test('Grid: more or fewer columns keep each picture showing: as is where sharp enough, else until the new size is in', async () => {
  const g = await sizedGrid();
  assert.deepEqual(await cellsShow(), SMALL);
  // More columns: smaller tiles, the 480s sharp enough. Nothing is asked for.
  g.asked.length = 0;
  await page.keyboard.press('+');
  await colsAre(4);
  assert.deepEqual(await cellsShow(), SMALL);
  await page.waitForTimeout(300);
  assert.deepEqual(g.asked, []);
  // Two columns (640 px), then one (624), before the 1080s are in: the
  // 480s show throughout.
  const go = g.hold();
  await page.keyboard.press('-');
  await page.keyboard.press('-');
  await colsAre(2);
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-behind').length === 3);
  assert.deepEqual(await cellsShow(), SMALL);
  await page.keyboard.press('-');
  await colsAre(1);
  assert.deepEqual(await cellsShow(), SMALL);
  go();
  // (One column: a tile loads its photo once scrolled to, lazily; the
  // picture behind stays until then.)
  const clear = (n) => page.waitForFunction((k) => !document.querySelectorAll('#sinsta-surface .sf-cell')[k].querySelector('.sf-behind'), n);
  await clear(0);
  await page.evaluate(() => document.getElementById('sinsta-surface').scrollTo(0, 1e6));
  await page.waitForFunction(() => !document.querySelector('#sinsta-surface .sf-behind'));
  assert.deepEqual(await cellsShow(), BIG);
});

test('From the grid to the list, whose posts are bigger, each picture shows until the sharper one is in', async () => {
  const g = await sizedGrid();
  const go = g.hold();
  await page.keyboard.press('g');
  await page.waitForFunction(() => document.querySelector('#sinsta-surface .sf-list .sf-behind'));
  assert.deepEqual(await cellsShow(), SMALL);
  go();
  await page.waitForFunction(() => !document.querySelector('#sinsta-surface .sf-post:first-child .sf-behind'));
  assert.equal((await cellsShow()).includes('Ca-1080.jpg'), true);
});

test('Grid: a window made wider sharpens pictures kept from a smaller size, which show until the bigger ones are in', async () => {
  const g = await sizedGrid();
  await page.keyboard.press('+');
  await colsAre(4); // the 480s, kept at their size
  const go = g.hold();
  await page.setViewportSize({ width: 2400, height: 900 }); // 4 columns of ~580 px
  while (g.asked.filter((f) => f.endsWith('-1080.jpg')).length < 3) await page.waitForTimeout(50);
  await page.waitForTimeout(200);
  assert.deepEqual(await cellsShow(), SMALL);
  go();
  assert.deepEqual(await settled(cellsShow), BIG);
});

test('The tab bar: the wordmark, chosen accounts, then Instagram\'s picks, then Settings, with List / Grid and Feedback', async () => {
  await open('following', LIST);
  await posts();
  const groups = await page.evaluate(() => [...document.querySelectorAll('#sinsta-bar .sinsta-controls > *')]
    .map((n) => n.matches('.sinsta-tabs') ? [...n.querySelectorAll('.sinsta-tab')].map((t) => t.textContent).join('+') : n.getAttribute('class')));
  assert.deepEqual(groups, ['sinsta-mark', 'Following+Favourites', 'sinsta-manage', 'sinsta-toggle', 'Algo+Explore+Reels', 'sinsta-gear']);
  assert.deepEqual(await inSettings(), { layout: true, feedback: true });
  // Algo and Explore, both Instagram's picks, each say why you might go to the other.
  const why = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#sinsta-bar .sinsta-tab')].map((t) => [t.textContent, t.title])));
  assert.match(why.Algo, /mostly recent and from smaller accounts\. They run out; Explore has more/);
  assert.match(why.Explore, /Popular posts .* often weeks old and from big accounts\. Different from Algo's, and it keeps going/);
  // Story names are hidden; the ring's tooltip keeps the name.
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.sinsta-name')).display), 'none');
  // Reels has left Instagram's menu; Home stays.
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('body > nav a')].map((a) => `${a.textContent}:${a.getClientRects().length > 0}`)
    .filter((t) => /^(Home|Reels):/.test(t))), ['Home:true', 'Reels:false']);
  // G switches to the grid.
  await page.keyboard.press('g');
  await page.waitForSelector('#sinsta-surface .sf-tile');
});

test('Settings: the gear opens them; tabs unticked there leave the bar, in every tab, and one always stays', async () => {
  await open('following', LIST);
  await posts();
  const bar = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-bar .sinsta-tabs:not([hidden])')]
    .map((g) => [...g.querySelectorAll('.sinsta-tab:not([hidden])')].map((t) => t.textContent).join('+')));
  const boxes = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-settings .sinsta-set-tabs label')]
    .map((l) => `${l.textContent}:${l.querySelector('input').checked ? 'on' : 'off'}${l.querySelector('input').disabled ? ' (stays)' : ''}`));
  const panelShows = () => page.evaluate(() => !!document.querySelector('#sinsta-settings')?.getClientRects().length);
  assert.equal(await panelShows(), false);
  await page.click('#sinsta-bar .sinsta-gear');
  assert.equal(await panelShows(), true);
  assert.deepEqual(await boxes(), ['Following:on', 'Favourites:on', 'Algo:on', 'Explore:on', 'Reels:on']);
  // Another Instagram tab hears of each change.
  const other = await newTab();
  await other.goto(`${ORIGIN}/?variant=following`);
  await other.waitForSelector('#sinsta-bar .sinsta-tab');
  for (const name of ['Algo', 'Reels']) await page.click(`#sinsta-settings label:has-text("${name}") input`);
  assert.deepEqual(await bar(), ['Following+Favourites', 'Explore']);
  await other.waitForFunction(() => document.querySelectorAll('#sinsta-bar .sinsta-tab:not([hidden])').length === 3);
  await other.close();
  for (const name of ['Following', 'Explore']) await page.click(`#sinsta-settings label:has-text("${name}") input`);
  assert.deepEqual(await bar(), ['Favourites']);
  assert.deepEqual(await boxes(), ['Following:off', 'Favourites:on (stays)', 'Algo:off', 'Explore:off', 'Reels:off']);
  // Escape closes the panel, as does a click beside it.
  await page.keyboard.press('Escape');
  assert.equal(await panelShows(), false);
  await page.click('#sinsta-bar .sinsta-gear');
  await page.mouse.click(5, 450);
  assert.equal(await panelShows(), false);
  // instagram.com, with Algo out of the bar and no view last time: its first tab.
  await page.evaluate(() => localStorage.setItem('sinsta-prefs', JSON.stringify({ hideSeen: true })));
  await page.goto(`${ORIGIN}/`);
  await page.waitForFunction(() => location.search === '?variant=favorites');
  assert.deepEqual(await bar(), ['Favourites']);
});

test('The tab bar stays on one line, giving up spacing, then labels, as the window narrows', async () => {
  await open('following', GRID);
  await page.waitForSelector('#sinsta-surface .sf-tile');
  const steps = [];
  for (const width of [1400, 1100, 900, 760]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    const got = await page.evaluate(() => {
      const bar = document.querySelector('#sinsta-bar');
      const controls = bar.querySelector('.sinsta-controls');
      const tops = [...controls.children].filter((c) => c.offsetParent).map((c) => Math.round(c.getBoundingClientRect().top + c.getBoundingClientRect().height / 2));
      return {
        oneLine: Math.max(...tops) - Math.min(...tops) <= 2,
        fits: controls.scrollWidth <= bar.clientWidth,
        step: ['sinsta-snug', 'sinsta-icons', 'sinsta-bare'].filter((c) => bar.classList.contains(c)).at(-1) || 'full',
        labels: [...bar.querySelectorAll('.sinsta-tab .sinsta-label')].filter((l) => l.offsetParent).map((l) => l.textContent),
      };
    });
    assert.ok(got.oneLine && got.fits, `${width}px: ${JSON.stringify(got)}`);
    steps.push(got.step);
    // The tab you're on keeps its label until there's no room for any.
    if (got.step === 'sinsta-icons') assert.deepEqual(got.labels, ['Following']);
  }
  // Wider windows never give up more than narrower ones.
  const order = ['full', 'sinsta-snug', 'sinsta-icons', 'sinsta-bare'];
  assert.deepEqual(steps.map((s) => order.indexOf(s)), [...steps.map((s) => order.indexOf(s))].sort((a, b) => a - b));
  assert.notEqual(steps[0], steps.at(-1), `steps: ${steps}`);
  await page.setViewportSize({ width: 1280, height: 900 });
});

test('Space on a focused button in the bar scrolls rather than pressing it; in the settings, it presses', async () => {
  await open('following', GRID);
  await settled(() => page.evaluate(() => document.querySelectorAll('.sf-tile').length));
  await page.focus('#sinsta-bar .sinsta-gear');
  await page.keyboard.press(' ');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-settings')?.getClientRects().length), false);
  await page.click('#sinsta-bar .sinsta-gear');
  await page.focus('#sinsta-settings .sf-step[title^="More"]');
  await page.keyboard.press(' ');
  await page.waitForTimeout(200);
  assert.equal(await page.textContent('#sinsta-settings .sf-count'), '4');
  // In the list too, where Space would move a post.
  const pressed = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-settings .sf-lay')].map((b) => b.getAttribute('aria-pressed')));
  await page.focus('#sinsta-settings .sf-lay[title^="List"]');
  await page.keyboard.press(' ');
  await page.waitForFunction(() => document.querySelector('#sinsta-surface .sf-list .sf-post'));
  await page.focus('#sinsta-settings .sf-lay[title^="Grid"]');
  await page.keyboard.press(' ');
  await page.waitForTimeout(200);
  assert.deepEqual(await pressed(), ['false', 'true']);
});

test('Caught up at the end of the feed: no going back to its start', async () => {
  const seen = { 'sinsta-seen': { Calice1: NOW - 86400, Ccarol1: NOW - 86400, Calice2: NOW - 86400 } };
  await open('following', { ...LIST, ...seen });
  const text = await settled(() => page.evaluate(() => document.querySelector('#sinsta-surface .sr-status')?.textContent || ''));
  assert.match(text, /that's as far back as this feed goes/);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sr-status button')].map((b) => b.textContent)),
    ["Show posts you've seen"]);
});

test('The story viewer\'s videos aren\'t silenced by the surface', async () => {
  await open('following', LIST);
  await posts();
  const muted = await page.evaluate(() => new Promise((resolve) => {
    const v = document.createElement('video');
    const box = document.createElement('div');
    box.id = 'sinsta-viewer';
    box.append(v);
    document.body.append(box);
    v.dispatchEvent(new Event('play'));
    setTimeout(() => resolve(v.muted), 50);
  }));
  assert.equal(muted, false);
});

test('Algo skips past the posts of accounts you follow to Instagram\'s suggestions', async () => {
  await freshContext(LIST);
  await logIn('111');
  feeds111();
  // Three pages of followed accounts before the first suggestion.
  accounts['111'].feeds.home = [
    ...Array.from({ length: 30 }, (_, i) => media(`Hf${i}`, 'alice')),
    suggested(media('Hs1', 'stranger', { following: false })),
  ];
  await page.goto(ORIGIN + '/');
  // While it looks, it offers Explore, which has more at once.
  await page.waitForFunction(() => /Explore has more from accounts you don't follow/.test(document.querySelector('#sinsta-surface .sr-status')?.textContent), null, { timeout: 8000 });
  assert.equal(await page.locator('#sinsta-surface .sr-status button:has-text("More in Explore")').count(), 1);
  // Paced: a page every 2.5 s, three of them before the suggestion.
  await page.waitForFunction(() => [...document.querySelectorAll('#sinsta-surface .sf-post .sf-user')].some((a) => a.textContent === 'stranger'), null, { timeout: 15000 });
  assert.deepEqual(await posts(), ['stranger']);
});

test('Saved in the menu fades its label in and out with Profile\'s', async () => {
  await open('following', LIST);
  await page.waitForSelector('[data-sinsta-saved] .label', { state: 'attached' });
  const style = () => page.evaluate(() => document.querySelector('[data-sinsta-saved] .label').getAttribute('style'));
  assert.equal(await style(), 'display: none; opacity: 0;');
  // Instagram animates the label's inline style as the sidebar widens.
  await page.evaluate(() => document.querySelector('nav a[href="/me/"] .label').setAttribute('style', 'opacity: 0.4;'));
  await page.waitForFunction(() => document.querySelector('[data-sinsta-saved] .label').getAttribute('style') === 'opacity: 0.4;');
  await page.evaluate(() => document.querySelector('nav a[href="/me/"] .label').setAttribute('style', 'opacity: 1;'));
  await page.waitForFunction(() => document.querySelector('[data-sinsta-saved] .label').getAttribute('style') === 'opacity: 1;');
  assert.equal(await page.textContent('[data-sinsta-saved] .label'), 'Saved');
});

test('The surface stays under Instagram\'s sidebar when the sidebar comes after it', async () => {
  await open('following', LIST);
  await posts();
  // Instagram's app: its own stacking context, with the sidebar in a fixed
  // layer above the page. Drawn after the surface went up (in <body>).
  await page.evaluate(() => {
    document.querySelector('#sinsta-surface').scrollTop = 40;
    const app = document.createElement('div');
    app.id = 'app';
    app.style.cssText = 'position: relative; z-index: 0';
    const layer = document.createElement('div');
    layer.style.cssText = 'position: fixed; z-index: 10; top: 0; left: 0; bottom: 0; width: 72px';
    document.body.prepend(app);
    app.append(layer);
    layer.append(document.querySelector('body > nav'));
  });
  await page.waitForFunction(() => document.querySelector('#sinsta-surface').parentElement.id === 'app', null, { timeout: 4000 });
});

test('Player: a video\'s seekbar and playback speed, the speed remembered', async () => {
  await open('following', GRID);
  await page.click('.sf-tile[href*="Calice2"]');
  const clock = page.locator('#sinsta-reel-player .sinsta-clock');
  await clock.filter({ hasText: '/ 0:04' }).waitFor();
  const speed = page.locator('#sinsta-reel-player .sinsta-speed');
  assert.equal(await speed.textContent(), '1×');
  await speed.click();
  assert.equal(await speed.textContent(), '1.5×');
  await page.keyboard.press('>');
  assert.equal(await speed.textContent(), '1.6×');
  assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem('sinsta-surface'))).speed, 1.6);
  const slider = page.locator('#sinsta-reel-player .sinsta-speed-slider');
  await speed.hover();
  const button = await speed.boundingBox();
  const track = await slider.boundingBox();
  assert.ok(Math.abs(track.x + track.width - button.x) < 1);
  assert.ok(Math.abs(track.y + track.height / 2 - button.y - button.height / 2) < 1);
  await page.mouse.move(track.x + track.width / 2, button.y + button.height / 2, { steps: 5 });
  assert.ok(await slider.isVisible());
  await slider.click({ position: { x: 4, y: 15 } });
  assert.equal(await speed.textContent(), '0.5×');
  await slider.press('ArrowRight');
  assert.equal(await speed.textContent(), '0.6×');
  await speed.click();
  assert.equal(await speed.textContent(), '1×');
  await speed.click();
  assert.equal(await speed.textContent(), '0.6×');
  await page.mouse.move(1, 1);
  await slider.waitFor({ state: 'hidden', timeout: 1000 });
  // Clicking the seekbar at three quarters seeks there, staying on the post.
  const box = await page.locator('#sinsta-reel-player .sinsta-seek').boundingBox();
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2);
  await clock.filter({ hasText: /^0:0[23] \/ 0:04$/ }).waitFor({ timeout: 1000 });
  assert.equal(await page.textContent('#sinsta-reel-player .sr-cuser'), 'alice');
  // A photo has neither.
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(() => document.querySelector('#sinsta-reel-player .sr-cuser').textContent === 'carol');
  assert.equal(await speed.isVisible(), false);
  assert.equal(await page.locator('#sinsta-reel-player .sinsta-seek').isVisible(), false);
});

test('Player: a photo post\'s song plays its part on a loop, with the sound controls; Space pauses it', async () => {
  // Media elements the page plays, whether or not they're in the document.
  await freshContext(GRID);
  await page.addInitScript(() => {
    window.__media = new Set();
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      window.__media.add(this);
      return play.call(this);
    };
  });
  await logIn('111');
  const tune = media('Ctune', 'alice', { ago: 100, song: 'Tune' });
  const quiet = media('Cquiet', 'carol', { ago: 200 });
  const clip = media('Cclip', 'dave', { ago: 300, video: true });
  accounts['111'].feeds.following = [tune, quiet, clip];
  await page.goto(`${ORIGIN}/?variant=following`);
  const audio = () => page.evaluate(() => [...window.__media].filter((m) => m.tagName === 'AUDIO')
    .map((a) => ({ src: a.getAttribute('src') || '', paused: a.paused, t: a.currentTime })));
  const label = page.locator('#sinsta-reel-player .sr-song');
  const volume = page.locator('#sinsta-reel-player .sr-volume');

  await page.click('.sf-tile[href*="Ctune"]');
  await label.filter({ hasText: '♪ Tune · Band' }).waitFor();
  assert.equal(await volume.isVisible(), true);
  // The part from 1s to 3s, round and round.
  await page.waitForTimeout(3000);
  const [a] = await audio();
  assert.match(a.src, /\/test\/aud\/Ctune\.m4a$/);
  assert.equal(a.paused, false);
  assert.ok(a.t >= 1 && a.t < 3.5, `at ${a.t}s`);
  await page.keyboard.press(' ');
  assert.equal((await audio())[0].paused, true);
  await page.keyboard.press(' ');
  await page.waitForFunction(() => [...window.__media].some((m) => m.tagName === 'AUDIO' && !m.paused));

  // A post without one: the song stops; no sound controls on a photo.
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.querySelector('#sinsta-reel-player .sr-cuser').textContent === 'carol');
  assert.deepEqual((await audio()).map((x) => x.paused), [true]);
  await page.waitForTimeout(300);
  assert.equal(await label.isVisible(), false);
  assert.equal(await volume.isVisible(), false);
  // Only photo posts are looked up; a video's sound has its song in it.
  assert.deepEqual(songLookups.sort(), [tune.pk, quiet.pk].sort());
});

test('Player: switching above 1× can turn on sound without linking the controls both ways', async () => {
  await freshContext({ ...GRID, 'sinsta-settings': { unmuteOnSpeedUp: true, autoRemute: true } });
  await logIn('111');
  accounts['111'].feeds.following = [media('Cone', 'alice', { video: true })];
  await page.addInitScript(openShadows);
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.click('.sf-tile[href*="Cone"]');
  const speed = page.locator('#sinsta-reel-player .sinsta-speed');
  const muted = () => page.locator('#sinsta-reel-player .sr-video').evaluate(host => host.shadowRoot.firstChild.muted);
  assert.equal(await muted(), true);
  await speed.click();
  assert.equal(await muted(), false);
  await speed.click();
  assert.equal(await speed.textContent(), '1×');
  assert.equal(await muted(), false);
  await page.keyboard.press('m');
  await page.keyboard.press('m');
  assert.equal(await speed.textContent(), '1×');
});

test('Player: reset speed for each post keeps the shortcut and leaves sound alone', async () => {
  await freshContext({ ...GRID, 'sinsta-settings': { resetSpeed: true } });
  await logIn('111');
  accounts['111'].feeds.following = [
    media('Cone', 'alice', { ago: 100, video: true }),
    media('Ctwo', 'carol', { ago: 200, video: true }),
  ];
  await page.addInitScript(openShadows);
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.click('.sf-tile[href*="Cone"]');
  const speed = page.locator('#sinsta-reel-player .sinsta-speed');
  const video = page.locator('#sinsta-reel-player .sr-video');
  await speed.click();
  await page.keyboard.press('>');
  assert.equal(await speed.textContent(), '1.6×');
  assert.equal(await video.evaluate(host => host.shadowRoot.firstChild.muted), false);
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.querySelector('#sinsta-reel-player .sr-cuser').textContent === 'carol');
  assert.equal(await speed.textContent(), '1×');
  assert.equal(await video.evaluate(host => host.shadowRoot.firstChild.playbackRate), 1);
  assert.equal(await video.evaluate(host => host.shadowRoot.firstChild.muted), false);
  await speed.click();
  assert.equal(await speed.textContent(), '1.6×');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sinsta-surface')).speed), 1);
});

test('Player: with Mute again for each post on, unmuting lasts only for the post on screen', async () => {
  await freshContext({ ...GRID, 'sinsta-settings': { autoRemute: true } });
  await logIn('111');
  accounts['111'].feeds.following = [
    media('Cone', 'alice', { ago: 100, video: true }),
    media('Ctwo', 'carol', { ago: 200, video: true }),
    media('Csong', 'dave', { ago: 300, song: 'Tune' }),
  ];
  await page.addInitScript(openShadows);
  await page.addInitScript(() => {
    window.__media = new Set();
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      window.__media.add(this);
      return play.call(this);
    };
  });
  await page.goto(`${ORIGIN}/?variant=following`);
  const muted = () => page.evaluate(() => {
    const host = document.querySelector('#sinsta-reel-player .sr-video');
    return host ? host.shadowRoot.firstChild.muted : null;
  });
  const songMuted = () => page.evaluate(() => {
    const a = [...window.__media].findLast((m) => m.tagName === 'AUDIO');
    return a ? a.muted : null;
  });
  const savedMuted = () => page.evaluate(() => JSON.parse(localStorage.getItem('sinsta-surface')).muted);
  const open = async (code) => {
    await page.click(`.sf-tile[href*="${code}"]`);
    await page.waitForSelector('#sinsta-reel-player .sr-video');
  };
  await open('Cone');
  assert.equal(await muted(), true, 'starts muted with the setting on');
  await page.keyboard.press('m');
  assert.equal(await muted(), false);
  // The next post starts muted again.
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.querySelector('#sinsta-reel-player .sr-cuser').textContent === 'carol');
  assert.equal(await muted(), true);
  await page.keyboard.press('m');
  assert.equal(await muted(), false);
  // A photo post's song starts muted too.
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.querySelector('#sinsta-reel-player .sr-cuser').textContent === 'dave');
  await page.waitForFunction(() => [...window.__media].some((m) => m.tagName === 'AUDIO' && !m.paused));
  assert.equal(await songMuted(), true);
  await page.keyboard.press('m');
  assert.equal(await songMuted(), false);
  // Closing the player returns to muted browsing too.
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  assert.equal(await savedMuted(), true);
  await open('Cone');
  assert.equal(await muted(), true);
  // With the setting off, unmuting carries on to the next post as before.
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  await page.click('#sinsta-bar .sinsta-gear');
  await page.click('#sinsta-settings input[name=autoRemute]');
  await page.keyboard.press('Escape');
  await open('Cone');
  await page.keyboard.press('m');
  assert.equal(await muted(), false);
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.querySelector('#sinsta-reel-player .sr-cuser').textContent === 'carol');
  assert.equal(await muted(), false);
});

test('Carousels: the dots are on a dark pill; on the narrowest tile, twenty shrink to fit in it', async () => {
  const pill = (sel) => page.evaluate((s) => {
    const d = document.querySelector(s);
    const r = d.getBoundingClientRect();
    const box = d.parentElement.getBoundingClientRect();
    const dots = [...d.children].map((i) => i.getBoundingClientRect());
    return {
      dark: /^rgba\(0, 0, 0, 0\.[4-9]/.test(getComputedStyle(d).backgroundColor),
      centred: Math.abs((r.left + r.right) / 2 - (box.left + box.right) / 2) < 1,
      inTile: r.left >= box.left && r.right <= box.right,
      inPill: dots.every((i) => i.left >= r.left && i.right <= r.right && i.top >= r.top && i.bottom <= r.bottom),
      apart: dots.every((i, k) => !k || i.left - dots[k - 1].right > 1),
      size: dots[0].width,
      round: dots.every((i) => Math.abs(i.width - i.height) < 0.1),
      oneLit: [...d.children].map((i) => getComputedStyle(i).backgroundColor).filter((c) => c === 'rgb(255, 255, 255)').length === 1,
    };
  }, sel);
  const fine = { dark: true, centred: true, inTile: true, inPill: true, apart: true, round: true, oneLit: true };
  await freshContext({ 'sinsta-surface': { layout: 'grid', cols: { following: 8 } } });
  await logIn('111');
  accounts['111'].feeds.following = [media('Cmany', 'alice', { slides: 20 }), media('Cfew', 'carol', { ago: 4000, slides: 3 })];
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('.sf-tile[href="/p/Cfew/"] .sf-dots');
  const { size: many, ...manyRest } = await pill('.sf-tile[href="/p/Cmany/"] .sf-dots');
  assert.deepEqual(manyRest, fine);
  assert.ok(many > 2 && many < 6, `shrunk, to ${many}px`);
  const { size: few, ...fewRest } = await pill('.sf-tile[href="/p/Cfew/"] .sf-dots');
  assert.deepEqual(fewRest, fine);
  assert.ok(Math.abs(few - 6) < 0.1, `${few}px`);
  await page.click('.sf-tile[href="/p/Cmany/"]');
  await page.waitForSelector('#sinsta-reel-player .sr-dots i');
  const { size, ...rest } = await pill('#sinsta-reel-player .sr-dots');
  assert.deepEqual(rest, fine);
  assert.ok(Math.abs(size - 6) < 0.1, `${size}px`);
});

test('Carousels: a long caption stays clear of the dots, in the list and the player', async () => {
  const long = Array.from({ length: 80 }, (_, i) => `line ${i}`).join('\n');
  const feed = () => [media('Cphotos', 'alice', { slides: 3, caption: long }), media('Cvideos', 'carol', { ago: 4000, slides: 3, video: true, caption: long })];
  await freshContext(LIST);
  await logIn('111');
  accounts['111'].feeds.following = feed();
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.hover('.sf-post:has(.sf-dots)');
  // What scrolls is clipped at the foot's padding box, above its border.
  const list = await page.evaluate(() => {
    const post = document.querySelector('.sf-post:has(.sf-dots)');
    const foot = post.querySelector('.sf-foot');
    return { clip: foot.getBoundingClientRect().top + foot.clientTop + foot.clientHeight, pill: post.querySelector('.sf-dots').getBoundingClientRect().top, scrolls: foot.scrollHeight > foot.clientHeight };
  });
  assert.ok(list.scrolls && list.clip <= list.pill, JSON.stringify(list));

  await freshContext(GRID);
  await logIn('111');
  accounts['111'].feeds.following = feed();
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.click('.sf-tile[href="/p/Cphotos/"]');
  await page.waitForSelector('#sinsta-reel-player .sr-dots i');
  await page.keyboard.press('c'); // closes the comments: the caption goes over the photo
  for (const [user, video] of [['alice', false], ['carol', true]]) {
    if (video) await page.keyboard.press('ArrowDown');
    await page.waitForFunction((u) => document.querySelector('#sinsta-reel-player .sr-user').textContent === u, user);
    await page.waitForSelector('#sinsta-reel-player .sr-caption');
    const at = await page.evaluate(() => {
      const box = (s) => document.querySelector(`#sinsta-reel-player ${s}`).getBoundingClientRect();
      const seek = box('.sinsta-seekrow');
      return { caption: box('.sr-caption').bottom, top: box('.sr-dots').top, bottom: box('.sr-dots').bottom, seek: seek.height ? seek.top : null };
    });
    assert.equal(at.seek !== null, video);
    assert.ok(at.caption <= at.top && (!video || at.bottom <= at.seek), `${user}: ${JSON.stringify(at)}`);
  }
});

test('Carousels: dots along the bottom without hovering; a sideways swipe scrolls through the photos', async () => {
  const src = (sel) => page.evaluate((s) => document.querySelector(s).currentSrc || document.querySelector(s).src, sel);
  const at = (sel) => page.evaluate((s) => [...document.querySelectorAll(s)].findIndex((d) => d.classList.contains('sf-on')), sel);
  for (const [storage, node] of [[GRID, '.sf-tile[href="/p/Ccarol1/"]'], [LIST, '.sf-post:has(.sf-dots)']]) {
    await open('following', storage);
    await page.waitForSelector(`${node} .sf-dots`);
    const dots = await page.evaluate((s) => {
      const n = document.querySelector(s);
      const d = n.querySelector('.sf-dots');
      const box = n.getBoundingClientRect();
      const r = d.getBoundingClientRect();
      return { count: d.children.length, opacity: getComputedStyle(d).opacity, nearBottom: box.bottom - r.bottom < 20 && r.top > box.top + box.height / 2 };
    }, node);
    assert.deepEqual(dots, { count: 3, opacity: '1', nearBottom: true });
    // Native scrolling, coming to rest on the nearest photo: a long swipe
    // carries on past several, a short one goes on to the next past halfway.
    const width = await page.evaluate((s) => document.querySelector(`${s} .sf-track`).clientWidth, node);
    const rest = (i) => page.waitForFunction(([s, i]) => {
      const t = document.querySelector(`${s} .sf-track`);
      return t.scrollLeft === i * t.clientWidth && (document.querySelector(s).dataset.slide || '0') === String(i);
    }, [node, i]);
    await page.hover(node, { position: { x: 5, y: 100 } }); // over its first photo
    await rest(0);
    await page.mouse.wheel(width * 1.6, 0);
    await rest(2);
    await page.waitForTimeout(300);
    await page.mouse.wheel(-width * 0.6, 0);
    await rest(1);
    assert.equal(await at(`${node} .sf-dots i`), 1);
    assert.match(await src(`${node} .sf-cell:nth-child(2) img`), /Ccarol1-1\.jpg/);
    // Clicking it opens the player on that photo.
    await page.click(node);
    await page.waitForSelector('#sinsta-reel-player .sr-photo');
    assert.equal(await page.textContent('#sinsta-reel-player .sr-cuser'), 'carol');
    await page.waitForFunction(() => {
      const t = document.querySelector('#sinsta-reel-player .sr-track');
      return t.scrollLeft === t.clientWidth;
    });
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('#sinsta-reel-player .sr-dots i')].findIndex((d) => d.classList.contains('sr-on'))), 1);
  }
});

test('Carousels: a swipe over the name or caption scrolls the photos under them, which they stay over', async () => {
  for (const [storage, node, spots] of [[LIST, '.sf-post:has(.sf-dots)', ['.sf-time', '.sf-cap']], [GRID, '.sf-tile[href="/p/Ccarol1/"]', ['.sf-tcap']]]) {
    await freshContext(storage);
    await logIn('111');
    // A caption long enough to scroll in the list.
    accounts['111'].feeds.following = [media('Ccarol1', 'carol', { ago: 300, slides: 3, caption: 'a line\n'.repeat(60) })];
    await page.goto(`${ORIGIN}/?variant=following`);
    await page.waitForSelector(`${node} .sf-dots`);
    const rest = (i) => page.waitForFunction(([s, i]) => {
      const t = document.querySelector(`${s} .sf-track`);
      return t.scrollLeft === i * t.clientWidth && (document.querySelector(s).dataset.slide || '0') === String(i);
    }, [node, i], { timeout: 5000 });
    const width = await page.evaluate((s) => document.querySelector(`${s} .sf-track`).clientWidth, node);
    for (const spot of spots) {
      const at = () => page.evaluate(([s, p]) => {
        const r = document.querySelector(`${s} ${p}`).getBoundingClientRect();
        return [r.left, r.top, r.width];
      }, [node, spot]);
      await page.hover(node, { position: { x: 5, y: 60 } });
      const was = await at();
      await page.mouse.move(was[0] + 4, was[1] + 4);
      await rest(0);
      await page.mouse.wheel(width * 1.6, 0);
      await rest(2);
      assert.deepEqual(await at(), was, spot);
      await page.waitForTimeout(300);
      await page.mouse.wheel(-width * 1.6, 0);
      await rest(0);
      await page.waitForTimeout(300);
    }
    // Nor do they widen the track, where they don't fit a narrow tile.
    assert.equal(await page.evaluate((s) => {
      const t = document.querySelector(`${s} .sf-track`);
      t.querySelector('.sf-over').firstChild.style.minWidth = '200%';
      const wide = t.scrollWidth - 3 * t.clientWidth;
      t.querySelector('.sf-over').firstChild.style.minWidth = '';
      return wide;
    }, node), 0);
    if (storage !== LIST) continue;
    // Up and down still scrolls a long caption (once Firefox lets go of the
    // track: a mouse wheel stays with what it last scrolled for 1.5 s).
    await page.waitForTimeout(1700);
    await page.hover(`${node} .sf-foot`);
    await page.mouse.wheel(0, 100);
    await page.waitForFunction((s) => document.querySelector(`${s} .sf-foot`).scrollTop > 50, node, { timeout: 5000 });
  }
});

test('Player: in a carousel, clicking goes through its photos as in the story viewer', async () => {
  await open('following', GRID);
  await page.click('.sf-tile[href="/p/Ccarol1/"]', { position: { x: 5, y: 100 } }); // on its first photo
  await page.waitForSelector('#sinsta-reel-player .sr-photo');
  const at = (i) => page.waitForFunction((i) => {
    const t = document.querySelector('#sinsta-reel-player .sr-track');
    return Math.abs(t.scrollLeft - i * t.clientWidth) < 1
      && [...document.querySelectorAll('#sinsta-reel-player .sr-dots i')].findIndex((d) => d.classList.contains('sr-on')) === i;
  }, i);
  const box = await page.locator('#sinsta-reel-player .sr-stage').boundingBox();
  const click = async (x) => {
    await page.mouse.click(box.x + box.width * x, box.y + box.height / 2);
    await page.waitForTimeout(500);
  };
  await click(0.8);
  await at(1);
  await click(0.8);
  await click(0.8); // the last photo: stays
  await at(2);
  await click(0.1);
  await at(1);
  // A sideways swipe scrolls it natively; up and down still moves between posts.
  await page.mouse.wheel(box.width * 0.6, 0);
  await at(2);
  await page.waitForTimeout(300);
  await page.mouse.wheel(0, 60);
  await page.waitForFunction(() => document.querySelector('#sinsta-reel-player .sr-cuser').textContent === 'alice');
});

test('Player: a pinch (a wheel with Ctrl) is left to zoom the page, not taken as moving between posts', async () => {
  await open('following', GRID);
  await page.click('.sf-tile[href="/p/Calice1/"]');
  await page.waitForSelector('#sinsta-reel-player .sr-photo');
  const who = () => page.evaluate(() => document.querySelector('#sinsta-reel-player .sr-cuser').textContent);
  const first = await who();
  const prevented = await page.evaluate(() => {
    const stage = document.querySelector('#sinsta-reel-player .sr-stage');
    let out = false;
    for (let i = 0; i < 10; i++) {
      const e = new WheelEvent('wheel', { deltaY: 40, ctrlKey: true, bubbles: true, cancelable: true });
      stage.dispatchEvent(e);
      out ||= e.defaultPrevented;
    }
    return out;
  });
  assert.equal(prevented, false);
  await page.waitForTimeout(500);
  assert.equal(await who(), first);
});

test('Player: pinch-zoomed in, two-finger scrolling pans the page rather than moving between posts or photos', async () => {
  await open('following', GRID);
  await page.click('.sf-tile[href="/p/Ccarol1/"]');
  await page.waitForSelector('#sinsta-reel-player .sr-photo');
  const who = () => page.evaluate(() => document.querySelector('#sinsta-reel-player .sr-cuser').textContent);
  const first = await who();
  // Playwright can't pinch: stand in for a zoomed visual viewport.
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, 'scale', { configurable: true, get: () => 2 });
    visualViewport.dispatchEvent(new Event('resize'));
  });
  const prevented = await page.evaluate(() => {
    const stage = document.querySelector('#sinsta-reel-player .sr-stage');
    let out = false;
    for (const [dx, dy] of [[0, 40], [0, -40], [40, 0]]) {
      for (let i = 0; i < 5; i++) {
        const e = new WheelEvent('wheel', { deltaX: dx, deltaY: dy, deltaMode: 0, bubbles: true, cancelable: true });
        stage.dispatchEvent(e);
        out ||= e.defaultPrevented;
      }
    }
    return out;
  });
  assert.equal(prevented, false);
  await page.waitForTimeout(500);
  assert.equal(await who(), first);
  // The photos don't scroll under a sideways swipe, and nothing holds a
  // scroll back from the page (overscroll-behavior: contain stops a pan).
  const styles = () => page.evaluate(() => {
    const track = getComputedStyle(document.querySelector('#sinsta-reel-player .sr-track'));
    return [track.overflowX, track.overscrollBehaviorX, getComputedStyle(document.querySelector('#sinsta-surface')).overscrollBehaviorY];
  });
  assert.deepEqual(await styles(), ['hidden', 'auto', 'auto']);
  // Back at 1:1, as before.
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, 'scale', { configurable: true, get: () => 1 });
    visualViewport.dispatchEvent(new Event('resize'));
  });
  assert.deepEqual(await styles(), ['auto', 'contain', 'contain']);
});

test('List: clicking a post opens the player; each post links to itself', async () => {
  await open('following', LIST);
  await posts();
  assert.equal(await page.getAttribute('.sf-post .sf-side a.sf-act', 'href'), '/p/Calice1/');
  await page.click('.sf-post[data-pk] .sf-media');
  await page.waitForSelector('#sinsta-reel-player .sr-photo');
  assert.equal(await page.textContent('#sinsta-reel-player .sr-cuser'), 'alice');
  assert.equal(await page.getAttribute('#sinsta-reel-player a.sr-act', 'href'), '/p/Calice1/');
});

test('Player: only Command on Mac or Control elsewhere scrubs an open carousel', async () => {
  await freshContext(GRID);
  await logIn('111');
  feeds111();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGNoIBEwjGoY1TB8NQAAJYSAEGy7FvQAAAAASUVORK5CYII=', 'base64');
  await page.route('**/test/pic/**', (route) => route.fulfill({ contentType: 'image/png', body: png }));
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.click('.sf-tile[href="/p/Ccarol1/"]', { position: { x: 10, y: 100 } });
  const track = page.locator('#sinsta-reel-player .sr-track');
  const box = await track.boundingBox();
  const move = (x) => page.mouse.move(box.x + x * box.width, box.y + box.height / 2);
  const at = (i) => page.waitForFunction((i) => {
    const t = document.querySelector('#sinsta-reel-player .sr-track');
    return t.scrollLeft === i * t.clientWidth && document.querySelectorAll('.sr-dots i')[i]?.classList.contains('sr-on');
  }, i, { timeout: 3000 });
  const mac = await page.evaluate(() => navigator.platform.startsWith('Mac'));
  const key = mac ? 'Meta' : 'Control';
  const other = mac ? 'Control' : 'Meta';
  await at(0);
  await move(0.9);
  await page.keyboard.down(other);
  await move(0.5);
  await page.keyboard.up(other);
  await page.waitForTimeout(250);
  assert.equal(await track.evaluate((t) => t.scrollLeft), 0);
  // Hold the last photo back. Letting go of the key cancels that move.
  await track.evaluate((t) => {
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function () {
      if (this.parentNode !== t.lastChild) return decode.call(this);
      return new Promise((resolve) => {
        window.releasePhoto = () => {
          HTMLImageElement.prototype.decode = decode;
          resolve();
        };
      });
    };
  });
  await page.keyboard.down(key);
  await move(0.9);
  await page.waitForFunction(() => window.releasePhoto != null, null, { timeout: 3000 });
  assert.equal(await track.evaluate((t) => t.scrollLeft), 0);
  await page.keyboard.up(key);
  await page.evaluate(() => window.releasePhoto());
  await page.waitForTimeout(250);
  assert.equal(await track.evaluate((t) => t.scrollLeft), 0);
  await move(0.1);
  await page.keyboard.down(key);
  await move(0.9);
  await at(2);
  await move(0.5);
  await at(1);
  await page.keyboard.up(key);
  await move(0.1);
  await page.waitForTimeout(250);
  await at(1);
  // Press Right from the first slide before scrollend updates playback.
  await track.evaluate((t) => {
    t.addEventListener('scroll', () => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      window.arrowSent = true;
    }, { once: true });
  });
  await page.keyboard.down(key);
  await move(0.15);
  await page.waitForFunction(() => window.arrowSent, null, { timeout: 3000 });
  await page.keyboard.up(key);
  await at(1);
});

test('Player: a carousel that comes to rest after the player closed does nothing', async () => {
  await open('following', GRID);
  await page.click('.sf-tile[href="/p/Ccarol1/"]');
  await page.waitForFunction(() => {
    const t = document.querySelector('#sinsta-reel-player .sr-track');
    return t && t.clientWidth > 0 && t.scrollWidth >= 3 * t.clientWidth;
  });
  // Step to its next photo, and close the player before it settles.
  await page.evaluate(() => {
    const t = document.querySelector('#sinsta-reel-player .sr-track');
    window.__scrolled = new Promise((r) => t.addEventListener('scroll', r, { once: true }));
  });
  await page.keyboard.press('ArrowRight');
  await page.evaluate(async () => {
    await Promise.race([window.__scrolled, new Promise((_, no) => setTimeout(() => no(new Error('the photos never scrolled')), 2000))]);
    document.querySelector('#sinsta-reel-player').dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  await page.waitForTimeout(500); // past the carousel's settle time (a page error fails the test)
});

test('Grid: moving the pointer across a carousel flips through it; leaving puts it back', async () => {
  {
    const node = '.sf-tile[href="/p/Ccarol1/"]';
    await open('following', GRID);
    await page.waitForSelector(`${node} .sf-dots`);
    await page.locator(node).scrollIntoViewIfNeeded();
    const box = await page.locator(node).boundingBox();
    const at = (i) => page.waitForFunction(([s, i]) => {
      const t = document.querySelector(`${s} .sf-track`);
      return Math.round(t.scrollLeft / t.clientWidth) === i && document.querySelector(s).dataset.slide === String(i);
    }, [node, i]);
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.9, y, { steps: 3 });
    await at(2);
    await page.mouse.move(box.x + box.width * 0.5, y, { steps: 3 });
    await at(1);
    await page.mouse.move(box.x - 40, y, { steps: 3 });
    await at(0);
    // Clicking opens the player on the one it shows.
    await page.mouse.move(box.x + box.width * 0.9, y, { steps: 3 });
    await at(2);
    await page.mouse.click(box.x + box.width * 0.9, y);
    await page.waitForFunction(() => {
      const t = document.querySelector('#sinsta-reel-player .sr-track');
      return t && Math.round(t.scrollLeft / t.clientWidth) === 2;
    });
    assert.equal(await page.textContent('#sinsta-reel-player .sr-cuser'), 'carol');
  }
  // Not in the list.
  await open('following', LIST);
  const node = '.sf-post:has(.sf-dots)';
  await page.waitForSelector(`${node} .sf-dots`);
  await page.locator(node).scrollIntoViewIfNeeded();
  const box = await page.locator(node).boundingBox();
  await page.mouse.move(box.x + box.width * 0.9, box.y + box.height / 2, { steps: 3 });
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate((s) => document.querySelector(`${s} .sf-track`).scrollLeft, node), 0);
});

test('Grid: scrubbing straight to a distant photo decodes only that photo, even after the track scrolls', async () => {
  await freshContext(GRID);
  await logIn('111');
  accounts['111'].explore = [media('Long', 'alice', { following: false, slides: 12 })];
  await page.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode;
    window.__decoded = new Set();
    HTMLImageElement.prototype.decode = function () {
      if (this.closest('.sf-tile')) window.__decoded.add(this.src);
      return decode.call(this);
    };
  });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGNoIBEwjGoY1TB8NQAAJYSAEGy7FvQAAAAASUVORK5CYII=', 'base64');
  await page.route('**/test/pic/**', (route) => route.fulfill({ contentType: 'image/png', body: png }));
  await page.goto(ORIGIN + '/explore/');
  await page.waitForFunction(() => [...document.querySelectorAll('.sf-tile .sf-cell img')].filter((i) => i.complete && i.naturalWidth).length === 12);
  const box = await page.locator('.sf-tile').boundingBox();
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height / 2);
  await page.waitForFunction(() => {
    const t = document.querySelector('.sf-tile .sf-track');
    return Math.round(t.scrollLeft / t.clientWidth) === 6 && document.querySelector('.sf-dots').children[6].classList.contains('sf-on');
  });
  assert.deepEqual(await page.evaluate(() => [...window.__decoded]), [ORIGIN + '/test/pic/Long-6.jpg']);
});

test('Grid: a carousel tile has all its photos ready before it is hovered', async () => {
  await open('following', GRID);
  await page.waitForFunction(() => {
    const cells = [...document.querySelectorAll('.sf-tile[href="/p/Ccarol1/"] .sf-cell')];
    return cells.length === 3 && cells.every((c) => c.querySelector('img'));
  });
});

// ---- Explore ---------------------------------------------------------------

async function openExplore(storage = GRID) {
  await freshContext(storage);
  await logIn('111');
  accounts['111'].explore = [
    media('Ea', 'ann', { following: false }),
    media('Eb', 'bob', { following: false, video: true }),
    { ad: media('Ead', 'brand', { following: false }) },
    media('Ec', 'cat', { following: false, slides: 3 }),
    ...Array.from({ length: 14 }, (_, i) => media(`Ex${i}`, `user${i}`, { following: false })),
  ];
  await page.goto(`${ORIGIN}/explore/`);
}

const tiles = () => settled(() => page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sf-tile')]
  .map((a) => a.getAttribute('href'))));

test('Explore: its grid in the same tiles as Home, without Instagram\'s search box', async () => {
  await openExplore({ 'sinsta-surface': { layout: 'grid', cols: { explore: 1 } }, 'sinsta-prefs': { lastView: 'following' } });
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-tile').length >= 5, null, { timeout: 10000 });
  const got = await tiles();
  assert.ok(got.length >= 5, `tiles: ${got}`);
  assert.deepEqual(got.slice(0, 5), ['/p/Ea/', '/reel/Eb/', '/p/Ec/', '/p/Ex0/', '/p/Ex1/']);
  assert.ok(!got.includes('/p/Ead/'), 'no ads');
  // Neither Instagram's search box (that's Search) nor its grid shows.
  const box = await page.evaluate(() => ({
    box: getComputedStyle(document.querySelector('main input')).visibility,
    native: getComputedStyle(document.querySelector('main .results')).visibility,
  }));
  assert.deepEqual(box, { box: 'hidden', native: 'hidden' });
  // The tabs, Explore's current, with Hide seen and the layout controls.
  const bar = await page.evaluate(() => ({
    tabs: [...document.querySelectorAll('#sinsta-surface .sinsta-tab')].filter((t) => t.offsetParent).length,
    toggle: !!document.querySelector('#sinsta-surface .sinsta-toggle').offsetParent,
  }));
  assert.deepEqual(bar, { tabs: 5, toggle: true });
  assert.equal((await inSettings()).layout, true);
  assert.equal(await page.getAttribute('#sinsta-surface .sinsta-tab[aria-current="page"]', 'data-view'), 'explore');
  // More loads as you scroll (with the wheel: the reader moving), paced.
  await page.mouse.move(640, 450);
  for (let i = 0; i < 12 && await page.evaluate(() => document.querySelectorAll('#sinsta-surface .sf-tile').length) < 17; i++) {
    await page.mouse.wheel(0, 3000);
    await page.waitForTimeout(1000);
  }
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-tile').length >= 17, null, { timeout: 10000 });
  // Visiting Explore leaves the Home view to reopen as it was.
  const prefs = await page.evaluate(() => new Promise((r) => setTimeout(() => r(JSON.parse(localStorage.getItem('sinsta-prefs'))), 300)));
  assert.equal(prefs.lastView, 'following');
});

test('Explore: Hide seen leaves out posts seen before this visit', async () => {
  await openExplore({ ...GRID, 'sinsta-seen': { Ea: NOW - 86400 } });
  const got = await tiles();
  assert.ok(!got.includes('/p/Ea/'));
  await page.waitForFunction(() => document.querySelector('.sinsta-toggle .sinsta-count').textContent === '1');
});

test('Search, in Instagram\'s menu, is its search box alone: no Explore grid, ours or Instagram\'s', async () => {
  await open('following', GRID);
  await posts();
  accounts['111'].explore = [media('Ea', 'ann', { following: false })];
  const exploreCalls = () => requestLog.filter((r) => r.path.startsWith('/api/v1/discover/')).length;
  await page.evaluate(() => document.querySelector('body > nav a[href="/explore/"]').click());
  await page.waitForURL(`${ORIGIN}/explore/`);
  // The box, with the cursor in it: Instagram's recent searches show.
  await page.waitForFunction(() => document.activeElement === document.querySelector('main input'));
  await page.waitForFunction(() => /Recent/.test(document.querySelector('main .results').textContent));
  const state = () => page.evaluate(() => ({
    surface: document.documentElement.hasAttribute('data-sinsta-surface'),
    box: getComputedStyle(document.querySelector('main input')).visibility,
    below: getComputedStyle(document.querySelector('main .results')).visibility,
  }));
  assert.deepEqual(await state(), { surface: false, box: 'visible', below: 'visible' });
  await page.keyboard.type('cats');
  assert.equal(await page.inputValue('main input'), 'cats');
  // Back: Instagram's grid returns under the box, hidden.
  await page.click('main [role="button"]');
  await page.locator('main input').blur();
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-sinsta-search'));
  assert.deepEqual(await state(), { surface: false, box: 'visible', below: 'hidden' });
  assert.equal(exploreCalls(), 0);
  // A reload stays on Search.
  await page.reload();
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-sinsta-search'));
  assert.equal(exploreCalls(), 0);
});

test('Search, from the menu as Instagram changes the page in place, puts the cursor in its box', async () => {
  await open('following', GRID);
  await posts();
  const exploreMain = await page.evaluate(async () => (await (await fetch('/explore/')).text()).match(/<main>[\s\S]*<\/main>/)[0]);
  // Instagram's router: the address, then its page, with the surface still up.
  await page.evaluate((h) => {
    const a = document.querySelector('body > nav a[href="/explore/"]');
    a.addEventListener('click', (e) => {
      e.preventDefault();
      history.pushState({}, '', '/explore/');
      document.querySelector('main').outerHTML = h;
    });
    a.click();
  }, exploreMain);
  await page.waitForFunction(() => document.activeElement === document.querySelector('main input'), null, { timeout: 3000 });
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-sinsta-surface')), false);
});

test('Explore, from the tab bar, is the grid again after Search', async () => {
  await open('following', GRID);
  await posts();
  accounts['111'].explore = Array.from({ length: 8 }, (_, i) => media(`Ex${i}`, `user${i}`, { following: false }));
  await page.evaluate(() => document.querySelector('body > nav a[href="/explore/"]').click());
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-sinsta-search') || document.activeElement === document.querySelector('main input'));
  await page.goto(`${ORIGIN}/?variant=following`);
  await posts();
  await page.click('#sinsta-bar .sinsta-tab[data-view="explore"]');
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-tile').length >= 6, null, { timeout: 10000 });
  assert.deepEqual(await page.evaluate(() => ({ path: location.pathname, search: document.documentElement.hasAttribute('data-sinsta-search') })),
    { path: '/explore/', search: false });
});

test('Explore falls back to Instagram\'s page on a 404 or unreadable tiles', async () => {
  for (const explore of [null, [{}]]) {
    await freshContext(GRID);
    await logIn('111');
    accounts['111'].explore = explore;
    await page.goto(`${ORIGIN}/explore/`);
    await page.waitForFunction(() => document.documentElement.hasAttribute('data-sinsta-surface'));
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-sinsta-surface')
      && getComputedStyle(document.querySelector('main .results')).visibility === 'visible', null, { timeout: 8000 });
  }
});

// ---- Profiles ----------------------------------------------------------------

async function openProfile(storage = GRID, path = '/alice/') {
  await freshContext(storage);
  await logIn('111');
  accounts['111'].posts = {
    alice: [
      media('Pa1', 'alice', { video: true }),
      media('Pa2', 'alice', { slides: 3 }),
      ...Array.from({ length: 22 }, (_, i) => media(`Pa${i + 3}`, 'alice')),
    ],
  };
  await page.goto(ORIGIN + path);
}

test('Profile: its posts in the same tiles, in the page under its header and tabs', async () => {
  await openProfile();
  const got = await tiles();
  assert.equal(got[0], '/reel/Pa1/');
  assert.ok(got.includes('/p/Pa2/') && got.includes('/p/Pa3/'));
  const layout = await page.evaluate(() => {
    const surface = document.querySelector('#sinsta-surface');
    return {
      inline: surface.classList.contains('sf-inline') && getComputedStyle(surface).position,
      afterTabs: document.querySelector('.tabs').getBoundingClientRect().bottom <= surface.getBoundingClientRect().top + 1,
      header: getComputedStyle(document.querySelector('main header')).visibility,
      native: getComputedStyle(document.querySelector('main .grid')).display,
      covered: document.documentElement.hasAttribute('data-sinsta-surface'),
      tabs: [...surface.querySelectorAll('.sinsta-tab')].filter((n) => n.offsetParent).length,
      toggle: !!surface.querySelector('.sinsta-toggle').offsetParent,
    };
  });
  assert.deepEqual(layout, { inline: 'static', afterTabs: true, header: 'visible', native: 'none', covered: false, tabs: 0, toggle: true });
  assert.equal((await inSettings()).layout, true);
  // The page scrolls, and more posts load as it does.
  await page.mouse.move(640, 600);
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 800);
  await page.waitForFunction(() => window.scrollY > 0 && document.querySelectorAll('#sinsta-surface .sf-tile').length === 24);
  // Clicking a tile opens the player.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click('#sinsta-surface .sf-tile[href="/p/Pa2/"]');
  await page.waitForSelector('#sinsta-reel-player');
});

test('Profile card: a grid already loaded isn\'t asked for again, while the card\'s latest posts are in it', async () => {
  const GRID_DOC = '39818828461098125';
  const CARD_DOC = '28949219061332276';
  const count = (doc) => queryLog.filter((q) => q.doc === doc).length;
  const hoverName = async () => {
    await page.hover('#sinsta-surface .sf-post');
    await page.hover('#sinsta-surface .sf-post .sf-user');
    await page.waitForSelector('.sinsta-card');
  };
  for (const [latest, asksAgain] of [[['Pa1', 'Pa2', 'Pa3'], false], [['Pnew', 'Pa1', 'Pa2'], true]]) {
    await openProfile(LIST);
    // The stand-in's card takes its latest posts from the feeds.
    accounts['111'].feeds = { following: latest.map((c) => media(c, 'alice')) };
    await page.waitForSelector('#sinsta-surface .sf-post .sf-user');
    const grids = count(GRID_DOC);
    await hoverName();
    await page.waitForFunction(() => document.querySelectorAll('.sinsta-card-posts a').length === 9);
    assert.equal(count(CARD_DOC), 1, latest[0]);
    assert.equal(count(GRID_DOC) - grids, asksAgain ? 1 : 0, latest[0]);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.sinsta-card-posts a')].map((a) => a.getAttribute('href'))),
      Array.from({ length: 9 }, (_, i) => `/p/Pa${i + 1}/`), latest[0]);
  }
});

test('Your profile shows seen posts without dimming, ticks or Hide seen', async () => {
  await freshContext({ ...GRID, 'sinsta-seen': { Pa2: NOW - 86400 } });
  accounts['1'] = { ...accounts['111'], posts: { alice: [media('Pa2', 'alice'), media('Pa3', 'alice')] } };
  await logIn('1');
  await page.goto(ORIGIN + '/alice/');
  assert.ok((await tiles()).includes('/p/Pa2/'));
  assert.equal(await page.locator('.sf-tile.sf-seen, .sf-tile .sf-mark').count(), 0);
  await page.waitForSelector('#sinsta-surface .sinsta-toggle', { state: 'attached' });
  assert.equal(await page.isVisible('#sinsta-surface .sinsta-toggle'), false);
});

test('Your cached profile loses its ticks when the same posts confirm the account', async () => {
  await freshContext(GRID);
  accounts['1'] = { ...accounts['111'], posts: { alice: [media('Pa1', 'alice')] } };
  await logIn('1');
  await page.goto(ORIGIN + '/alice/');
  await page.waitForFunction(() => localStorage.getItem('sinsta-stored:1'));
  // The stand-in's menu links to /me/, so only the response identifies Alice.
  let release;
  accounts['1'].postsGate = new Promise((r) => { release = r; });
  await page.reload();
  await page.waitForSelector('.sf-tile');
  release();
  await page.waitForSelector('#sinsta-bar[data-view="settings"]');
  await page.waitForFunction(() => document.querySelector('.sf-tile') && !document.querySelector('.sf-tile .sf-mark'));
});

test('Profile: Hide seen leaves out posts seen before this visit; off, they show dimmed', async () => {
  await openProfile({ ...GRID, 'sinsta-seen': { Pa2: NOW - 86400 } });
  assert.ok(!(await tiles()).includes('/p/Pa2/'));
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-surface .sinsta-toggle').offsetParent), true);
  await page.waitForFunction(() => document.querySelector('.sinsta-toggle .sinsta-count').textContent === '1');
  await page.click('#sinsta-surface .sinsta-toggle');
  await page.waitForFunction(() => document.querySelector('.sf-tile[href="/p/Pa2/"].sf-seen .sf-mark[data-on]'));
});

test('Profile: the grid reaches out of Instagram\'s column to the room beside the sidebar', async () => {
  await openProfile();
  await tiles();
  await page.evaluate(() => { document.querySelector('main .profile').style.cssText = 'width: 500px; margin: 0 auto'; });
  await page.setViewportSize({ width: 1300, height: 900 }); // and measure again
  await page.waitForFunction(() => {
    const r = document.querySelector('#sinsta-surface').getBoundingClientRect();
    return r.width > 1000 && Math.abs(r.right - document.documentElement.clientWidth) <= 1;
  });
});
test('Profile: the grid keeps its place while the sidebar narrows after a hover, and takes a sidebar wide for good', async () => {
  await openProfile();
  await tiles();
  // Instagram's sidebar, fixed on the left, narrow but for its icons.
  await page.addStyleTag({ content: 'body > nav { position: fixed; top: 0; bottom: 0; left: 0; width: 72px; overflow: hidden; z-index: 10 } body > nav svg { display: block; width: 24px; height: 24px; margin-left: 24px }' });
  const nudge = () => page.evaluate(() => document.body.append(document.createElement('i')));
  const left = () => page.evaluate(() => Math.round(document.querySelector('#sinsta-surface').getBoundingClientRect().left));
  await page.waitForTimeout(1100);
  await nudge();
  await page.waitForFunction(() => Math.round(document.querySelector('#sinsta-surface').getBoundingClientRect().left) === 72);
  await page.waitForTimeout(1100);
  // The pointer has just left it: it's still wide when the page changes,
  // and narrows a moment later.
  await page.evaluate(() => { document.querySelector('body > nav').style.width = '238px'; });
  await nudge();
  await page.waitForTimeout(100);
  await page.evaluate(() => { document.querySelector('body > nav').style.width = ''; });
  await nudge();
  for (let i = 0; i < 8; i++) {
    assert.equal(await left(), 72);
    await page.waitForTimeout(100);
  }
  // Wide for good (Instagram's labelled sidebar): the grid makes room.
  await page.waitForTimeout(1100);
  await page.evaluate(() => { document.querySelector('body > nav').style.width = '238px'; });
  await nudge();
  await page.waitForFunction(() => Math.round(document.querySelector('#sinsta-surface').getBoundingClientRect().left) === 238, null, { timeout: 3000 });
});

test('The surface follows the sidebar\'s last steps narrowing, measured a little wide as it went', async () => {
  await open('following', GRID);
  await tiles();
  await page.addStyleTag({ content: 'body > nav { position: fixed; top: 0; bottom: 0; left: 0; width: 72px; overflow: hidden; z-index: 10 } body > nav svg { display: block; width: 24px; height: 24px; margin-left: 24px }' });
  const nudge = () => page.evaluate(() => document.body.append(document.createElement('i')));
  const at = (x) => page.waitForFunction((want) => Math.round(document.querySelector('#sinsta-surface').getBoundingClientRect().left) === want, x, { timeout: 3000 });
  await page.waitForTimeout(1100);
  await nudge();
  await at(72);
  await page.waitForTimeout(1100);
  // Measured as it narrows, a few pixels from the end, and again a moment
  // later before it has moved on; then nothing changes in the page.
  await page.evaluate(() => { document.querySelector('body > nav').style.width = '77px'; });
  await nudge();
  await at(77);
  await page.waitForTimeout(100);
  await nudge();
  await page.waitForTimeout(50);
  await page.evaluate(() => { document.querySelector('body > nav').style.width = ''; });
  await at(72);
});

test('Profile, then straight to Home as Instagram swaps the page: the surface is beside the sidebar again', async () => {
  await freshContext(GRID);
  await logIn('111');
  feeds111();
  accounts['111'].posts = { alice: [media('Pa1', 'alice'), media('Pa2', 'alice')] };
  await page.goto(`${ORIGIN}/?variant=following`);
  await tiles();
  const homeMain = await page.evaluate(() => document.querySelector('main').outerHTML);
  const nav = (path, html) => page.evaluate(([p, h]) => {
    history.pushState({}, '', p);
    document.querySelector('main').outerHTML = h;
  }, [path, html]);
  const profileMain = await page.evaluate(async () => (await (await fetch('/alice/')).text()).match(/<main>[\s\S]*<\/main>/)[0]
    .replace('class="profile"', 'class="profile" style="width: 500px; margin: 0 auto"'));
  await nav('/alice/', profileMain);
  // Reaching out of the narrow column moves the box left of it.
  await page.waitForFunction(() => {
    const s = document.querySelector('main #sinsta-surface.sf-inline');
    return s && s.querySelector('.sf-tile') && parseFloat(s.style.marginLeft || getComputedStyle(s).marginLeft) < 0;
  });
  await nav('/?variant=following', homeMain);
  await page.waitForFunction(() => document.documentElement.hasAttribute('data-sinsta-surface'));
  const box = await page.evaluate(() => {
    const s = document.querySelector('#sinsta-surface');
    const r = s.getBoundingClientRect();
    return { left: Math.round(r.left), sidebar: parseFloat(s.style.getPropertyValue('--sr-left')), right: Math.round(r.right), page: document.documentElement.clientWidth };
  });
  assert.equal(box.left, box.sidebar);
  assert.ok(Math.abs(box.right - box.page) <= 1, `right ${box.right} vs ${box.page}`);
});

test('Profile: tabs whose posts can\'t be loaded stay Instagram\'s own', async () => {
  await openProfile(GRID, '/alice/reels/'); // (no reels to be had)
  await page.waitForFunction(() => !document.querySelector('#sinsta-surface') && getComputedStyle(document.querySelector('main .grid')).display === 'block', null, { timeout: 8000 });
  await freshContext(GRID);
  await logIn('111');
  await page.goto(`${ORIGIN}/carol/`);
  await page.waitForFunction(() => !document.querySelector('#sinsta-surface') && getComputedStyle(document.querySelector('main .grid')).display === 'block', null, { timeout: 8000 });
});

test('Profile and back to Home, within the page: the grid moves between the page and the surface', async () => {
  await freshContext(LIST);
  await logIn('111');
  feeds111();
  accounts['111'].posts = { alice: [media('Pa1', 'alice'), media('Pa2', 'alice')] };
  await page.goto(`${ORIGIN}/?variant=following`);
  assert.deepEqual(await posts(), ['alice', 'carol', 'alice']);
  const homeMain = await page.evaluate(() => document.querySelector('main').outerHTML);
  // As Instagram's router does: a new address, a new page in main.
  const nav = (path, html) => page.evaluate(([p, h]) => {
    history.pushState({}, '', p);
    document.querySelector('main').outerHTML = h;
  }, [path, html]);
  const profileMain = await page.evaluate(async () => (await (await fetch('/alice/')).text()).match(/<main>[\s\S]*<\/main>/)[0]);
  await nav('/alice/', profileMain);
  await page.waitForFunction(() => document.querySelector('main #sinsta-surface.sf-inline .sf-post'));
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-sinsta-surface')), false);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('main')).visibility), 'visible');
  // Instagram's next page takes the grid away with the profile's.
  await nav('/direct/inbox/', '<main><div>messages</div></main>');
  await page.waitForFunction(() => !Sinsta.surface.active());
  await nav('/alice/', profileMain);
  await page.waitForFunction(() => document.querySelector('main #sinsta-surface.sf-inline .sf-post'));
  await nav('/?variant=following', homeMain);
  assert.deepEqual(await posts(), ['alice', 'carol', 'alice']);
  const back = await page.evaluate(() => ({
    surface: document.documentElement.hasAttribute('data-sinsta-surface'),
    inline: document.querySelector('#sinsta-surface').classList.contains('sf-inline'),
    inMain: !!document.querySelector('main #sinsta-surface'),
    tabs: [...document.querySelectorAll('#sinsta-surface .sinsta-tab')].filter((t) => t.offsetParent).length,
  }));
  assert.deepEqual(back, { surface: true, inline: false, inMain: false, tabs: 5 });
});

// A stand-in for Instagram's router: on popstate, the page for the address
// goes into main. It counts the popstates it hears.
async function router(paths) {
  await page.evaluate(async (ps) => {
    const pages = { [location.pathname]: document.querySelector('main').outerHTML };
    for (const p of ps) pages[p] = (await (await fetch(p)).text()).match(/<main>[\s\S]*<\/main>/)[0];
    window.__igPops = [];
    addEventListener('popstate', () => {
      window.__igPops.push(location.pathname + location.search);
      if (pages[location.pathname]) document.querySelector('main').outerHTML = pages[location.pathname];
    });
  }, paths);
}
const where = () => page.evaluate(() => location.pathname + location.search);
const playing = (user) => page.waitForFunction((u) => document.querySelector('#sinsta-reel-player .sr-cuser')?.textContent === u, user);
const closed = () => page.waitForSelector('#sinsta-reel-player', { state: 'detached' });

test('Player: each post has its own address, and Back and Forward go through them without Instagram hearing', async () => {
  await open('following', GRID);
  await settled(() => page.evaluate(() => document.querySelectorAll('#sinsta-surface .sf-tile').length));
  await router([]);
  await page.click('.sf-tile[href="/p/Calice1/"]');
  await playing('alice');
  assert.equal(await where(), '/p/Calice1/');
  await page.keyboard.press('ArrowDown');
  await playing('carol');
  assert.equal(await where(), '/p/Ccarol1/');
  await page.evaluate(() => history.back());
  await playing('alice');
  assert.equal(await where(), '/p/Calice1/');
  await page.evaluate(() => history.forward());
  await playing('carol');
  // Closing is a step of its own, onto the feed's address: Back reopens
  // the post it closed on, and goes on through the posts to the feed.
  await page.keyboard.press('Escape');
  await closed();
  assert.equal(await where(), '/?variant=following');
  await page.evaluate(() => history.back());
  await playing('carol');
  assert.equal(await where(), '/p/Ccarol1/');
  await page.evaluate(() => history.forward());
  await closed();
  await page.evaluate(() => history.go(-2));
  await playing('alice');
  await page.evaluate(() => history.back());
  await closed();
  assert.equal(await where(), '/?variant=following');
  assert.deepEqual(await page.evaluate(() => window.__igPops), []);
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-sinsta-surface')), true);
});

test('Player: Back from a profile opened from it reopens the post over the feed', async () => {
  await open('following', GRID);
  await settled(() => page.evaluate(() => document.querySelectorAll('#sinsta-surface .sf-tile').length));
  await router(['/alice/']);
  await page.click('.sf-tile[href="/p/Calice1/"]');
  await playing('alice');
  await page.click('#sinsta-reel-player .sr-cuser');
  await closed();
  await page.waitForFunction(() => document.querySelector('main .profile'));
  assert.equal(await where(), '/alice/');
  await page.evaluate(() => history.back());
  await playing('alice');
  assert.equal(await where(), '/p/Calice1/');
  assert.equal(await page.evaluate(() => !!document.querySelector('main .profile')), false);
  // Instagram heard the way there and, as Back from it, the way to the feed.
  assert.deepEqual(await page.evaluate(() => window.__igPops), ['/alice/', '/?variant=following']);
  await page.keyboard.press('Escape');
  await closed();
  await page.waitForFunction(() => location.pathname + location.search === '/?variant=following');
});

// Instagram's router as on a page it has to load: the address at once, its
// page (`pages[path]`, else the page it had) `ms` later, unless it has gone
// on meanwhile. Each page says which it is (data-page).
async function slowRouter(pages, ms = 300) {
  await page.evaluate(([ps, wait]) => {
    const main = document.querySelector('main');
    main.dataset.page = location.pathname;
    ps[location.pathname] = main.outerHTML;
    let going = 0;
    const show = () => {
      const mine = ++going;
      const p = location.pathname;
      setTimeout(() => {
        if (mine !== going || !ps[p]) return;
        document.querySelector('main').outerHTML = ps[p].replace(/^<main(?![^>]*data-page)/, `<main data-page="${p}"`);
      }, wait);
    };
    window.__igVisit = (p) => {
      history.pushState({}, '', p);
      show();
    };
    addEventListener('popstate', show);
  }, [pages, ms]);
}
const igPage = () => page.evaluate(() => document.querySelector('main').dataset.page);
const MESSAGES = { '/direct/inbox/': '<main><div>messages</div></main>' };

test('Player: Instagram going to another page closes it at once, before Instagram\'s page changes; the address stays where Instagram went', async () => {
  await open('following', GRID);
  await settled(() => page.evaluate(() => document.querySelectorAll('#sinsta-surface .sf-tile').length));
  await slowRouter(MESSAGES);
  await page.click('.sf-tile[href="/p/Calice1/"]');
  await playing('alice');
  // (Else closing it, before Instagram's page changes, would put the
  // feed's address back.)
  const stillOpen = await page.evaluate(() => {
    window.__igVisit('/direct/inbox/');
    return !!document.querySelector('#sinsta-reel-player');
  });
  assert.equal(stillOpen, false);
  await page.waitForTimeout(600);
  assert.equal(await where(), '/direct/inbox/');
  assert.equal(await igPage(), '/direct/inbox/');
});

test('Player: Back onto a post just after Instagram went on to another page takes Instagram back to the post\'s page', async () => {
  await open('following', GRID);
  await settled(() => page.evaluate(() => document.querySelectorAll('#sinsta-surface .sf-tile').length));
  await slowRouter(MESSAGES);
  await page.click('.sf-tile[href="/p/Calice1/"]');
  await playing('alice');
  await page.keyboard.press('Escape');
  await closed();
  // Back twice, before Instagram's page has changed: onto the post.
  await page.evaluate(() => {
    window.__igVisit('/direct/inbox/');
    history.go(-2);
  });
  await playing('alice');
  await page.waitForTimeout(600);
  assert.equal(await where(), '/p/Calice1/');
  assert.equal(await igPage(), '/');
  await page.evaluate(() => history.back());
  await closed();
  await page.waitForTimeout(600);
  assert.equal(await where(), '/?variant=following');
  assert.equal(await igPage(), '/');
});

// ---- The tab's title ---------------------------------------------------------

const titled = (t) => page.waitForFunction((want) => document.title === want, t, { timeout: 5000 });

test('Title: repeated spaces in a caption do not keep triggering the title observer', async () => {
  await freshContext(GRID);
  await logIn('111');
  accounts['111'].feeds.favorites = [media('Cspaces', 'fav_of_a', { caption: 'one  two\t  three\u00a0four' })];
  await page.goto(ORIGIN + '/?variant=favorites');
  await titled('Favourites • Instagram');
  await page.evaluate(() => {
    window.titleWrites = 0;
    new MutationObserver(() => window.titleWrites++).observe(document.querySelector('title'),
      { childList: true, characterData: true, subtree: true });
  });
  await page.click('.sf-tile[href="/p/Cspaces/"]');
  await playing('fav_of_a');
  assert.equal(await page.evaluate(() => window.titleWrites), 1);
  assert.equal(await page.title(), 'fav_of_a: one two three\u00a0four • Instagram');
  await page.keyboard.press('Escape');
  await titled('Favourites • Instagram');
});

test('Title: the view, then the post in the player, over Instagram\'s "Instagram" each time it sets it', async () => {
  await open('following', GRID);
  await titled('Following • Instagram');
  await page.evaluate(() => { document.title = 'Instagram'; });
  await titled('Following • Instagram');
  await settled(() => page.evaluate(() => document.querySelectorAll('#sinsta-surface .sf-tile').length));
  await page.click('.sf-tile[href="/p/Calice1/"]');
  await playing('alice');
  await titled('alice: first line • Instagram');
  await page.keyboard.press('ArrowDown');
  await playing('carol');
  await titled("carol's post • Instagram");
  await page.keyboard.press('Escape');
  await closed();
  await titled('Following • Instagram');
  await page.click('#sinsta-bar a[href="/?variant=favorites"]');
  await titled('Favourites • Instagram');
});

test('Title: a search says its query; a profile keeps Instagram\'s name for it after Instagram drops it; the player goes over it', async () => {
  await openSearch('#sunset');
  await titled('#sunset • Instagram');
  await openProfile();
  await page.waitForSelector('.sf-tile[href="/p/Pa2/"]');
  await titled('alice (@alice) • Instagram photos and videos');
  // Instagram soon says just "Instagram" again: its title for the profile stays.
  await page.evaluate(() => { document.title = 'Instagram'; });
  await titled('alice (@alice) • Instagram photos and videos');
  await page.click('.sf-tile[href="/p/Pa2/"]');
  await playing('alice');
  await titled("alice's post • Instagram");
  await page.keyboard.press('Escape');
  await closed();
  await titled('alice (@alice) • Instagram photos and videos');
});

// ---- A post's own page -----------------------------------------------------

async function openPost(path, storage = LIST) {
  await freshContext(storage);
  await logIn('111');
  feeds111();
  await page.goto(`${ORIGIN}${path}`);
}

test('A link to a post opens it in the player, in place of its page; closing goes to its author', async () => {
  // (The player's address is the post's own, without its author's name.)
  for (const [path, user, at = path] of [['/p/Calice1/', 'alice'], ['/carol/p/Ccarol1/', 'carol', '/p/Ccarol1/'], ['/reel/Calice2/', 'alice']]) {
    await openPost(path, GRID);
    await playing(user);
    assert.equal(await where(), at, path);
    // The player took over Instagram's entry: none was added.
    assert.equal(await page.evaluate(() => history.length), 1, path);
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('main')).visibility), 'hidden', path);
  }
  // Closing goes on to the author's profile, not a page with the post
  // alone; Back from there reopens it.
  await page.keyboard.press('Escape');
  await closed();
  await page.waitForFunction(() => location.pathname === '/alice/');
  await page.waitForFunction(() => !document.querySelector('#sinsta-surface .sf-post')); // (emptied a frame later)
  await page.evaluate(() => history.back());
  await playing('alice');
  assert.equal(await where(), '/reel/Calice2/');
});

test('Closing a post onto its author: Instagram\'s page doesn\'t show while the profile comes, then ours does', async () => {
  await openPost('/p/Calice1/', GRID);
  accounts['111'].posts = { alice: [media('Pa1', 'alice'), media('Pa2', 'alice')] };
  await playing('alice');
  // Instagram's router, as on a profile it hasn't cached: the page it was
  // on stays a moment, then a blank, then the profile with its grid.
  await page.evaluate(async () => {
    const profile = (await (await fetch('/alice/')).text()).match(/<main>[\s\S]*<\/main>/)[0];
    addEventListener('popstate', () => {
      if (location.pathname !== '/alice/') return;
      setTimeout(() => { document.querySelector('main').outerHTML = '<main><div></div></main>'; }, 300);
      setTimeout(() => { document.querySelector('main').outerHTML = profile; }, 600);
    });
    // Every frame: is Instagram's page in sight, is our grid in it?
    window.__frames = [];
    const loop = () => {
      const main = document.querySelector('main');
      window.__frames.push({ theirs: !!main && getComputedStyle(main).visibility !== 'hidden', ours: !!document.querySelector('main #sinsta-surface') });
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  await page.keyboard.press('Escape');
  await closed();
  await page.waitForFunction(() => location.pathname === '/alice/');
  await page.waitForSelector('main #sinsta-surface .sf-tile');
  await page.waitForTimeout(100);
  const frames = await page.evaluate(() => window.__frames);
  const first = frames.findIndex((f) => f.ours);
  assert.ok(first > 0);
  assert.deepEqual(frames.slice(0, first).filter((f) => f.theirs), []);
  assert.ok(frames.slice(first).every((f) => f.theirs && f.ours));
});

test('Closing a post onto its author in List: Instagram\'s page doesn\'t show while the profile comes, then the list does', async () => {
  await openPost('/p/Calice1/', LIST);
  accounts['111'].posts = { alice: [media('Pa1', 'alice'), media('Pa2', 'alice')] };
  await playing('alice');
  await page.evaluate(async () => {
    const profile = (await (await fetch('/alice/')).text()).match(/<main>[\s\S]*<\/main>/)[0];
    addEventListener('popstate', () => {
      if (location.pathname !== '/alice/') return;
      setTimeout(() => { document.querySelector('main').outerHTML = '<main><div></div></main>'; }, 300);
      setTimeout(() => { document.querySelector('main').outerHTML = profile; }, 600);
    });
    window.__frames = [];
    const loop = () => {
      const main = document.querySelector('main');
      const at = location.pathname === '/alice/';
      window.__frames.push({
        at,
        theirs: !!main && getComputedStyle(main).visibility !== 'hidden',
        ours: !!document.querySelector('main #sinsta-surface.sf-inline .sf-post a[href="/p/Pa1/"]'),
      });
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  await page.keyboard.press('Escape');
  await closed();
  await page.waitForFunction(() => location.pathname === '/alice/');
  await page.waitForSelector('main #sinsta-surface.sf-inline .sf-post a[href="/p/Pa1/"]');
  await page.waitForTimeout(100);
  const frames = (await page.evaluate(() => window.__frames)).filter((f) => f.at);
  const first = frames.findIndex((f) => f.ours);
  assert.ok(first > 0);
  assert.deepEqual(frames.slice(0, first).filter((f) => f.theirs), []);
  assert.ok(frames.slice(first).every((f) => f.theirs && f.ours));
});

test('A post linked from another page: closing the player, or Back, goes back there', async () => {
  await open('following', LIST);
  await posts();
  await router(['/p/Ccarol1/']);
  const follow = () => page.evaluate(() => {
    history.pushState({}, '', '/p/Ccarol1/');
    document.querySelector('main').outerHTML = '<main><div class="ig-post"></div></main>';
  });
  await follow();
  await playing('carol');
  assert.equal(await where(), '/p/Ccarol1/');
  await page.keyboard.press('Escape');
  await closed();
  await page.waitForFunction(() => location.pathname + location.search === '/?variant=following');
  assert.deepEqual(await posts(), ['alice', 'carol', 'alice']);
  await follow();
  await playing('carol');
  await page.evaluate(() => history.back());
  await closed();
  assert.equal(await where(), '/?variant=following');
  assert.deepEqual(await posts(), ['alice', 'carol', 'alice']);
});

test('A post opened from the chat box over the page: closing the player, or Back, goes back to that page, not to the one before', async () => {
  await freshContext(GRID);
  await logIn('111');
  feeds111();
  await page.goto(`${ORIGIN}/direct/inbox/`);
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('#sinsta-surface .sf-tile');
  for (const [how, close] of [['Escape', () => page.keyboard.press('Escape')], ['Back', () => page.evaluate(() => history.back())]]) {
    await openFromChat('/p/Ccarol1/');
    await playing('carol');
    await close();
    await page.waitForFunction(() => location.pathname !== '/p/Ccarol1/');
    await page.waitForTimeout(500);
    assert.equal(await where(), '/?variant=following', how);
    assert.deepEqual(await page.evaluate(() => [!!document.querySelector('#sinsta-reel-player'), !!document.querySelector('.ig-chat-post'), !!document.querySelector('#sinsta-surface .sf-tile')]), [false, false, true], how);
  }
  // Going back is Instagram's again after that.
  await page.evaluate(() => window.history.back());
  await page.waitForFunction(() => location.pathname === '/direct/inbox/');
});

test('A post opened from the chat box: a link in the player goes where it leads, and stays there', async () => {
  await open('following', GRID);
  await page.waitForSelector('#sinsta-surface .sf-tile');
  await openFromChat('/p/Ccarol1/');
  await playing('carol');
  await page.click('#sinsta-reel-player .sr-cuser');
  await closed();
  await page.waitForTimeout(500);
  assert.equal(await where(), '/carol/');
  assert.deepEqual(await page.evaluate(() => [!!document.querySelector('#sinsta-reel-player'), !!document.querySelector('.ig-chat-post')]), [false, false]);
});

test('A post opened from the chat box over another post: closing it shows that one again', async () => {
  await open('following', GRID);
  await page.click('.sf-tile[href="/p/Calice1/"]');
  await playing('alice');
  await openFromChat('/p/Ccarol1/');
  await playing('carol');
  await page.keyboard.press('Escape');
  await playing('alice');
  await page.waitForTimeout(500);
  assert.equal(await where(), '/p/Calice1/');
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-reel-player')), true);
});

// Escape `n` times at once: the later ones before the browser has gone
// anywhere for the first.
const escapes = (n) => page.evaluate((times) => {
  for (let i = 0; i < times; i++) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
}, n);
const POST_PAGE = '<main><div class="ig-post"></div></main>';

test('A post linked from a post: Escape shows the first again, and each further one counts, also before it is back', async () => {
  media('Ccarol1', 'carol');
  await openProfile();
  await slowRouter({ '/p/Ccarol1/': POST_PAGE });
  await page.waitForSelector('main #sinsta-surface .sf-tile');
  const first = await page.getAttribute('.sf-tile', 'href');
  const onFirst = () => page.waitForFunction((p) => document.querySelector('#sinsta-reel-player') && location.pathname === p, first);
  const shut = async (what) => {
    await page.waitForTimeout(1000); // (Instagram's page takes 300 ms)
    assert.deepEqual([await where(), await igPage(), await page.evaluate(() => !!document.querySelector('#sinsta-reel-player'))], ['/alice/', '/alice/', false], what);
    // Back reopens the post closed on, as after any closing.
    await page.evaluate(() => history.back());
    await onFirst();
  };
  const follow = async () => {
    await page.evaluate(() => window.__igVisit('/p/Ccarol1/'));
    await playing('carol');
    await page.waitForFunction(() => document.querySelector('main').dataset.page === '/p/Ccarol1/');
  };
  await page.click('.sf-tile');
  await onFirst();

  await follow();
  await escapes(1);
  await onFirst();
  await page.waitForTimeout(600);
  assert.equal(await where(), first);

  await follow();
  await escapes(2);
  await shut('both at once');

  await follow();
  await escapes(5);
  await shut('more than there are posts');

  // The second once the browser is back, but Instagram's page isn't.
  await follow();
  const between = await page.evaluate(() => new Promise((done) => {
    const escape = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    addEventListener('popstate', () => setTimeout(() => {
      done(!!document.querySelector('#sinsta-reel-player'));
      escape();
    }, 50), { once: true });
    escape();
  }));
  assert.equal(between, false, 'the first is not back yet');
  await shut('between the two');

  // Instagram's router writing its own state as it hears of the way back.
  await page.evaluate(() => addEventListener('popstate', () => history.replaceState({ key: 1 }, '', location.href)));
  await follow();
  await escapes(2);
  await shut('with the router writing its state');
});

test('A post linked from a post opened afresh: Escape twice at once goes to the first one\'s author', async () => {
  await openPost('/p/Calice1/', GRID);
  await playing('alice');
  await slowRouter({ '/p/Ccarol1/': POST_PAGE });
  await page.evaluate(() => window.__igVisit('/p/Ccarol1/'));
  await playing('carol');
  await escapes(2);
  await page.waitForFunction(() => location.pathname === '/alice/');
  await page.waitForTimeout(600);
  assert.equal(await where(), '/alice/');
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-reel-player')), false);
  await page.evaluate(() => history.back());
  await playing('alice');
  assert.equal(await where(), '/p/Calice1/');
});

// Whether an Escape gets to the page.
const escapeHeard = () => page.evaluate(() => {
  let heard = false;
  document.body.addEventListener('keydown', () => { heard = true; }, { once: true });
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  return heard;
});

test('Escape closes a post again after one that had nowhere to go back to', async () => {
  await openPost('/reel/Calice2/');
  await playing('alice');
  // Instagram spells the address another way, in place: it looks like a link followed.
  await page.evaluate(() => history.replaceState({}, '', '/alice/reel/Calice2/'));
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => history.length), 1);
  await page.keyboard.press('Escape');
  await closed();
  // With nothing on its way back, Escape is soon the page's again.
  await page.waitForTimeout(1200);
  assert.equal(await escapeHeard(), true);
  await page.click('#sinsta-surface .sf-post .sf-track');
  await playing('alice');
  await page.keyboard.press('Escape');
  await closed();
});

test('Escape in a search box is the box\'s, with a post still to come back', async () => {
  media('Ccarol1', 'carol');
  await openProfile();
  await slowRouter({ '/p/Ccarol1/': POST_PAGE }, 1500);
  await page.waitForSelector('main #sinsta-surface .sf-tile');
  await page.click('.sf-tile');
  await page.waitForSelector('#sinsta-reel-player');
  await page.evaluate(() => window.__igVisit('/p/Ccarol1/'));
  await playing('carol');
  await page.waitForFunction(() => document.querySelector('main').dataset.page === '/p/Ccarol1/');
  const heard = await page.evaluate(() => new Promise((done) => {
    const box = document.body.appendChild(document.createElement('input'));
    let n = 0;
    box.addEventListener('keydown', () => n++);
    addEventListener('popstate', () => setTimeout(() => {
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      done([n, !!document.querySelector('#sinsta-reel-player')]);
    }, 50), { once: true });
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  }));
  assert.deepEqual(heard, [1, false]);
  await page.waitForSelector('#sinsta-reel-player'); // (as without it)
});

test('Escape is the page\'s again when a post to come back hasn\'t for long', async () => {
  media('Ccarol1', 'carol');
  await openProfile();
  await slowRouter({ '/p/Ccarol1/': POST_PAGE }, 4500);
  await page.waitForSelector('main #sinsta-surface .sf-tile');
  await page.click('.sf-tile');
  await page.waitForSelector('#sinsta-reel-player');
  await page.evaluate(() => window.__igVisit('/p/Ccarol1/'));
  await playing('carol');
  await page.waitForFunction(() => document.querySelector('main').dataset.page === '/p/Ccarol1/');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(3300);
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-reel-player')), false);
  assert.equal(await escapeHeard(), true);
});

test('"Open post" in the player goes to Instagram\'s own page for it', async () => {
  await openPost('/p/Calice1/');
  await playing('alice');
  await page.click('#sinsta-reel-player a.sr-act');
  await closed();
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-sinsta-surface'));
  assert.equal(await where(), '/p/Calice1/');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('main')).visibility), 'visible');
});

test('A link to a post that can\'t be loaded leaves Instagram\'s page', async () => {
  await openPost('/p/Cgone/');
  // (Asked three times, as any first page is.)
  while (songLookups.length < 3) await page.waitForTimeout(100);
  await page.waitForFunction(() => !document.documentElement.hasAttribute('data-sinsta-surface'));
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute('data-sinsta-surface')), false);
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-reel-player')), false);
});

// ---- Search results ---------------------------------------------------------

async function openSearch(q = '#sunset', storage = GRID) {
  await freshContext(storage);
  await logIn('111');
  accounts['111'].search = { [q]: Array.from({ length: 30 }, (_, i) => media(`Ps${i + 1}`, `user${i % 4}`, { following: null })) };
  await page.goto(`${ORIGIN}/explore/search/keyword/?q=${encodeURIComponent(q)}`);
}

test('Search results: the same tiles, in the page under the query, in place of Instagram\'s grid', async () => {
  await openSearch();
  await page.waitForFunction(() => document.querySelectorAll('main #sinsta-surface.sf-inline .sf-tile').length >= 6);
  await page.waitForSelector('#sinsta-surface #sinsta-bar', { state: 'attached' }); // (a moment after)
  const got = await page.evaluate(() => ({
    first: [1, 2, 3, 4, 5, 6].every((n) => document.querySelector(`#sinsta-surface .sf-tile[href="/p/Ps${n}/"]`)),
    heading: !!document.querySelector('main .head span').offsetParent,
    native: getComputedStyle(document.querySelector('main .results')).display,
    afterNative: document.querySelector('main .results').nextElementSibling === document.querySelector('#sinsta-surface'),
    bar: !!document.querySelector('#sinsta-surface #sinsta-bar'),
  }));
  assert.deepEqual(got, { first: true, heading: true, native: 'none', afterNative: true, bar: true });
  assert.equal((await inSettings()).layout, true);
  // Instagram's own query, with the page's session tokens, one search
  // session for every page of the query.
  assert.equal(searchCalls[0].path, '/api/graphql');
  assert.equal(searchCalls[0].query, '#sunset');
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 800);
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-tile').length >= 12, null, { timeout: 10000 });
  assert.ok(searchCalls.length >= 2);
  assert.equal(new Set(searchCalls.map((c) => c.search_session_id)).size, 1);
  assert.equal(searchCalls[1].after, '6');
  await page.click('#sinsta-surface .sf-tile[href="/p/Ps2/"]');
  await page.waitForSelector('#sinsta-reel-player');
});

test('Search results: pages keep their distance, as on the feeds', async () => {
  await openSearch();
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-tile').length >= 6);
  for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 800);
  await page.waitForTimeout(6000);
  assert.ok(searchCalls.length >= 2);
  const times = searchCalls.map((c) => c.at);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 2400, `pages ${times[i] - times[i - 1]}ms apart`);
});

test('Search results that can\'t be loaded stay Instagram\'s own page', async () => {
  await freshContext(GRID);
  await logIn('111');
  await page.goto(`${ORIGIN}/explore/search/keyword/?q=cats`);
  for (let i = 0; i < 80 && searchCalls.length < 3; i++) await page.waitForTimeout(100);
  await page.waitForTimeout(1500);
  const got = await page.evaluate(() => ({
    surface: !!document.querySelector('#sinsta-surface .sf-tile'),
    native: getComputedStyle(document.querySelector('main .results')).display,
  }));
  assert.deepEqual(got, { surface: false, native: 'block' });
});

test('Search results: the grid reaches the room beside the sidebar, uncropped, whatever the heading', async () => {
  for (const q of ['#sunset', 'cats']) {
    await openSearch(q);
    await page.waitForFunction(() => document.querySelectorAll('main #sinsta-surface.sf-inline .sf-tile').length >= 6);
    const got = await page.evaluate(() => {
      const r = document.querySelector('#sinsta-surface').getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const clipped = [...document.querySelectorAll('#sinsta-surface .sf-tile')].some((t) => {
        const b = t.getBoundingClientRect();
        let e = t.parentElement;
        for (; e && e !== document.body; e = e.parentElement) {
          if (getComputedStyle(e).overflowX === 'visible') continue;
          const c = e.getBoundingClientRect();
          if (b.left < c.left - 1 || b.right > c.right + 1) return true;
        }
        return b.left < -1 || b.right > vw + 1;
      });
      return { wide: r.width > 1000, right: Math.abs(r.right - vw) <= 1, clipped };
    });
    assert.deepEqual(got, { wide: true, right: true, clipped: false }, q);
  }
});

// ---- A profile's Reels, Reposts and Tagged tabs -------------------------------

async function openTab(tab, storage = GRID) {
  await freshContext(storage);
  await logIn('111');
  accounts['111'].posts = { alice: [media('Pa1', 'alice'), media('Pa2', 'alice')] };
  accounts['111'].tabs = {
    alice: {
      reels: Array.from({ length: 14 }, (_, i) => lite(media(`Ra${i + 1}`, 'alice', { video: true, caption: `reel ${i + 1}` }), { caption: false })),
      reposts: [lite(media('Rp1', 'bob', { caption: 'by bob' })), lite(media('Rp2', 'carol', { video: true, caption: 'by carol' }))],
      tagged: Array.from({ length: 14 }, (_, i) => lite(media(`Tg${i + 1}`, `tagger${i % 3}`, { slides: i === 0 ? 2 : 1 }))),
    },
  };
  await page.goto(`${ORIGIN}/alice/${tab}/`);
}

test('Profile Reels: reels in 9:16 tiles in place of Instagram\'s; opening one fetches its video and caption', async () => {
  await openTab('reels');
  await page.waitForFunction(() => document.querySelectorAll('main #sinsta-surface.sf-inline .sf-tile').length >= 12);
  const got = await page.evaluate(() => {
    const t = document.querySelector('#sinsta-surface .sf-tile[href*="Ra1"]');
    const r = t.getBoundingClientRect();
    return {
      native: getComputedStyle(document.querySelector('main .grid')).display,
      tall: Math.abs(r.height / r.width - 16 / 9) < 0.05,
      badge: !!t.querySelector('.sf-badge:not([hidden])'),
    };
  });
  assert.deepEqual(got, { native: 'none', tall: true, badge: true });
  // The account's id came from its posts' first page; the tab's own query
  // asked by it.
  assert.equal(tabCalls[0].kind, 'reels');
  assert.equal(tabCalls[0].vars.user_id, '1');
  // Nothing fetched per tile until one is opened.
  assert.equal(songLookups.length, 0);
  await page.click('#sinsta-surface .sf-tile[href*="Ra1"]');
  await page.waitForFunction(() => {
    const p = document.querySelector('#sinsta-reel-player');
    return p && p.textContent.includes('reel 1') && document.querySelector('#sinsta-reel-player .sr-video');
  });
  // One fetch for it, and one ahead for the next.
  await page.waitForTimeout(500);
  assert.ok(songLookups.length >= 1 && songLookups.length <= 2, `fetched ${songLookups.length}`);
  // Its own column count.
  await page.keyboard.press('Escape');
  await page.click('#sinsta-surface .sinsta-gear');
  await page.click('#sinsta-settings .sf-step[title^="More"]');
  assert.equal(await page.evaluate(() => localStorage.getItem('sinsta-cols:profile-reels')), '5');
  assert.equal(await page.evaluate(() => localStorage.getItem('sinsta-cols:profile')), null);
});

test('Profile Reels in List: the timeline list in the page under the profile\'s tabs; opening one fetches its video and caption', async () => {
  await openTab('reels', LIST);
  await page.waitForFunction(() => document.querySelectorAll('main #sinsta-surface.sf-inline .sf-post').length >= 12);
  assert.equal(await page.evaluate(() => document.querySelector('#sinsta-surface').hasAttribute('data-sf-wide')), true);
  assert.equal(tabCalls[0].kind, 'reels');
  assert.equal(songLookups.length, 0);
  await page.click('#sinsta-surface .sf-post .sf-media');
  await page.waitForFunction(() => {
    const p = document.querySelector('#sinsta-reel-player');
    return p && p.textContent.includes('reel 1') && document.querySelector('#sinsta-reel-player .sr-video');
  });
  await page.waitForTimeout(500);
  assert.ok(songLookups.length >= 1 && songLookups.length <= 2, `fetched ${songLookups.length}`);
});

test('Profile Reels: later pages ask with the connection query and its cursor', async () => {
  await openTab('reels');
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-tile').length >= 12);
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 800);
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-tile').length === 14, null, { timeout: 10000 });
  const more = tabCalls.find((c) => c.more);
  assert.equal(more.vars.after, '12');
  assert.equal(more.vars.id, '1');
});

test('Profile Reposts and Tagged: other accounts\' posts in the same tiles', async () => {
  await openTab('reposts');
  await page.waitForFunction(() => document.querySelectorAll('main #sinsta-surface.sf-inline .sf-tile').length === 2);
  assert.ok(await page.evaluate(() => !!document.querySelector('.sf-tile[href*="Rp2"] .sf-badge:not([hidden])')));
  await page.click('#sinsta-surface .sf-tile[href*="Rp2"]');
  await page.waitForFunction(() => document.querySelector('#sinsta-reel-player .sr-video'));
  await openTab('tagged');
  await page.waitForFunction(() => document.querySelectorAll('main #sinsta-surface.sf-inline .sf-tile').length >= 12);
  assert.equal(tabCalls.filter((c) => c.kind === 'tagged')[0].vars.count, 12);
  assert.ok(await page.evaluate(() => document.querySelector('.sf-tile[href*="Tg1/"] .sf-dots, .sf-tile[href*="Tg1/"] [class*="dot"]') !== null));
});

test('Uncropped mosaic applies across Reels, Following and profile Reels', async () => {
  await freshContext(GRID);
  await logIn('111');
  accounts['111'].posts = { alice: [media('Pa1', 'alice')] };
  await page.addInitScript(openShadows);
  const reels = accounts['111'].reels = [[1600, 900], [900, 1600], [900, 900]].map((size, i) =>
    media(`Mix${i}`, 'alice', { video: true, size }));
  accounts['111'].tabs = { alice: { reels } };
  await page.goto(`${ORIGIN}/reels/`);
  const tile = (i) => page.locator(`.sf-tile[href*="Mix${i}"]`);
  const check = async (i, ratio, fit) => {
    const [actual, style] = await tile(i).evaluate((a) => {
      const r = a.getBoundingClientRect();
      return [r.width / r.height, getComputedStyle(a.querySelector('.sf-cell img')).objectFit];
    });
    assert.ok(Math.abs(actual - ratio) < 0.01, String(actual));
    assert.equal(style, fit);
  };
  const toggle = async () => {
    await page.click('.sinsta-gear');
    await page.click('.sinsta-set-layout input[name=gridMosaic]');
    await page.keyboard.press('Escape');
  };
  await check(0, 9 / 16, 'cover');
  await toggle();
  await check(0, 16 / 9, 'contain');
  await check(1, 9 / 16, 'contain');
  await check(2, 1, 'contain');
  await tile(0).hover();
  assert.equal(await tile(0).locator('.sr-preview.sr-on video').evaluate((v) => getComputedStyle(v).objectFit), 'contain');
  assert.equal(await tile(0).locator('.sr-preview.sr-on').evaluate((host) => getComputedStyle(host).backgroundColor), 'rgb(0, 0, 0)');
  const wide = media('Mix3', 'alice', { size: [2100, 900], slides: 2 });
  wide.carousel_media[1] = media('Portrait', 'alice', { size: [900, 1600] });
  accounts['111'].feeds.following = [...reels, wide];
  await page.goto(`${ORIGIN}/?variant=following`);
  await check(1, 9 / 16, 'contain');
  await check(3, 21 / 9, 'contain');
  await tile(1).hover();
  assert.equal(await tile(1).locator('.sr-preview.sr-on video').evaluate((v) => getComputedStyle(v).objectFit), 'contain');
  await tile(3).hover({ position: { x: 200, y: 30 } });
  assert.equal(await tile(3).locator('.sf-cell:nth-child(2) img').evaluate((img) => getComputedStyle(img).objectFit), 'contain');
  await toggle();
  await check(1, 0.8, 'cover');
  await check(3, 1.91, 'cover');
  await toggle();
  await check(1, 9 / 16, 'contain');
  await page.goto(`${ORIGIN}/alice/reels/`);
  await check(0, 16 / 9, 'contain');
  await toggle();
  await check(0, 9 / 16, 'cover');
});

test('Following inherits the previous Reels mosaic choice until the user turns it off', async () => {
  await open('following', { ...GRID, 'sinsta-settings': { reelsMosaic: true } });
  const photo = page.locator('.sf-tile[href="/p/Calice1/"] .sf-cell img');
  const fit = () => photo.evaluate((img) => getComputedStyle(img).objectFit);
  assert.equal(await fit(), 'contain');
  await page.click('.sinsta-gear');
  await page.uncheck('input[name=gridMosaic]');
  await page.reload();
  assert.equal(await fit(), 'cover');
});
