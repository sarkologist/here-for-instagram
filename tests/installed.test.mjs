// The extension as Firefox runs it: installed, in its own world beside the
// page's scripts, with its own storage. The other tests put its scripts in
// the page. And what stays on screen as the views are drawn again: those
// mostly look at a view as it first comes.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, accounts, media, suggested, page, newTab, freshContext, logIn, openFromChat } from './stand-in.mjs';

const PHOTO = '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="1080" height="1350" fill="#f4efe6"/></svg>';

// Posts of one to six photos or videos; `counts` has how many each has, by
// what the test made, not by what was drawn.
const counts = {};
const posts = (name, username, following) => Array.from({ length: 12 }, (_, i) => {
  const m = media(`${name}${i}`, username || `user${i}`, { slides: 1 + (i % 6), ago: 100 + i, video: i % 4 === 3, following });
  counts[m.pk] = 1 + (i % 6);
  return m;
});

// Each post drawn that has no pill of its own number of dots though it has
// several photos, or has one though it doesn't; and the pills on screen.
const look = () => page.evaluate((counts) => {
  const nodes = [...document.querySelectorAll('.sf-post, .sf-tile')];
  const dots = (n) => n.querySelectorAll('.sf-dots i').length;
  return {
    drawn: nodes.length,
    wrong: nodes.filter((n) => dots(n) !== (counts[n.dataset.pk] > 1 ? counts[n.dataset.pk] : 0)).map((n) => `${n.dataset.pk}: ${dots(n)} of ${counts[n.dataset.pk]}`),
    onScreen: nodes.filter((n) => !n.matches(':hover') && n.querySelector('.sf-dots')).map((n) => n.querySelector('.sf-dots').getBoundingClientRect())
      .filter((r) => r.top >= 0 && r.bottom <= innerHeight).map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height })),
  };
}, counts);

// Whether the dots of the pills at `boxes` are painted: without them it looks
// different. (Not the pills: their dark ground alone would do.)
async function painted(boxes) {
  const shots = async () => {
    const all = [];
    for (const clip of boxes) all.push(await page.screenshot({ clip }));
    return all;
  };
  const before = await shots();
  const style = await page.addStyleTag({ content: '.sf-dots i { visibility: hidden !important; }' });
  const without = await shots();
  await style.evaluate((n) => n.remove());
  return before.map((b, i) => !b.equals(without[i]));
}

for (const [view, path] of [['Following', '/?variant=following'], ['Algo', '/?variant=algo'], ['Explore', '/explore/'], ['a profile', '/alice/']]) {
  test(`Installed, ${view}: carousels keep their dots, without hovering, as List and Grid are switched`, async () => {
    await freshContext({}, { asInstalled: true });
    await logIn('111');
    const account = accounts['111'];
    account.feeds.following = posts('Cf', 'alice', true);
    account.feeds.home = posts('Ch', '', false).map(suggested);
    account.explore = posts('Ce', '', false);
    account.posts = { alice: posts('Cp', 'alice', true) };
    await page.route('**/test/pic/C*', (r) => r.fulfill({ contentType: 'image/svg+xml', body: PHOTO }));
    await page.goto(ORIGIN + path);
    assert.equal(await page.evaluate(() => typeof Sinsta), 'undefined', 'its scripts are in the page');
    let on = null;
    for (let i = 0; i < 5; i++) {
      if (i) await page.keyboard.press('g');
      const now = on === '.sf-tile' ? '.sf-post' : '.sf-tile'; // (it starts as a grid)
      await page.waitForFunction(([now, on]) => document.querySelector(`${now} .sf-dots`) && !(on && document.querySelector(on)), [now, on]);
      on = now;
      // Its photos in, so that the next layout takes them over; a pill on screen.
      await page.mouse.move(2, 2);
      await page.evaluate((s) => document.querySelector(`${s} .sf-dots`).scrollIntoView({ block: 'center' }), now);
      await page.waitForFunction((s) => [...document.querySelectorAll(`${s} .sf-cell:first-child > img`)].some((p) => p.complete && p.naturalWidth), now);
      await page.waitForTimeout(400);
      const { drawn, wrong, onScreen } = await look();
      const where = `${now}, after ${i} switches`;
      assert.ok(drawn > 1, where);
      assert.deepEqual(wrong, [], where);
      assert.ok(onScreen.length, `a pill on screen: ${where}`);
      assert.deepEqual((await painted(onScreen)).filter((p) => !p), [], where);
    }
  });
}

// (Instagram's own step back is stopped in its world, from the extension's.)
test('Installed: closing a post opened from the chat box over the page goes back to that page, not to the one before', async () => {
  await freshContext({}, { asInstalled: true });
  await logIn('111');
  accounts['111'].feeds.following = posts('Cm', 'alice', true);
  await page.goto(`${ORIGIN}/direct/inbox/`);
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('#sinsta-surface .sf-tile');
  await openFromChat('/p/Cm0/');
  await page.waitForSelector('#sinsta-reel-player');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => location.pathname !== '/p/Cm0/');
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => location.pathname + location.search), '/?variant=following');
  assert.equal(await page.evaluate(() => !!document.querySelector('.ig-chat-post')), false);
  await page.evaluate(() => window.history.back());
  await page.waitForFunction(() => location.pathname === '/direct/inbox/');
});

test('Installed: a 429 stops requests in a new tab on the same account', async () => {
  await freshContext({}, { asInstalled: true });
  await logIn('111');
  let denied = 0;
  await page.route('**/graphql/query*', route => {
    denied++;
    return route.fulfill({ status: 429, body: '' });
  });
  const paused = 'button[title*="paused background requests"]';
  const notice = tab => tab.getByRole('status').filter({ hasText: 'Instagram asked Here to wait. Reload this tab after' }).waitFor({ timeout: 8000 });
  await page.goto(ORIGIN + '/?variant=following');
  await notice(page);
  await page.click('#sinsta-bar .sinsta-gear');
  await page.waitForSelector(paused, { state: 'attached', timeout: 8000 });
  assert.ok(denied);
  const second = await newTab();
  const sent = [];
  second.on('request', req => {
    if (['xhr', 'fetch'].includes(req.resourceType())) sent.push(new URL(req.url()).pathname);
  });
  await second.goto(ORIGIN + '/?variant=favorites');
  await notice(second);
  await second.click('#sinsta-bar .sinsta-gear');
  await second.waitForSelector(paused, { state: 'attached', timeout: 8000 });
  assert.deepEqual(sent, []);
  await second.close();
});
