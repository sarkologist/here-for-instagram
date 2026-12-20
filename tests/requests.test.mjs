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

const comment = (pk, text, extra = {}) => ({
  pk, text, created_at: 1, user: { pk: 'u-bob', username: 'bob', profile_pic_url: `${ORIGIN}/test/pic/bob.jpg` }, ...extra,
});

function feeds() {
  accounts['111'].feeds.following = Array.from({ length: 30 }, (_, i) => media(`Cf${i}`, ['alice', 'carol', 'dave'][i % 3], { ago: 100 * (i + 1), comments: [comment(`c${i}`, `on Cf${i}`)] }));
  accounts['111'].feeds.favorites = Array.from({ length: 6 }, (_, i) => media(`Cv${i}`, 'fav_of_a', { ago: 150 * (i + 1) }));
  accounts['111'].posts = { alice: Array.from({ length: 6 }, (_, i) => media(`Pa${i}`, 'alice')) };
}

// Page loads (documents) after the first, and API requests, from here on:
// `queries()`, the GraphQL ones, less the notifications check, and
// `requests()`, the rest.
async function counting() {
  const docs = [];
  page.on('request', (r) => {
    if (r.resourceType() === 'document' && r.frame() === page.mainFrame()) docs.push(new URL(r.url()).pathname);
  });
  const from = { q: queryLog.length, r: requestLog.length };
  return {
    docs,
    queries: () => queryLog.slice(from.q).map((q) => q.vars?.variant || q.vars?.username || q.doc).filter((q) => q !== BADGE),
    requests: () => requestLog.slice(from.r).map((r) => r.path).filter((p) => !/graphql/.test(p)),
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
// The post, stayed on as a person would: its comments in, then a while longer.
const looking = async (code) => {
  await playing(code);
  await page.waitForFunction((c) => document.querySelector('#sinsta-reel-player .sr-clist').textContent.includes(`on ${c}`), code);
  await page.waitForTimeout(300);
};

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
  await looking('Cf0');
  for (const code of ['Cf1', 'Cf2', 'Cf3']) {
    await page.keyboard.press('ArrowDown');
    await looking(code);
  }
  for (const code of ['Cf2', 'Cf1', 'Cf0']) {
    await page.evaluate(() => history.back());
    await looking(code);
  }
  for (const code of ['Cf1', 'Cf2']) {
    await page.evaluate(() => history.forward());
    await looking(code);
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

// What post `pk`'s comments were asked for: '' its comments, else replies.
const askedComments = (pk) => requestLog.filter((r) => r.path.startsWith(`/api/v1/media/${pk}/comments/`)).map((r) => r.path.split('/comments/')[1]);
const shownComments = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-reel-player .sr-ctext')].map((n) => n.textContent.replace(/^bob /, '')));

// Scrolls the comments, and waits till the page has heard of it.
const scrollTo = (y) => page.evaluate((top) => new Promise((done) => {
  const list = document.querySelector('.sr-clist');
  list.addEventListener('scroll', () => done(), { once: true });
  list.scrollTop = top;
}), y);

test('Player: a post come back to has its comments as they were left: pages, replies, one posted, the place', async () => {
  await open();
  const [first, second] = accounts['111'].feeds.following.map((m) => m.pk);
  // Post 1 has two pages of comments, its first comment two replies.
  let gate = null;
  const json = (route, body) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
  await page.route(`**/api/v1/media/${first}/comments/**`, async (route) => {
    const url = new URL(route.request().url());
    requestLog.push({ path: url.pathname, at: Date.now() });
    if (url.pathname.includes('child_comments')) return json(route, { child_comments: [comment('r1', 'reply 1'), comment('r2', 'reply 2')] });
    const forty = (from) => Array.from({ length: 40 }, (_, i) => comment(`m${from + i}`, `on Cf0, ${from + i}`, from + i ? {} : { child_comment_count: 2 }));
    if (!url.searchParams.get('min_id')) return json(route, { comments: forty(0), has_more_headload_comments: true, next_min_id: 'p2' });
    await gate;
    return json(route, { comments: forty(40) });
  });
  await page.route('**/api/graphql*', async (route) => {
    const vars = JSON.parse(new URLSearchParams(route.request().postData() || '').get('variables') || '{}');
    const said = vars.data && vars.data.comment_text;
    if (!said) return route.fallback();
    await gate;
    return json(route, { data: { done: { comment: comment('s1', said) } } });
  });
  await page.click('.sf-tile[href="/p/Cf0/"]');
  await looking('Cf0');
  await page.click('.sr-cmore');
  await page.waitForSelector('.sr-creplies .sr-c[data-pk="r2"]');
  // Left while its second page, and a comment, are on their way: they are
  // there on coming back, and not among the next post's.
  let letThrough;
  gate = new Promise((r) => { letThrough = r; });
  await page.fill('.sr-cinput', 'mine');
  await page.click('.sr-cpost');
  await page.evaluate(() => document.activeElement.blur());
  const asking2 = page.waitForRequest((q) => q.url().includes('min_id=p2'));
  await scrollTo(1e6);
  const page2 = (await asking2).response();
  await page.keyboard.press('ArrowDown');
  await looking('Cf1');
  letThrough();
  await (await page2).finished();
  await page.waitForFunction(() => !document.querySelector('.sr-cinput').disabled);
  await page.waitForTimeout(300);
  assert.deepEqual(await shownComments(), ['on Cf1']);
  const back = async () => {
    await page.keyboard.press('ArrowUp');
    await playing('Cf0');
    return shownComments(); // (at once: nothing waited for)
  };
  const all = ['mine', 'on Cf0, 0', 'reply 1', 'reply 2', ...Array.from({ length: 79 }, (_, i) => `on Cf0, ${i + 1}`)];
  assert.deepEqual(await back(), all);
  // Scrolled to a place, gone, and back there.
  await scrollTo(700);
  await page.keyboard.press('ArrowDown');
  await looking('Cf1');
  assert.deepEqual(await back(), all);
  assert.equal(await page.evaluate(() => document.querySelector('.sr-clist').scrollTop), 700);
  await page.waitForTimeout(400);
  assert.deepEqual(askedComments(first), ['', 'm0/child_comments/', '']);
  assert.deepEqual(askedComments(second), ['']);
  // Opened afresh, a post has its comments as they are now.
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  await page.click('.sf-tile[href="/p/Cf1/"]');
  await looking('Cf1');
  assert.deepEqual(askedComments(second), ['', '']);
});

test('Player: comments that failed to load are asked for again only by Try again', async () => {
  await open();
  const first = accounts['111'].feeds.following[0].pk;
  let asked = 0;
  await page.route(`**/api/v1/media/${first}/comments/**`, (route) => {
    asked++;
    return asked === 1 ? route.fulfill({ status: 500, body: '' }) : route.fallback();
  });
  await page.click('.sf-tile[href="/p/Cf0/"]');
  const retry = '.sr-clist .sr-cstatus button';
  await page.waitForSelector(retry);
  const before = asked; // (with any retry of its own)
  await page.keyboard.press('ArrowDown');
  await looking('Cf1');
  await page.keyboard.press('ArrowUp');
  await playing('Cf0');
  await page.waitForTimeout(400);
  assert.equal(asked, before);
  assert.equal((await page.$$(retry)).length, 1);
  await page.click(retry);
  await looking('Cf0');
  assert.equal(asked, before + 1);
  assert.equal(await page.$(retry), null);
});

test('Player: comments off and none, till the rest of the post says there are some: shown on coming back', async () => {
  // Prepare the partial post before the first visit. A reload after open()
  // can legitimately hide it once the grid has marked it seen.
  await freshContext({ ...GRID, ...FAVS });
  await logIn('111');
  feeds();
  const feed = accounts['111'].feeds.following;
  const { pk } = feed[0];
  feed[0].comments_disabled = true; // as its own page has it, with its comments counted
  const { caption, comment_count, ...partial } = feed[0];
  feed[0] = partial;
  await page.goto(`${ORIGIN}/?variant=following`);
  await tiles();
  await page.click('.sf-tile[href="/p/Cf0/"]');
  await playing('Cf0');
  await page.waitForFunction(() => /3/.test(document.querySelector('#sinsta-reel-player .sr-actions').textContent)); // (the rest is in)
  assert.deepEqual(askedComments(pk), []);
  await page.keyboard.press('ArrowDown');
  await looking('Cf1');
  await page.keyboard.press('ArrowUp');
  await looking('Cf0');
  assert.deepEqual(askedComments(pk), ['']);
});

test('Player: the comments of the last 30 posts visited are kept, no more', async () => {
  await freshContext({ ...GRID, ...FAVS });
  await logIn('111');
  feeds();
  // All but the first have comments turned off, and no song: nothing to ask for.
  const posts = accounts['111'].feeds.following;
  posts.push(media('Cf30', 'alice', { ago: 4000 }), media('Cf31', 'alice', { ago: 4100 }));
  for (const m of posts) {
    m.music_metadata = null;
    if (m !== posts[0]) Object.assign(m, { comments_disabled: true, comment_count: 0 });
  }
  await page.goto(`${ORIGIN}/?variant=following`);
  await tiles();
  await page.click('.sf-tile[href="/p/Cf0/"]');
  await looking('Cf0');
  const awayAndBack = async (n) => {
    for (let i = 1; i <= n; i++) {
      await page.waitForSelector('.sr-arrow[title^="Next"]:enabled'); // (the feed's next page in)
      await page.keyboard.press('ArrowDown');
      await playing(`Cf${i}`);
    }
    await page.evaluate((k) => history.go(-k), n);
    await looking('Cf0');
    return askedComments(posts[0].pk).length;
  };
  assert.equal(await awayAndBack(29), 1);
  assert.equal(await awayAndBack(30), 2);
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
