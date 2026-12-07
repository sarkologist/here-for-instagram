// The list, one post at a time (list.js), on the stand-in for instagram.com
// (stand-in.mjs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, NOW, accounts, media, page, freshContext, logIn, settled } from './stand-in.mjs';

async function open(n, change = () => {}) {
  await freshContext({ 'sinsta-surface': { layout: 'list' } });
  await logIn('111');
  accounts['111'].feeds.favorites = [];
  accounts['111'].feeds.following = Array.from({ length: n }, (_, i) => media(`Cl${i}`, 'alice', { ago: 100 + i }));
  await change(accounts['111'].feeds.following);
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('#sinsta-surface .sf-post');
}

// The posts any of which shows, by their place in the feed, once scrolling
// has come to rest, and whether all of each does.
const showing = () => settled(() => page.evaluate(() => {
  const box = document.getElementById('sinsta-surface').getBoundingClientRect();
  return [...document.querySelectorAll('#sinsta-surface .sf-post')].map((n, i) => [i, n.getBoundingClientRect()])
    .filter(([, r]) => r.bottom > box.top + 1 && r.top < box.bottom - 1)
    .map(([i, r]) => (r.top >= box.top && r.bottom <= box.bottom && r.left >= box.left && r.right <= box.right ? i : `part of ${i}`));
}));
const wheel = async (dy) => {
  await page.mouse.move(640, 450);
  await page.mouse.wheel(0, dy);
  await page.waitForTimeout(700);
};
const press = async (key, times = 1) => {
  for (let i = 0; i < times; i++) await page.keyboard.press(key);
  await page.waitForTimeout(700);
};

test('List: one whole post shows at a time; the first shares its screen with the tab bar', async () => {
  await open(12);
  assert.deepEqual(await showing(), [0]);
  const bar = await page.locator('#sinsta-surface #sinsta-bar').boundingBox();
  const first = await page.locator('#sinsta-surface .sf-post').first().boundingBox();
  assert.ok(bar.y >= 0 && first.y >= bar.y + bar.height, 'the first post is under the bar');
  // A small scroll and a long one each move one post.
  await wheel(40);
  assert.deepEqual(await showing(), [1]);
  await wheel(3000);
  assert.deepEqual(await showing(), [2]);
  await wheel(-40);
  assert.deepEqual(await showing(), [1]);
});

test('List: the scrolling keys move a post each, quick presses adding up', async () => {
  await open(12);
  await showing();
  for (const [key, at] of [['ArrowDown', 1], [' ', 2], ['PageDown', 3], ['ArrowUp', 2], ['Shift+ ', 1], ['PageUp', 0]]) {
    await press(key);
    assert.deepEqual(await showing(), [at], key);
  }
  await press('ArrowDown', 3);
  assert.deepEqual(await showing(), [3]);
  await press('Home');
  assert.deepEqual(await showing(), [0]);
  // With a button focused too.
  await page.focus('.sf-lay[title^="List"]');
  await press(' ');
  assert.deepEqual(await showing(), [1]);
});

test('List: wide, square and tall posts all fit the window, whatever its size', async () => {
  const shapes = [[1080, 1350], [1080, 566], [1080, 1080], [1080, 1920]];
  for (const size of [{ width: 1280, height: 900 }, { width: 700, height: 900 }, { width: 1280, height: 420 }]) {
    await open(8, (feed) => feed.forEach((m, i) => {
      [m.original_width, m.original_height] = shapes[i % 4];
      Object.assign(m.image_versions2.candidates[0], { width: shapes[i % 4][0], height: shapes[i % 4][1] });
    }));
    await page.setViewportSize(size);
    await page.waitForTimeout(300);
    await press('Home');
    // (In a short window the first post has a screen of its own, after the bar's.)
    if (size.height === 420) await press('ArrowDown');
    for (let i = 0; i < 6; i++) {
      assert.deepEqual(await showing(), [i], JSON.stringify(size));
      await press('ArrowDown');
    }
  }
});

test('List: the next post\'s photo is loaded before it is scrolled to', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await open(12, () => page.route('**/test/pic/**', (route) => route.fulfill({ contentType: 'image/png', body: png })));
  const loaded = (n) => page.waitForFunction((i) => {
    const img = document.querySelectorAll('#sinsta-surface .sf-post')[i].querySelector('.sf-cell img');
    return img.complete && img.naturalWidth > 0;
  }, n, { timeout: 3000 });
  await loaded(1);
  assert.deepEqual(await showing(), [0]);
  await press('ArrowDown');
  await loaded(2);
});

test('List: waiting past the last post for more, the first of them comes in place of the spinner', async () => {
  await open(60);
  const count = () => page.evaluate(() => document.querySelectorAll('#sinsta-surface .sf-post').length);
  const n = await settled(count);
  // Hold back the next page.
  let go;
  const gate = new Promise((r) => { go = r; });
  await page.route('**/graphql/**', async (route) => {
    await gate;
    await route.fallback();
  });
  await press('End');
  await page.waitForSelector('#sinsta-surface .sr-status .sr-spinner');
  await press('End');
  assert.deepEqual(await showing(), []);
  go();
  await page.waitForFunction((k) => document.querySelectorAll('#sinsta-surface .sf-post').length > k, n);
  assert.deepEqual(await showing(), [n]);
});

test('List: closing the player leaves the post it was on showing', async () => {
  await open(12);
  await press('ArrowDown', 2);
  await page.click('#sinsta-surface .sf-post:nth-child(3) .sf-media');
  await page.waitForSelector('#sinsta-reel-player .sr-photo');
  await press('ArrowDown');
  await press('Escape');
  assert.deepEqual(await showing(), [3]);
});

test('List: on a profile, in Instagram\'s page, it scrolls freely', async () => {
  await freshContext({ 'sinsta-surface': { layout: 'list' } });
  await logIn('111');
  accounts['111'].posts = { alice: Array.from({ length: 6 }, (_, i) => media(`Cg${i}`, 'alice', { ago: 100 + i })) };
  await page.goto(`${ORIGIN}/alice/`);
  await page.waitForSelector('#sinsta-surface.sf-inline .sf-post');
  const snaps = await page.evaluate(() => [document.documentElement, document.getElementById('sinsta-surface')].map((n) => getComputedStyle(n).scrollSnapType));
  assert.deepEqual(snaps, ['none', 'none']);
  assert.ok((await page.locator('#sinsta-surface .sf-post').first().boundingBox()).width <= 470);
  // Photos far down wait until they're scrolled to.
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => [...document.querySelectorAll('#sinsta-surface .sf-post')].at(-1).querySelector('.sf-cell img').loading), 'lazy');
});

test('List: without posts to show, what the feed says is on screen: loading, then caught up with its button', async () => {
  const codes = Array.from({ length: 4 }, (_, i) => `Cl${i}`);
  await freshContext({ 'sinsta-surface': { layout: 'list' }, 'sinsta-seen': Object.fromEntries(codes.map((c) => [c, NOW - 86400])) });
  await logIn('111');
  accounts['111'].feeds.favorites = [];
  accounts['111'].feeds.following = codes.map((c, i) => media(c, 'alice', { ago: 100 + i }));
  let go;
  const gate = new Promise((r) => { go = r; });
  await page.route('**/graphql/**', async (route) => {
    await gate;
    await route.fallback();
  });
  const onScreen = async (sel) => {
    const b = await page.locator(sel).boundingBox();
    return b.y >= 0 && b.y + b.height <= 900;
  };
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('#sinsta-surface .sr-spinner');
  assert.ok(await onScreen('#sinsta-surface .sr-spinner'), 'the spinner');
  go();
  const button = '#sinsta-surface .sr-status button:has-text("Show posts")';
  await page.waitForSelector(button);
  assert.ok(await onScreen(button), 'the button');
});

test('List: waiting past the last post stays there through pages with nothing to show', async () => {
  // After the first page, a favourite's posts, which Following leaves out,
  // then more of alice's.
  await open(0, (feed) => {
    for (let i = 0; i < 80; i++) feed.push(media(`Cw${i}`, i < 24 || i >= 50 ? 'alice' : 'fav_of_a', { ago: 100 + i }));
  });
  await settled(() => page.evaluate(() => document.querySelectorAll('#sinsta-surface .sf-post').length));
  const n = await page.evaluate(() => document.querySelectorAll('#sinsta-surface .sf-post').length);
  await press('End');
  const seen = await page.evaluate((k) => new Promise((done) => {
    const root = document.getElementById('sinsta-surface');
    const tops = new Set();
    const look = () => {
      if (root.querySelectorAll('.sf-post').length > k) return done([...tops]);
      tops.add(root.scrollTop);
      requestAnimationFrame(look);
    };
    look();
  }), n);
  assert.equal(seen.length, 1, `it moved: ${seen}`);
  assert.deepEqual(await showing(), [n]);
});

test('List: a key held down goes a post at a time, not a post per repeat', async () => {
  await open(24);
  await showing();
  for (let i = 0; i < 20; i++) {
    await page.keyboard.down('ArrowDown'); // (repeats, after the first)
    await page.waitForTimeout(33);
  }
  await page.keyboard.up('ArrowDown');
  const [at] = await showing();
  assert.ok(at >= 1 && at <= 8, `at ${at}`);
});

test('List: a window resized while a key scrolls it still comes to rest on one post', async () => {
  await open(12);
  await showing();
  for (const height of [700, 900, 620]) {
    await press('Home');
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(100);
    await page.setViewportSize({ width: 1280, height });
    await page.waitForTimeout(700);
    assert.deepEqual(await showing(), [5], String(height));
  }
});

test('List: in a short window, a post going further down leaves the tab bar showing', async () => {
  await open(12, (feed) => feed.splice(3, 1, media('Cgone', 'carol', { ago: 103 })));
  await page.setViewportSize({ width: 1280, height: 420 });
  await press('Home');
  // Its author unfollowed, from a card further down, would do the same.
  await page.evaluate(() => {
    const was = Sinsta.home.seenBefore;
    Sinsta.home.seenBefore = (code) => code === 'Cgone' || was(code);
    document.body.append(document.createElement('i')); // (wakes the sync)
  });
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-post').length === 11);
  assert.equal(await settled(() => page.evaluate(() => document.getElementById('sinsta-surface').scrollTop)), 0);
});

test('List: leaving while a key scrolls doesn\'t move the view opened next from its place', async () => {
  await open(12, (feed) => {
    accounts['111'].feeds.favorites = Array.from({ length: 12 }, (_, i) => media(`Cf${i}`, 'fav_of_a', { ago: 100 + i }));
    accounts['111'].posts = { alice: feed.slice(0, 6) };
  });
  // As Instagram's router: a new address, a new page in main.
  const pages = await page.evaluate(async () => ({
    home: document.querySelector('main').outerHTML,
    alice: (await (await fetch('/alice/')).text()).match(/<main>[\s\S]*<\/main>/)[0],
  }));
  const nav = (path, html) => page.evaluate(([p, h]) => {
    history.pushState({}, '', p);
    document.querySelector('main').outerHTML = h;
  }, [path, html]);
  const view = (name) => page.waitForFunction((u) => document.querySelector('#sinsta-surface:not(.sf-inline) .sf-post .sf-user')?.textContent === u, name);
  await nav('/?variant=favorites', pages.home);
  await view('fav_of_a');
  await press('ArrowDown', 3);
  assert.deepEqual(await showing(), [3]);
  await nav('/?variant=following', pages.home);
  await view('alice');
  await press('ArrowDown');
  assert.deepEqual(await showing(), [1]);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(60);
  await nav('/alice/', pages.alice);
  await page.waitForSelector('#sinsta-surface.sf-inline .sf-post');
  await nav('/?variant=favorites', pages.home);
  await view('fav_of_a');
  assert.deepEqual(await showing(), [3]);
});
