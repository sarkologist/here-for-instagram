// One person at a time (the byPerson setting, people.js): Following and
// Favourites as a column of people beside the posts of the one picked.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, accounts, media, page, freshContext, logIn, settled, storedSeen, queryLog } from './stand-in.mjs';

const BY = { 'sinsta-settings': { hiddenTabs: [], cardPerStory: false, byPerson: true } };
const GRID = { 'sinsta-surface': { layout: 'grid' } };

// bob's newest post is the feed's first; carol has two; alice one. carol
// and fav_of_a have stories in the tray (alice's is watched).
function feed() {
  accounts['111'].feeds.following = [
    media('Cbob1', 'bob', { ago: 600 }),
    media('Ccarol1', 'carol', { ago: 1200 }),
    media('Cbob2', 'bob', { ago: 1800 }),
    media('Calice1', 'alice', { ago: 2400 }),
    media('Ccarol2', 'carol', { ago: 3000 }),
  ];
}

async function open(storage = {}) {
  await freshContext({ ...BY, ...storage });
  await logIn('111');
  feed();
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('.sf-people .sf-person');
}

const people = () => page.evaluate(() => [...document.querySelectorAll('.sf-people .sf-person')].map((r) => ({
  user: r.dataset.user,
  on: r.hasAttribute('aria-current'),
  ring: r.querySelector('.sf-person-face').classList.contains('sf-ringed'),
  n: r.querySelector('.sf-person-n').hidden ? 0 : Number(r.querySelector('.sf-person-n').textContent),
})));
const posts = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sf-content [data-code], #sinsta-surface .sf-content .sf-tile')]
  .map((n) => n.dataset.code || n.getAttribute('href').split('/')[2]));

test('Off by default: the feed is all together, newest first, with no column', async () => {
  await freshContext({ ...GRID });
  await logIn('111');
  feed();
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('.sf-tile');
  assert.equal(await page.$('.sf-people'), null);
  await settled(posts);
  assert.deepEqual((await posts()).sort(), ['Calice1', 'Cbob1', 'Cbob2', 'Ccarol1', 'Ccarol2']);
});

test('The column lists people by their newest post; the first one picked shows only theirs', async () => {
  await open(GRID);
  await settled(posts);
  const ps = await people();
  assert.deepEqual(ps.filter((p) => !p.storyOnly).map((p) => p.user).slice(0, 3), ['bob', 'carol', 'alice']);
  assert.equal(ps[0].on, true);
  assert.deepEqual(await posts(), ['Cbob1', 'Cbob2']);
  assert.equal(ps[0].n, 2);
  assert.equal(ps.find((p) => p.user === 'carol').ring, true, "carol's story rings her picture");
  assert.equal(ps.find((p) => p.user === 'bob').ring, false);
  // The stories row is hidden: the column has them.
  assert.equal(await page.evaluate(() => !!document.querySelector('.sinsta-stories')?.getClientRects().length), false);
});

test('Collabs group under the followed author, including when closing the player', async () => {
  await freshContext({ ...BY, ...GRID });
  await logIn('111');
  const coauthors = [{ username: 'guest', following: false }, { username: 'carol', following: true }];
  accounts['111'].feeds.following = [
    media('Cbob', 'bob', { ago: 100 }),
    media('Cshared', 'dan', { ago: 200, following: false, coauthors }),
    media('Cunknown', 'erin', { ago: 300, following: null, coauthors }),
    media('Cboth', 'carol', { ago: 400, coauthors: [{ username: 'bob', following: true }] }),
  ];
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('.sf-tile');
  await settled(posts);
  assert.deepEqual((await people()).filter((p) => p.n).map((p) => [p.user, p.n]), [['bob', 1], ['carol', 3]]);
  assert.equal(await page.getAttribute('.sf-person[data-user="carol"] img', 'src'), `${ORIGIN}/test/pic/carol.jpg`);
  assert.equal((await people()).find((p) => p.user === 'carol').ring, true);
  await page.click('.sf-tile[href="/p/Cbob/"]');
  await page.waitForSelector('#sinsta-reel-player');
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => location.pathname === '/p/Cshared/');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  await settled(posts);
  assert.equal((await people()).find((p) => p.on).user, 'carol');
  assert.deepEqual(await posts(), ['Cshared', 'Cunknown', 'Cboth']);
});

test('Favourites groups a collab under the favourite even when both authors are followed', async () => {
  await freshContext({ ...BY, ...GRID });
  await logIn('111');
  accounts['111'].feeds.favorites = [
    media('Cshared', 'bob', { coauthors: [{ username: 'fav_of_a', following: true }] }),
  ];
  await page.goto(`${ORIGIN}/?variant=favorites`);
  await page.waitForSelector('.sf-tile');
  await settled(posts);
  assert.equal((await people()).find((p) => p.on).user, 'fav_of_a');
  assert.deepEqual(await posts(), ['Cshared']);
});

test('Picking someone shows their posts; → and ← go to the next and the one before', async () => {
  await open(GRID);
  await settled(posts);
  await page.click('.sf-person[data-user="carol"] .sf-person-pick');
  await page.waitForFunction(() => document.querySelector('.sf-person[aria-current]')?.dataset.user === 'carol');
  await settled(posts);
  assert.deepEqual(await posts(), ['Ccarol1', 'Ccarol2']);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('.sf-person[aria-current]')?.dataset.user === 'alice');
  await settled(posts);
  assert.deepEqual(await posts(), ['Calice1']);
  await page.keyboard.press('ArrowLeft');
  await page.waitForFunction(() => document.querySelector('.sf-person[aria-current]')?.dataset.user === 'carol');
});

test('Moving on from someone in the grid counts their tiles on screen as seen', async () => {
  await open(GRID);
  await settled(posts);
  await page.click('.sf-person[data-user="carol"] .sf-person-pick');
  await page.waitForFunction(() => document.querySelector('.sf-person[aria-current]')?.dataset.user === 'carol');
  const seen = await storedSeen();
  assert.ok('Cbob1' in seen && 'Cbob2' in seen, JSON.stringify(seen));
  assert.equal((await people()).find((p) => p.user === 'bob').n, 0);
});

test('Under their posts: on to the next person', async () => {
  await open(GRID);
  await settled(posts);
  await page.click('.sf-next');
  await page.waitForFunction(() => document.querySelector('.sf-person[aria-current]')?.dataset.user === 'carol');
});

test('Next under their posts starts the next person at the top in the list', async () => {
  await freshContext({ ...BY, 'sinsta-surface': { layout: 'list' } });
  await logIn('111');
  accounts['111'].feeds.following = [
    media('Cbob1', 'bob', { ago: 600 }),
    media('Ccarol1', 'carol', { ago: 1200 }),
    media('Calice1', 'alice', { ago: 1800 }),
  ];
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('.sf-people .sf-person');
  await page.waitForSelector('.sf-post');
  // Down at the status under bob's post.
  await page.evaluate(() => { const r = document.querySelector('#sinsta-surface'); r.scrollTop = r.scrollHeight; });
  await page.waitForTimeout(500);
  assert.ok(await page.evaluate(() => document.querySelector('#sinsta-surface').scrollTop > 0));
  await page.click('.sf-next');
  await page.waitForFunction(() => document.querySelector('.sf-person[aria-current]')?.dataset.user === 'carol');
  await page.waitForSelector('#sinsta-surface .sf-content:not(.sf-hold) .sf-post .sf-user');
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sf-content:not(.sf-hold) .sf-post .sf-user')].map((n) => n.textContent)), ['carol']);
  assert.equal(await page.evaluate(() => document.querySelector('#sinsta-surface').scrollTop), 0, "the next person's posts start at the top");
});

test("A ringed picture plays that person's story alone; the rest of the row picks them", async () => {
  await open(GRID);
  await settled(posts);
  await page.click('.sf-person[data-user="carol"] .sf-person-face');
  await page.waitForSelector('#sinsta-viewer');
  // Only hers.
  assert.equal(await page.evaluate(() => document.querySelectorAll('#sinsta-viewer .sinsta-viewer-card, #sinsta-viewer [data-reel]').length <= 1), true);
});

test('The setting switches back to all together', async () => {
  await open(GRID);
  await settled(posts);
  await page.click('#sinsta-bar .sinsta-gear');
  await page.click('#sinsta-settings label:has-text("Newest first") input');
  await page.waitForFunction(() => !document.querySelector('.sf-people'));
  await settled(posts);
  assert.equal((await posts()).length, 5);
});

for (const layout of ['grid', 'list']) test(`${layout}: picking someone, the posts showing stay until the next person's on screen are in`, async () => {
  await freshContext({ ...BY, 'sinsta-surface': { layout } });
  await logIn('111');
  feed();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  let go;
  const held = new Promise((r) => { go = r; });
  await page.route('**/test/pic/**', async (route) => {
    if (/\/Ccarol/.test(route.request().url())) await held;
    route.fulfill({ contentType: 'image/png', body: png });
  });
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('.sf-person');
  await page.waitForFunction(() => [...document.querySelectorAll('.sf-cell > img')].every((i) => i.complete));
  // What shows on screen: the hold's posts, over the content's.
  const showing = () => page.evaluate(() => {
    const hold = document.querySelector('.sf-hold');
    const from = (hold || document.querySelector('.sf-content')).querySelectorAll('.sf-tile, .sf-post');
    return [...from].filter((n) => n.getBoundingClientRect().top < innerHeight).map((n) => n.querySelector('.sf-user')?.textContent || n.getAttribute('href').split('/')[2]).sort();
  });
  const bob = await showing();
  assert.ok(bob.length && bob.every((c) => /^(Cbob|bob$)/.test(c)), bob);
  await page.click('.sf-person[data-user="carol"] .sf-person-pick');
  await page.waitForFunction(() => document.querySelector('.sf-person[aria-current]')?.dataset.user === 'carol');
  await page.waitForTimeout(layout === 'grid' ? 1300 : 500);
  const marked = '.sf-content:not(.sf-hold) .sf-tile .sf-mark[data-on]';
  try {
    assert.deepEqual(await showing(), bob, "bob's stay while carol's are held back");
    if (layout === 'grid') assert.equal(await page.locator(marked).count(), 0);
  } finally {
    go();
  }
  await page.waitForFunction(() => !document.querySelector('.sf-hold'));
  if (layout === 'grid') {
    assert.equal(await page.locator(marked).count(), 0);
    await page.hover('.sf-content:not(.sf-hold) .sf-tile');
    await page.waitForSelector(marked, { state: 'attached', timeout: 3000 });
  }
  const carol = await showing();
  assert.ok(carol.length && carol.every((c) => /^(Ccarol|carol$)/.test(c)), carol);
});

test("The player goes on from one person's posts to the next's; closing there shows theirs", async () => {
  await open(GRID);
  await settled(posts);
  await page.click('.sf-tile[href="/p/Cbob2/"]');
  await page.waitForSelector('#sinsta-reel-player');
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => location.pathname === '/p/Ccarol1/');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  await page.waitForFunction(() => document.querySelector('.sf-person[aria-current]')?.dataset.user === 'carol');
  await settled(posts);
  assert.deepEqual((await posts()).sort(), ['Ccarol1', 'Ccarol2']);
});

test('Someone with a story and no post is listed last, under Only stories; their row plays it', async () => {
  await open(GRID);
  await settled(posts);
  const rows = await page.evaluate(() => [...document.querySelectorAll('.sf-people-list > *')].map((n) => n.dataset.user || n.textContent));
  assert.deepEqual(rows.slice(-2), ['Only stories', 'fav_of_a']);
  await page.click('.sf-person[data-user="fav_of_a"] .sf-person-pick');
  await page.waitForSelector('#sinsta-viewer');
  assert.equal(await page.evaluate(() => document.querySelector('.sf-person[aria-current]')?.dataset.user), 'bob', 'nobody else is picked');
});

const FEED_DOCS = ['40856843000596438', '29639616438977013'];
const followingPages = () => queryLog.filter((q) => FEED_DOCS.includes(q.doc) && q.vars.variant === 'following');

test('Pages: with few people, three on their own at most; clicking about loads none; scrolling the column or More people loads more', async () => {
  await freshContext({ ...BY, ...GRID });
  await logIn('111');
  // Five people, the column never full.
  accounts['111'].feeds.following = Array.from({ length: 200 }, (_, i) => media(`Cp${i}`, `p${i % 5}`, { ago: 100 + i }));
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('.sf-people button:has-text("More people")', { timeout: 15000 });
  await page.waitForTimeout(3000); // nothing more comes on its own
  assert.equal(followingPages().length, 4);
  for (const u of ['p1', 'p2', 'p3']) await page.click(`.sf-person[data-user="${u}"] .sf-person-pick`);
  await page.mouse.move(800, 400);
  await page.mouse.wheel(0, 400); // over the posts
  await page.waitForTimeout(3000);
  assert.equal(followingPages().length, 4, 'picking people and scrolling their posts load nothing');
  await page.click('.sf-people button:has-text("More people")');
  for (let i = 0; i < 50 && followingPages().length < 5; i++) await page.waitForTimeout(100);
  assert.ok(followingPages().length >= 5);
});

test('A click on the posts held over the next person\'s does nothing but let them go', async () => {
  await freshContext({ ...BY, ...GRID });
  await logIn('111');
  feed();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await page.route('**/test/pic/**', async (route) => {
    if (/\/Ccarol/.test(route.request().url())) return; // never in
    route.fulfill({ contentType: 'image/png', body: png });
  });
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('.sf-tile');
  await page.click('.sf-person[data-user="carol"] .sf-person-pick');
  await page.waitForSelector('.sf-hold');
  const seen = await storedSeen();
  await page.click('.sf-hold .sf-tile');
  await page.waitForSelector('.sf-hold', { state: 'detached' });
  await page.waitForTimeout(300);
  assert.equal(await page.$('#sinsta-reel-player'), null, 'no player');
  assert.equal(new URL(page.url()).pathname, '/');
  assert.ok(!Object.keys(seen).some((k) => k.startsWith('Ccarol')), "carol's not counted as seen");
});
