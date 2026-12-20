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
  await page.focus('#sinsta-bar .sinsta-gear');
  await press(' ');
  assert.deepEqual(await showing(), [1]);
});

test('List: wide, square and tall posts all fit the window, whatever its size, their buttons beside them', async () => {
  const shapes = [[1080, 1350], [1080, 566], [1080, 1080], [1080, 1920]];
  // Beside the post, whole, and clear of it and of each other.
  const beside = (i) => page.evaluate((n) => {
    const art = document.querySelectorAll('#sinsta-surface .sf-post')[n];
    const root = document.getElementById('sinsta-surface');
    const photo = art.querySelector('.sf-media').getBoundingClientRect();
    const all = [...art.querySelectorAll('.sf-side > :not([hidden])')].map((b) => b.getBoundingClientRect());
    const box = root.getBoundingClientRect();
    return all.length === 7 && root.scrollWidth === root.clientWidth
      && all.every((r, k) => r.left >= photo.right && r.right <= box.left + root.clientWidth && r.top >= box.top && r.bottom <= box.bottom && (!k || r.top >= all[k - 1].bottom));
  }, i);
  for (const size of [{ width: 1280, height: 900 }, { width: 700, height: 900 }, { width: 1280, height: 420 }]) {
    await open(8, (feed) => feed.forEach((m, i) => {
      [m.original_width, m.original_height] = shapes[i % 4];
      m.usertags = { in: [{ position: [0.5, 0.5], user: { pk: 'u-bob', username: 'bob' } }] };
      Object.assign(m.image_versions2.candidates[0], { width: shapes[i % 4][0], height: shapes[i % 4][1] });
    }));
    await page.setViewportSize(size);
    await page.waitForTimeout(300);
    await press('Home');
    // (In a short window the first post has a screen of its own, after the bar's.)
    if (size.height === 420) await press('ArrowDown');
    for (let i = 0; i < 6; i++) {
      assert.deepEqual(await showing(), [i], JSON.stringify(size));
      assert.ok(await beside(i), `buttons of ${i}, ${JSON.stringify(size)}`);
      await press('ArrowDown');
    }
  }
});

// Instagram takes every like and comment.
const answering = () => page.route('**/api/graphql*', (route) => {
  const vars = JSON.parse(new URLSearchParams(route.request().postData() || '').get('variables') || '{}');
  const said = vars.data && vars.data.comment_text;
  if (!said && !(vars.input && vars.input.media_id)) return route.fallback();
  const body = said ? { comment: { pk: 'c1', text: said, created_at: NOW, user: { pk: '1', username: 'me' } } } : { status: 'ok' };
  return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: { done: body } }) });
});

test('List: beside a post are its author and buttons, with its likes and comments counted', async () => {
  await open(3, (feed) => {
    feed[0].like_count = 36340;
    feed[0].comment_count = 6216;
    feed[1].like_and_view_counts_disabled = true;
    feed[1].comment_count = 0;
    feed[2].usertags = { in: [{ position: [0.5, 0.5], user: { pk: 'u-bob', username: 'bob' } }] };
  });
  await answering();
  const column = (n) => page.evaluate((k) => [...document.querySelectorAll(`.sf-post:nth-child(${k}) .sf-side > :not([hidden])`)].map((b) => [b.title || b.getAttribute('href'), b.textContent]), n);
  assert.deepEqual(await column(1), [['/alice/', ''], ['Like (L)', '36K'], ['Comments (C)', '6,216'], ['Send', ''], ['Save (S)', ''], ['Open post', '']]);
  assert.equal(await page.$('.sf-post .sf-likes'), null);
  // Each button has its own place on the screen, whether or not there are
  // counts and tagged people.
  assert.deepEqual((await column(2)).map(([, n]) => n), ['', '', '', '', '', '']);
  const spots = (n) => page.evaluate((k) => {
    const all = [...document.querySelectorAll(`.sf-post:nth-child(${k}) .sf-side > :not([hidden])`)].map((b) => b.getBoundingClientRect().top);
    const photo = document.querySelector(`.sf-post:nth-child(${k}) .sf-media`).getBoundingClientRect().top;
    return all.map((y) => Math.round(y - photo));
  }, n);
  assert.equal((await spots(3)).length, 7);
  assert.deepEqual(await spots(2), (await spots(3)).slice(0, 6));

  // A like, and a comment made in the player, count at once.
  await press('ArrowDown', 2);
  const likes = '.sf-post:nth-child(3) .sf-side [data-act="like"]';
  await page.click(likes);
  assert.deepEqual(await page.$eval(likes, (b) => [b.textContent, b.title]), ['13', 'Unlike (L)']);
  await page.click('.sf-post:nth-child(3) .sf-side [data-act="comments"]');
  await page.fill('#sinsta-reel-player .sr-cinput', 'hello');
  await page.click('#sinsta-reel-player .sr-cpost');
  await page.waitForFunction(() => document.querySelector('.sf-post:nth-child(3) .sf-side [data-act="comments"]').textContent === '4');
  await press('Escape');

  // The picture goes to the profile.
  await page.click('.sf-post:nth-child(3) .sf-who');
  await page.waitForFunction(() => location.pathname === '/alice/');
});

test('List: an author without a picture has a circle in its place', async () => {
  await open(1, (feed) => (feed[0].user.profile_pic_url = ''));
  const [name, text, circle] = await page.$eval('.sf-who', (a) => [a.ariaLabel, getComputedStyle(a.closest('.sf-side')).color, getComputedStyle(a).color]);
  assert.equal(name, 'alice');
  assert.equal(circle, text);
});

test('List: the photo stays clear with the pointer on the buttons, and after a click there', async () => {
  await open(3, (feed) => (feed[0].caption = { text: 'a caption' }));
  await answering();
  const over = (want) => page.waitForFunction((w) => ['.sf-head', '.sf-foot', '.sf-mark:not([data-on])']
    .every((s) => [...document.querySelectorAll(`.sf-post:first-child ${s}`)].every((n) => getComputedStyle(n).opacity === w)), want, { timeout: 3000 });
  await page.hover('.sf-post .sf-media');
  await over('1');
  await page.hover('.sf-post .sf-side [data-act="like"]');
  await over('0');
  await page.click('.sf-post .sf-side [data-act="like"]');
  await page.mouse.move(100, 450);
  await page.waitForTimeout(400);
  await over('0');
  await page.hover('.sf-post .sf-media');
  await over('1');
  // Between two buttons, a click does nothing.
  const [a, b] = await page.$$eval('.sf-post:first-child .sf-side > .sf-act', (ns) => ns.slice(3, 5).map((n) => n.getBoundingClientRect().toJSON()));
  await page.mouse.click(a.left + a.width / 2, (a.bottom + b.top) / 2);
  await page.waitForTimeout(300);
  assert.equal(await page.$('#sinsta-reel-player .sr-photo'), null);
});

test('List: the collections, and the author\'s profile card, open beside the buttons, covering none of them', async () => {
  // With room on the far side of the photo, and without.
  for (const width of [1280, 700]) {
    await open(3);
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    for (const [from, box, row] of [['.sf-save', '.sf-saveto', ' .sf-saveto-row'], ['.sf-who', '.sinsta-card', '']]) {
      await page.hover(`.sf-post .sf-side ${from}`);
      await page.waitForSelector(box + row);
      await page.waitForTimeout(300); // (the card grows as its posts come)
      const at = await page.evaluate(([f, b]) => {
        const r = (s) => document.querySelector(s).getBoundingClientRect();
        const [over, side, own] = [r(b), r('.sf-post .sf-side .sf-act'), r(`.sf-post .sf-side ${f}`)];
        return {
          clear: over.left >= side.right || over.right <= side.left,
          near: over.top < own.bottom && over.bottom > own.top && Math.min(Math.abs(over.left - side.right), Math.abs(side.left - over.right)) <= 12,
          inside: over.left >= 0 && over.top >= 0 && over.right <= innerWidth && over.bottom <= innerHeight,
        };
      }, [from, box]);
      assert.deepEqual(at, { clear: true, near: true, inside: true }, `${box}, ${width}px`);
      // The pointer can cross over to it.
      const r = await page.locator(box).boundingBox();
      await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 8 });
      await page.waitForTimeout(600);
      assert.ok(await page.$(box), `${box} stays, ${width}px`);
      await page.mouse.move(5, 890);
      await page.waitForSelector(box, { state: 'detached' });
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

test('List: on a profile, the timeline list sits in the page under its header and tabs, snapping post to post', async () => {
  await freshContext({ 'sinsta-surface': { layout: 'list' } });
  await logIn('111');
  accounts['111'].posts = { alice: Array.from({ length: 6 }, (_, i) => media(`Cg${i}`, 'alice', { ago: 100 + i })) };
  await page.goto(`${ORIGIN}/alice/`);
  await page.waitForSelector('main #sinsta-surface.sf-inline .sf-post');
  await page.waitForSelector('#sinsta-surface #sinsta-bar');
  const layout = await page.evaluate(() => {
    const s = document.getElementById('sinsta-surface');
    return {
      position: getComputedStyle(s).position,
      snap: getComputedStyle(document.documentElement).scrollSnapType,
      inMain: !!document.querySelector('main #sinsta-surface'),
      main: getComputedStyle(document.querySelector('main')).visibility,
      header: getComputedStyle(document.querySelector('main header')).visibility,
      tabs: getComputedStyle(document.querySelector('main .tabs')).visibility,
      afterTabs: document.querySelector('main .tabs').getBoundingClientRect().bottom <= s.getBoundingClientRect().top + 1,
      wide: s.hasAttribute('data-sf-wide'),
      bar: s.querySelector('#sinsta-bar').dataset.view,
    };
  });
  assert.deepEqual(layout, {
    position: 'static', snap: 'y mandatory', inMain: true, main: 'visible', header: 'visible', tabs: 'visible',
    afterTabs: true, wide: true, bar: 'profile',
  });
  // The first post fits the window as the timeline's does, with its buttons beside it.
  const photo = '#sinsta-surface .sf-post .sf-media';
  assert.ok((await page.locator(photo).first().boundingBox()).width > 470);
  const side = await page.evaluate(() => {
    const art = document.querySelectorAll('#sinsta-surface .sf-post')[0];
    const acts = art.querySelector('.sf-side');
    const photo = art.querySelector('.sf-media').getBoundingClientRect();
    return {
      author: acts.querySelector('.sf-who').getAttribute('href'),
      likes: !!art.querySelector('.sf-likes'),
      beside: [...acts.querySelectorAll(':scope > :not([hidden])')].map((n) => n.getBoundingClientRect()).every((r) => r.left >= photo.right),
    };
  });
  assert.deepEqual(side, { author: '/alice/', likes: false, beside: true });
  // Arrow keys move the page a post at a time, coming to rest with it centred.
  const centered = (i) => page.waitForFunction((k) => {
    const r = document.querySelectorAll('#sinsta-surface .sf-post')[k].getBoundingClientRect();
    return Math.abs((r.top + r.bottom) / 2 - window.innerHeight / 2) <= 2;
  }, i, { timeout: 5000 });
  await page.keyboard.press('ArrowDown');
  await centered(0);
  await page.keyboard.press('ArrowDown');
  await centered(1);
  await page.waitForTimeout(500);
  await page.mouse.move(640, 450);
  await page.mouse.wheel(0, 300);
  await centered(2);
});

test('List: on a profile, Hide seen leaves out seen posts and shows them dimmed when off', async () => {
  await freshContext({ 'sinsta-surface': { layout: 'list' }, 'sinsta-seen': { Cg1: NOW - 86400 } });
  await logIn('111');
  accounts['111'].posts = { alice: Array.from({ length: 3 }, (_, i) => media(`Cg${i}`, 'alice', { ago: 100 + i })) };
  await page.goto(`${ORIGIN}/alice/`);
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-surface .sf-post').length === 2);
  await page.waitForFunction(() => document.querySelector('#sinsta-surface .sinsta-toggle .sinsta-count').textContent === '1');
  assert.equal(await page.locator('#sinsta-surface .sf-post:has(a[href="/p/Cg1/"])').count(), 0);
  // (The page snaps, so a pointer click would scroll the control into view and could land astray.)
  await page.$eval('#sinsta-surface .sinsta-toggle', (b) => b.click());
  await page.waitForFunction(() => document.querySelector('#sinsta-surface .sf-post:has(a[href="/p/Cg1/"])')?.classList.contains('sf-seen'));
});

test('List: on a profile, when its posts end it says so under the last one', async () => {
  await freshContext({ 'sinsta-surface': { layout: 'list' } });
  await logIn('111');
  accounts['111'].posts = { alice: Array.from({ length: 2 }, (_, i) => media(`Cg${i}`, 'alice', { ago: 100 + i })) };
  await page.goto(`${ORIGIN}/alice/`);
  await page.waitForSelector('main #sinsta-surface.sf-inline .sf-post');
  await page.waitForFunction(() => document.querySelector('#sinsta-surface .sr-status').textContent.includes("That's all of their posts."));
});

test('List: a profile with no posts keeps its header and tabs and says so', async () => {
  await freshContext({ 'sinsta-surface': { layout: 'list' } });
  await logIn('111');
  accounts['111'].posts = { alice: [] };
  await page.goto(`${ORIGIN}/alice/`);
  await page.waitForSelector('main #sinsta-surface.sf-inline');
  await page.waitForFunction(() => document.querySelector('#sinsta-surface .sr-status').textContent.includes("That's all of their posts."));
  assert.deepEqual(await page.evaluate(() => ({
    header: getComputedStyle(document.querySelector('main header')).visibility,
    tabs: getComputedStyle(document.querySelector('main .tabs')).visibility,
    afterTabs: document.querySelector('main .tabs').getBoundingClientRect().bottom <= document.getElementById('sinsta-surface').getBoundingClientRect().top + 1,
    posts: document.querySelectorAll('#sinsta-surface .sf-post').length,
  })), { header: 'visible', tabs: 'visible', afterTabs: true, posts: 0 });
});

test('List: keys on a control in Instagram\'s profile page stay with the page, not the list', async () => {
  await freshContext({ 'sinsta-surface': { layout: 'list' } });
  await logIn('111');
  accounts['111'].posts = { alice: Array.from({ length: 6 }, (_, i) => media(`Cg${i}`, 'alice', { ago: 100 + i })) };
  await page.goto(`${ORIGIN}/alice/`);
  await page.waitForSelector('main #sinsta-surface.sf-inline .sf-post');
  await page.evaluate(() => {
    const b = document.createElement('button');
    b.id = 'ig-control';
    b.textContent = 'Control';
    window.__igClicks = 0;
    b.addEventListener('click', () => window.__igClicks++);
    document.querySelector('main header').append(b);
    b.focus({ preventScroll: true });
  });
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  await page.keyboard.press(' ');
  await page.waitForFunction(() => window.__igClicks === 1);
  assert.equal(await page.evaluate(() => window.scrollY), 0);
});

test('List: a profile list keeps its place after leaving for Home and coming back', async () => {
  await freshContext({ 'sinsta-surface': { layout: 'list' } });
  await logIn('111');
  accounts['111'].feeds.following = Array.from({ length: 12 }, (_, i) => media(`Cl${i}`, 'alice', { ago: 100 + i }));
  accounts['111'].posts = { alice: Array.from({ length: 12 }, (_, i) => media(`Cg${i}`, 'alice', { ago: 100 + i })) };
  await page.goto(`${ORIGIN}/alice/`);
  await page.waitForSelector('main #sinsta-surface.sf-inline .sf-post');
  const pages = await page.evaluate(async () => ({
    profile: (await (await fetch('/alice/')).text()).match(/<main>[\s\S]*<\/main>/)[0],
    home: (await (await fetch('/?variant=following')).text()).match(/<main>[\s\S]*<\/main>/)[0],
  }));
  const nav = (path, html) => page.evaluate(([p, h]) => {
    history.pushState({}, '', p);
    document.querySelector('main').outerHTML = h;
  }, [path, html]);
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => {
    const r = document.querySelectorAll('#sinsta-surface .sf-post')[0].getBoundingClientRect();
    return Math.abs((r.top + r.bottom) / 2 - window.innerHeight / 2) <= 2;
  }, null, { timeout: 5000 });
  const y = await page.evaluate(() => window.scrollY);
  assert.ok(y > 0);
  await nav('/?variant=following', pages.home);
  await page.waitForSelector('#sinsta-surface:not(.sf-inline) .sf-post');
  await nav('/alice/', pages.profile);
  await page.waitForSelector('main #sinsta-surface.sf-inline .sf-post');
  await page.waitForFunction((want) => Math.abs(window.scrollY - want) <= 2, y, { timeout: 3000 });
});

test('List: a profile switches between its grid and the timeline list, both in the page under its header and tabs', async () => {
  await freshContext({ 'sinsta-surface': { layout: 'grid', cols: { profile: 3 } } });
  await logIn('111');
  accounts['111'].posts = { alice: Array.from({ length: 6 }, (_, i) => media(`Cg${i}`, 'alice', { ago: 100 + i })) };
  await page.goto(`${ORIGIN}/alice/`);
  await page.waitForSelector('main #sinsta-surface.sf-inline .sf-tile');
  const layout = () => page.evaluate(() => {
    const s = document.getElementById('sinsta-surface');
    return {
      inline: s.classList.contains('sf-inline'),
      inMain: !!document.querySelector('main #sinsta-surface'),
      wide: s.hasAttribute('data-sf-wide'),
      posts: !!s.querySelector('.sf-post'),
      tiles: !!s.querySelector('.sf-tile'),
      header: getComputedStyle(document.querySelector('main header')).visibility,
      tabs: getComputedStyle(document.querySelector('main .tabs')).visibility,
    };
  });
  await page.click('#sinsta-surface .sinsta-gear');
  await page.click('#sinsta-settings .sf-lay[title^="List"]');
  await page.waitForFunction(() => document.querySelector('main #sinsta-surface.sf-inline .sf-post'));
  assert.deepEqual(await layout(), { inline: true, inMain: true, wide: true, posts: true, tiles: false, header: 'visible', tabs: 'visible' });
  // The list's keys work at once after the switch.
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(() => window.scrollY > 0);
  await page.$eval('#sinsta-settings .sf-lay[title^="Grid"]', (b) => b.click());
  await page.waitForSelector('main #sinsta-surface.sf-inline .sf-tile');
  assert.deepEqual(await layout(), { inline: true, inMain: true, wide: false, posts: false, tiles: true, header: 'visible', tabs: 'visible' });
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
  await page.waitForFunction(() => document.querySelector('main #sinsta-surface.sf-inline .sf-post .sf-user')?.textContent === 'alice');
  await nav('/?variant=favorites', pages.home);
  await view('fav_of_a');
  assert.deepEqual(await showing(), [3]);
});
