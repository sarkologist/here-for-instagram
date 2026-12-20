// Details of a post that Instagram's own pages show: the people tagged in
// its photos, and its comments' badges (pinned, liked by the author, GIFs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, NOW, accounts, media, page, freshContext, logIn } from './stand-in.mjs';

const LIST = { 'sinsta-surface': { layout: 'list' } };
const GRID = { 'sinsta-surface': { layout: 'grid', cols: { following: 3 } } };

async function open(storage, posts) {
  await freshContext(storage);
  await logIn('111');
  accounts['111'].feeds.following = posts;
  await page.goto(`${ORIGIN}/?variant=following`);
}

const tagged = () => [
  media('Ctagged', 'alice', { ago: 100, tags: [[{ username: 'bob', x: 0.25, y: 0.75 }, { username: 'dan', x: 0.5, y: 0.5 }]] }),
  media('Cplain', 'carol', { ago: 200 }),
  media('Ccarousel', 'erin', { ago: 300, slides: 2, tags: [[], [{ username: 'frank', x: 0.1, y: 0.2 }]] }),
];

// The tag bubbles showing in `scope`, as names.
const bubbles = (scope) => page.evaluate((sel) => [...document.querySelectorAll(`${sel} .st-tag`)]
  .filter((a) => a.offsetParent && a.getBoundingClientRect().width).map((a) => a.textContent), scope);

test('List: a post with tagged people has a button that shows their names on the photo, at their spots', async () => {
  await open(LIST, tagged());
  const post = (code) => `#sinsta-surface .sf-post:has(a.sf-act[href="/p/${code}/"])`;
  const names = (sel) => page.evaluate((s) => [...document.querySelectorAll(`${s} .st-name`)]
    .filter((a) => a.offsetParent && a.getBoundingClientRect().width).map((a) => a.textContent), sel);
  await page.waitForSelector(post('Ccarousel'));
  // Only posts with tags have the button.
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sf-post')]
    .map((p) => !p.querySelector('.st-btn').hidden)), [true, false, true]);
  assert.deepEqual(await bubbles(post('Ctagged')), []);

  await page.hover(post('Ctagged'));
  await page.click(`${post('Ctagged')} .st-btn`);
  assert.deepEqual(await bubbles(post('Ctagged')), ['bob', 'dan']);
  // Listed as well, in case a spot is off: below the post's name, inside the photo.
  assert.deepEqual(await names(post('Ctagged')), ['bob', 'dan']);
  const listAt = await page.evaluate((sel) => {
    const l = document.querySelector(`${sel} .st-list`).getBoundingClientRect();
    const h = document.querySelector(`${sel} .sf-head`).getBoundingClientRect();
    const c = document.querySelector(`${sel} .sf-cell`).getBoundingClientRect();
    return { below: l.top >= h.bottom, inside: l.left >= c.left && l.right <= c.right };
  }, post('Ctagged'));
  assert.ok(listAt.below && listAt.inside, JSON.stringify(listAt));
  assert.equal(await page.getAttribute(`${post('Ctagged')} .st-btn`, 'data-on'), '');
  // Each bubble points at its spot on the photo as shown (cropped to fill).
  const spot = await page.evaluate((sel) => {
    const a = document.querySelector(`${sel} .st-tag`);
    const box = a.parentElement.getBoundingClientRect();
    const cell = a.closest('.sf-cell').getBoundingClientRect();
    return {
      x: (parseFloat(getComputedStyle(a).left) / box.width), y: (parseFloat(getComputedStyle(a).top) / box.height),
      fills: box.width >= cell.width - 1 && box.height >= cell.height - 1,
      ratio: box.width / box.height,
    };
  }, post('Ctagged'));
  assert.ok(Math.abs(spot.x - 0.25) < 0.01 && Math.abs(spot.y - 0.75) < 0.01, JSON.stringify(spot));
  assert.ok(spot.fills && Math.abs(spot.ratio - 1080 / 1350) < 0.01, JSON.stringify(spot));

  // Clicking again takes them away.
  await page.click(`${post('Ctagged')} .st-btn`);
  assert.deepEqual(await bubbles(post('Ctagged')), []);
  assert.deepEqual(await names(post('Ctagged')), []);

  // A name goes to the profile, in place.
  await page.click(`${post('Ctagged')} .st-btn`);
  await page.click(`${post('Ctagged')} .st-tag >> text=dan`);
  await page.waitForFunction(() => location.pathname === '/dan/');
  // It doesn't open the post in the player as well.
  assert.equal(await page.$('#sinsta-reel-player .sr-photo'), null);
});

test('List: a carousel\'s tags are on the photo they belong to', async () => {
  await open(LIST, tagged());
  const post = '#sinsta-surface .sf-post:has(a.sf-act[href="/p/Ccarousel/"])';
  await page.waitForSelector(post);
  await page.hover(post);
  await page.click(`${post} .st-btn`);
  assert.deepEqual(await page.evaluate((sel) => [...document.querySelectorAll(`${sel} .sf-cell`)]
    .map((c) => [...c.querySelectorAll('.st-tag')].map((a) => a.textContent)), post), [[], ['frank']]);
  assert.deepEqual(await page.evaluate((sel) => [...document.querySelectorAll(`${sel} .sf-cell`)]
    .map((c) => [...c.querySelectorAll('.st-name')].map((a) => a.textContent)), post), [[], ['frank']]);
  // The second photo still loads (a cell holding tags isn't taken as filled).
  await page.evaluate((sel) => { const t = document.querySelector(`${sel} .sf-track`); t.scrollLeft = t.clientWidth; }, post);
  await page.waitForFunction((sel) => !!document.querySelectorAll(`${sel} .sf-cell`)[1].querySelector('img'), post);
  // A listed name goes to the profile, in place.
  await page.click(`${post} .st-name >> text=frank`);
  await page.waitForFunction(() => location.pathname === '/frank/');
  assert.equal(await page.$('#sinsta-reel-player .sr-photo'), null);
});

// A group photo, with a long caption: every name is listed, none covered by
// the caption or the buttons, and each takes its click (once scrolled to, in
// a list too long for the photo).
const crowd = [...Array(20)].map((_, i) => ({ username: `person_number_${i}`, x: 0.5, y: 0.5 }));
const CAPTION = 'word '.repeat(450);
const reachable = (scope) => page.evaluate((s) => {
  const box = document.querySelector(s);
  const cell = box.querySelector('.sf-cell, .sr-track > *').getBoundingClientRect();
  return [...box.querySelectorAll('.st-name')].filter((a) => {
    const list = a.parentElement;
    list.scrollTop = a.offsetTop + a.offsetHeight - list.clientHeight;
    const r = a.getBoundingClientRect();
    return r.width && r.bottom <= cell.bottom && r.right <= cell.right
      && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.st-name') === a;
  }).length;
}, scope);

test('List, profile and player: twenty names under a long caption all show and take their clicks', async () => {
  await open(LIST, [media('Ccrowd', 'alice', { ago: 100, caption: CAPTION, tags: [crowd] })]);
  await page.waitForSelector('#sinsta-surface .sf-post');
  await page.hover('#sinsta-surface .sf-post');
  await page.click('#sinsta-surface .sf-post .st-btn');
  assert.equal(await reachable('#sinsta-surface .sf-post'), 20);
  // The caption gives way while they show, and is back after.
  assert.equal(await page.isVisible('#sinsta-surface .sf-cap'), false);
  await page.click('#sinsta-surface .sf-post .st-btn');
  assert.equal(await page.isVisible('#sinsta-surface .sf-cap'), true);

  accounts['111'].posts = { alice: [media('Pcrowd', 'alice', { caption: CAPTION, tags: [crowd] })] };
  await page.goto(`${ORIGIN}/alice/`);
  const inline = 'main #sinsta-surface.sf-inline .sf-post';
  await page.waitForSelector(inline);
  await page.hover(inline);
  await page.click(`${inline} .st-btn`);
  assert.equal(await reachable(inline), 20);
  // The timeline list's foot (no buttons over the photo).
  assert.equal(await page.evaluate((s) => getComputedStyle(document.querySelector(`${s} .st-list`)).getPropertyValue('--st-foot').trim(), inline), '72px');
  // A wide carousel on a profile has less room than its photo: the list scrolls.
  accounts['111'].posts = { alice: [media('Pwide', 'alice', { caption: CAPTION, slides: 2, size: [1080, 566], tags: [crowd, []] })] };
  await page.goto(`${ORIGIN}/alice/`);
  await page.waitForSelector(inline);
  await page.hover(inline);
  await page.click(`${inline} .st-btn`);
  assert.ok(await page.evaluate((s) => { const l = document.querySelector(`${s} .st-list`); return l.scrollHeight > l.clientHeight; }, inline));
  assert.equal(await reachable(inline), 20);
  assert.equal(await page.evaluate((s) => getComputedStyle(document.querySelector(`${s} .st-list`)).getPropertyValue('--st-foot').trim(), inline), '84px');

  await open(GRID, [media('Ccrowd', 'alice', { ago: 100, caption: CAPTION, tags: [crowd] }), media('Cnext', 'bob', { ago: 200 })]);
  await page.click('.sf-tile[href="/p/Ccrowd/"]');
  await page.waitForSelector('#sinsta-reel-player .sr-photo');
  await page.keyboard.press('t');
  assert.equal(await reachable('#sinsta-reel-player'), 20);
  // In a short window, the wheel over them scrolls them, rather than going
  // to the next post.
  const size = page.viewportSize();
  await page.setViewportSize({ width: 1100, height: 560 });
  const list = '#sinsta-reel-player .st-list';
  await page.evaluate((s) => { document.querySelector(s).scrollTop = 0; }, list);
  await page.hover(`${list} .st-name >> nth=1`);
  await page.mouse.wheel(0, 100);
  await page.waitForFunction((s) => document.querySelector(s).scrollTop > 0, list);
  assert.equal(await page.textContent('#sinsta-reel-player .sr-cuser'), 'alice');
  // A flick that runs past their end stops there.
  // (Dispatched at once, as a trackpad's momentum comes: the list ends after the first.)
  await page.evaluate((s) => {
    const l = document.querySelector(s);
    const name = l.children[l.children.length - 1];
    const wheel = () => name.dispatchEvent(new WheelEvent('wheel', { deltaY: 60, bubbles: true, cancelable: true }));
    l.scrollTop = l.scrollHeight - l.clientHeight - 30;
    wheel();
    l.scrollTop = l.scrollHeight;
    for (let i = 0; i < 5; i++) wheel();
  }, list);
  await page.waitForTimeout(400);
  assert.equal(await page.textContent('#sinsta-reel-player .sr-cuser'), 'alice');
  await page.setViewportSize(size);
  // With the comments hidden, the caption is on the photo: it gives way too.
  await page.keyboard.press('c');
  await page.waitForFunction(() => document.querySelector('#sinsta-reel-player .sr-comments').hidden);
  assert.equal(await reachable('#sinsta-reel-player'), 20);
});

test('Player: the tags button and T show the names on the photo; a name goes to the profile', async () => {
  await open(GRID, tagged());
  await page.click('.sf-tile[href="/p/Ctagged/"]');
  await page.waitForSelector('#sinsta-reel-player .sr-photo');
  const btn = '#sinsta-reel-player .sr-actions .st-btn';
  assert.equal(await page.isVisible(btn), true);
  // The grid's tiles have none.
  assert.equal(await page.evaluate(() => document.querySelectorAll('#sinsta-surface .sf-tile .st-tag').length), 0);
  await page.keyboard.press('t');
  assert.deepEqual(await bubbles('#sinsta-reel-player'), ['bob', 'dan']);
  // Fitted within the stage, as the photo is: the box is the photo's shape.
  const ratio = await page.evaluate(() => {
    const b = document.querySelector('#sinsta-reel-player .st-shape').getBoundingClientRect();
    return b.width / b.height;
  });
  assert.ok(Math.abs(ratio - 1080 / 1350) < 0.01, String(ratio));
  const at = await page.evaluate(() => {
    const a = document.querySelector('#sinsta-reel-player .st-tag');
    const b = a.parentElement.getBoundingClientRect();
    return [parseFloat(getComputedStyle(a).left) / b.width, parseFloat(getComputedStyle(a).top) / b.height];
  });
  assert.ok(Math.abs(at[0] - 0.25) < 0.01 && Math.abs(at[1] - 0.75) < 0.01, String(at));
  await page.click(btn);
  assert.deepEqual(await bubbles('#sinsta-reel-player'), []);

  // A post without tags: no button. The next post starts with them hidden.
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => document.querySelector('#sinsta-reel-player .sr-cuser').textContent === 'carol');
  assert.equal(await page.isVisible(btn), false);
  await page.keyboard.press('ArrowUp');
  await page.waitForFunction(() => document.querySelector('#sinsta-reel-player .sr-cuser').textContent === 'alice');
  assert.deepEqual(await bubbles('#sinsta-reel-player'), []);
  assert.equal(await page.getAttribute(btn, 'data-on'), null);

  await page.click(btn);
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#sinsta-reel-player .st-name')]
    .filter((a) => a.getBoundingClientRect().width).map((a) => a.textContent)), ['bob', 'dan']);
  await page.click('#sinsta-reel-player .st-name >> text=bob');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  await page.waitForFunction(() => location.pathname === '/bob/');
});

test('Player: a pinned comment says so; one the author liked has their heart; a GIF comment shows the GIF', async () => {
  const comment = (pk, username, text, extra = {}) => ({
    pk, text, created_at: NOW - 600, user: { pk: `u-${username}`, username, profile_pic_url: `${ORIGIN}/test/pic/${username}.jpg` }, ...extra,
  });
  await open(GRID, [media('Ctalk', 'alice', {
    ago: 100,
    comments: [
      comment('9001', 'bob', 'pinned one', { is_pinned: true }),
      comment('9002', 'carol', 'nice', { is_liked_by_media_owner: true }),
      comment('9003', 'dan', '', { giphy_media_info: { first_party_cdn_proxied_images: { fixed_height: { url: `${ORIGIN}/test/pic/gif.webp`, width: '200', height: '150' } } } }),
      comment('9004', 'erin', 'plain'),
      // Only Giphy's own address: not asked for, as the extension talks only to Instagram.
      comment('9005', 'finn', '', { giphy_media_info: { images: { fixed_height: { url: 'https://media.giphy.com/media/x/200.webp', width: '200', height: '150' } } } }),
    ],
  })]);
  await page.click('.sf-tile[href="/p/Ctalk/"]');
  await page.waitForSelector('#sinsta-reel-player .sr-photo');
  // The comments show beside the post (unless hidden before, with C).
  if (await page.evaluate(() => document.querySelector('#sinsta-reel-player .sr-comments').hidden)) await page.keyboard.press('c');
  await page.waitForSelector('#sinsta-reel-player .sr-c[data-pk="9005"]');
  const rows = await page.evaluate(() => [...document.querySelectorAll('#sinsta-reel-player .sr-c')].map((c) => ({
    pk: c.dataset.pk,
    pinned: !!c.querySelector('.sr-cpin'),
    byAuthor: c.querySelector('.sr-cby') ? c.querySelector('.sr-cby').title : null,
    gif: c.querySelector('.sr-cgif') ? c.querySelector('.sr-cgif').getAttribute('src') : null,
  })));
  assert.deepEqual(rows, [
    { pk: '9001', pinned: true, byAuthor: null, gif: null },
    { pk: '9002', pinned: false, byAuthor: 'Liked by alice', gif: null },
    { pk: '9003', pinned: false, byAuthor: null, gif: `${ORIGIN}/test/pic/gif.webp` },
    { pk: '9004', pinned: false, byAuthor: null, gif: null },
    { pk: '9005', pinned: false, byAuthor: null, gif: null },
  ]);
});
