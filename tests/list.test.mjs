// The list, one post at a time (list.js), on the stand-in for instagram.com
// (stand-in.mjs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, accounts, media, page, freshContext, logIn, settled } from './stand-in.mjs';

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
  await open(12);
  const loaded = (n) => page.waitForFunction((i) => {
    const img = document.querySelectorAll('#sinsta-surface .sf-post')[i].querySelector('.sf-cell img');
    return img.loading === 'eager';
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
});
