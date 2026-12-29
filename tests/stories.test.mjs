// What the stories row on Following and Favourites shows, and what a
// profile's picture opens, in Playwright's
// Firefox, with the extension's content scripts on a stand-in for
// instagram.com (stand-in.mjs).
//
// Usage: cd tests && npm ci && npx playwright install firefox && npm test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, accounts, reel, videoReel, highlight, storyViewers, page, freshContext, logIn, settled, requestLog, queryLog, media, FAVS, sendCalls, shareUser, shareGroup, newTab } from './stand-in.mjs';

// The usernames in the stories row once it has settled, watched ones marked.
async function row(view) {
  await page.goto(`${ORIGIN}/?variant=${view}`);
  return settled(() => page.evaluate(() => [...document.querySelectorAll('.sinsta-story')]
    .map((a) => a.title + (a.classList.contains('sinsta-seen') ? ' (watched)' : ''))), 5000);
}

test('Following: unwatched first, then watched, favourites left out', async () => {
  await freshContext(FAVS);
  await logIn('111');
  assert.deepEqual(await row('following'), ['carol', 'alice (watched)']);
});

test('The story name opens the current account’s profile card and clears it on navigation', async () => {
  await freshContext(FAVS);
  await logIn('111');
  accounts['111'].tray = [reel('2', 'carol', { ago: 300 }), reel('1', 'alice', { ago: 600 })];
  assert.deepEqual(await row('following'), ['carol', 'alice']);
  accounts['111'].feeds.home = [media('Cc1', 'carol'), media('Ca1', 'alice')];
  await page.click('.sinsta-story');
  const name = page.locator('#sinsta-viewer .sv-user');
  const card = page.locator('.sinsta-card');
  await name.hover();
  await card.locator('.sinsta-card-stats').hover({ timeout: 4000 });
  assert.equal(await card.locator('.sinsta-card-user').textContent(), 'carol');
  await page.keyboard.press('ArrowRight');
  await viewing('alice');
  await card.waitFor({ state: 'detached' });
  // Playwright's hover scrolls the deck back to its first account.
  await page.waitForSelector('#sinsta-viewer:not(.sv-paused) .sv-user');
  const box = await name.boundingBox();
  await page.mouse.move(box.x + 5, box.y + 5);
  await card.waitFor({ timeout: 4000 });
  assert.equal(await card.locator('.sinsta-card-user').textContent(), 'alice');
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'detached' });
});

test('Favourites: only the favourites', async () => {
  await freshContext();
  await logIn('111');
  assert.deepEqual(await row('favorites'), ['fav_of_a']);
});

test('Following keeps a watched account after the tray drops it', async () => {
  await freshContext(FAVS);
  await logIn('111');
  await row('following');
  accounts['111'].tray = accounts['111'].tray.filter((r) => r.username !== 'alice');
  assert.deepEqual(await row('following'), ['carol', 'alice (watched)']);
});

test('Switching accounts: each sees only its own stories', async () => {
  await freshContext(FAVS);
  await logIn('111');
  assert.deepEqual(await row('following'), ['carol', 'alice (watched)']);
  await logIn('222');
  assert.deepEqual(await row('following'), ['dave']);
  assert.deepEqual(await row('favorites'), ['fav_of_b']);
  // Back on the first account, its remembered watched account is still there.
  accounts['111'].tray = accounts['111'].tray.filter((r) => r.username !== 'alice');
  await logIn('111');
  assert.deepEqual(await row('following'), ['carol', 'alice (watched)']);
});

test('Switching accounts in the page: the row reloads for the new account', async () => {
  await freshContext(FAVS);
  await logIn('111');
  assert.deepEqual(await row('following'), ['carol', 'alice (watched)']);
  await logIn('222');
  await page.evaluate(() => document.body.append(document.createElement('div')));
  const now = await settled(() => page.evaluate(() => [...document.querySelectorAll('.sinsta-story')]
    .map((a) => a.title + (a.classList.contains('sinsta-seen') ? ' (watched)' : ''))), 5000);
  assert.deepEqual(now, ['dave']);
});

test('Switching accounts in the page: the Favourites row reloads for the new account', async () => {
  await freshContext(FAVS);
  await logIn('111');
  assert.deepEqual(await row('favorites'), ['fav_of_a']);
  await logIn('222');
  await page.evaluate(() => document.body.append(document.createElement('div')));
  const now = await settled(() => page.evaluate(() => [...document.querySelectorAll('.sinsta-story')]
    .map((a) => a.title)), 5000);
  assert.deepEqual(now, ['fav_of_b']);
});

test('Switching accounts: watching a story on one account does not mark it watched on the next', async () => {
  await freshContext(FAVS);
  await logIn('111');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGNoIBEwjGoY1TB8NQAAJYSAEGy7FvQAAAAASUVORK5CYII=' /* 16px grey */, 'base64');
  await page.route('**/test/pic/**', (route) => route.fulfill({ contentType: 'image/png', body: png }));
  accounts['111'].tray = [reel('2', 'carol', { ago: 600 })];
  accounts['222'].tray = [reel('4', 'dave', { ago: 600 }), reel('2', 'carol', { ago: 600 })];
  assert.deepEqual(await row('following'), ['carol']);
  await page.click('.sinsta-story');
  await page.waitForSelector('#sinsta-viewer:not(.sv-loading)');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-viewer', { state: 'detached' });
  // Switch in the page while both accounts follow carol.
  await logIn('222');
  await page.evaluate(() => document.body.append(document.createElement('div')));
  const now = await settled(() => page.evaluate(() => [...document.querySelectorAll('.sinsta-story')]
    .map((a) => a.title + (a.classList.contains('sinsta-seen') ? ' (watched)' : ''))), 5000);
  assert.deepEqual(now, ['dave', 'carol']);
});

test('Switching accounts: a story still loading when the account changes is not marked seen on the next', async () => {
  await freshContext(FAVS);
  await logIn('111');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGNoIBEwjGoY1TB8NQAAJYSAEGy7FvQAAAAASUVORK5CYII=' /* 16px grey */, 'base64');
  accounts['111'].tray = [reel('2', 'carol', { ago: 600 })];
  accounts['222'].tray = [reel('4', 'dave', { ago: 600 }), reel('2', 'carol', { ago: 600 })];
  assert.deepEqual(await row('following'), ['carol']);
  let release;
  let held = false;
  await page.route('**/test/pic/2001.jpg', async (route) => {
    if (!held) { held = true; await new Promise((r) => { release = r; }); }
    await route.fulfill({ contentType: 'image/png', body: png });
  });
  await page.click('.sinsta-story');
  for (let i = 0; i < 100 && !release; i++) await page.waitForTimeout(50);
  assert.ok(release, 'the story image was asked for');
  // Switch while the story is still loading, then let it show.
  await logIn('222');
  release();
  await page.waitForSelector('#sinsta-viewer:not(.sv-loading)');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-viewer', { state: 'detached' });
  const now = await settled(() => page.evaluate(() => [...document.querySelectorAll('.sinsta-story')]
    .map((a) => a.title + (a.classList.contains('sinsta-seen') ? ' (watched)' : ''))), 5000);
  assert.deepEqual(now, ['dave', 'carol']);
});

// Instagram lists your favourites nowhere: the list is kept from what the
// home feeds' posts say (favourites.js).
const favPages = () => queryLog.filter((q) => q.vars && q.vars.variant === 'favorites');
const startNote = () => page.evaluate(() => JSON.parse(localStorage.getItem('sinsta-favourites-started') || '{}')['111'] || {});
async function untilStarted() {
  for (let i = 0; i < 100 && !(await startNote()).posts; i++) await page.waitForTimeout(100);
  assert.equal((await startNote()).posts, 150);
}

// The row on Favourites, once `name` is in it.
async function favRowWith(name) {
  await page.goto(`${ORIGIN}/?variant=favorites`);
  await page.waitForSelector(`.sinsta-story[title="${name}"]`, { state: 'attached', timeout: 10000 });
  return page.evaluate(() => [...document.querySelectorAll('.sinsta-story')].map((a) => a.title));
}
const storedFavs = (id = '111') => page.evaluate((k) => JSON.parse(localStorage.getItem('sinsta-favourites-by-account') || '{}')[k] || {}, id);

// A favourite whose only post is further down Favourites than a short page
// reaches, and whose story Instagram's tray leaves out.
function farFavourite() {
  const acc = accounts['111'];
  acc.tray.push(reel('6', 'late_fav', { ago: 300 }));
  acc.cut = ['6'];
  acc.favourites = ['3', '6'];
  acc.feeds.favorites = [...Array.from({ length: 60 }, (_, i) => media(`Cf${i}`, 'fav_of_a', { ago: 100 + i })), media('Cl1', 'late_fav', { ago: 9000 })];
}

test('Favourites list: one never started comes from one long page of Favourites, asked for once', async () => {
  await freshContext();
  await logIn('111');
  farFavourite();
  // Following's own posts say carol is no favourite: the list still starts.
  accounts['111'].feeds.following = [media('Cc1', 'carol', { ago: 100 })];
  await page.goto(`${ORIGIN}/?variant=following`);
  await untilStarted();
  assert.deepEqual(favPages().map((q) => q.vars.first), [150]);
  assert.deepEqual(await row('following'), ['carol', 'alice (watched)']);
  // Started, it is kept: a reload asks no more.
  await page.waitForTimeout(4000);
  assert.equal(favPages().length, 1);
  assert.ok(!requestLog.some((r) => r.path.includes('feed_favorites')));
  assert.deepEqual(await favRowWith('late_fav'), ['late_fav', 'fav_of_a']);
});

test('Favourites list: one started by 2.2.0, from a short page, is started again', async () => {
  await freshContext({ ...FAVS, 'sinsta-favourites-started': { 111: true } });
  await logIn('111');
  farFavourite();
  accounts['111'].feeds.following = [media('Cc1', 'carol', { ago: 100 })];
  await page.goto(`${ORIGIN}/?variant=following`);
  await untilStarted();
  assert.deepEqual(await favRowWith('late_fav'), ['late_fav', 'fav_of_a']);
});

test('Favourites list: a start that failed is not tried again at the next load', async () => {
  await freshContext();
  await logIn('111');
  accounts['111'].feeds.favorites = null;
  accounts['111'].feeds.following = [media('Cc1', 'carol', { ago: 100 })];
  await page.goto(`${ORIGIN}/?variant=following`);
  for (let i = 0; i < 100 && !favPages().length; i++) await page.waitForTimeout(100);
  await page.waitForTimeout(1000);
  const tried = favPages().length; // each of the feed's query ids, once
  assert.ok(tried > 0);
  assert.ok((await startNote()).triedAt);
  await page.reload();
  await page.waitForTimeout(5000);
  assert.equal(favPages().length, tried);
});

test('Favourites list: another tab, open since before it started, keeps what that found', async () => {
  await freshContext({ ...FAVS, 'sinsta-favourites-started': {} });
  await logIn('111');
  farFavourite();
  await page.goto(`${ORIGIN}/explore/`);
  await page.waitForTimeout(500);
  const other = await newTab();
  await other.goto(`${ORIGIN}/?variant=following`);
  await untilStarted();
  await other.close();
  assert.deepEqual(await storedFavs(), { 3: 'fav_of_a', 6: 'late_fav' });
  // The older tab hears of carol, and saves.
  await page.evaluate(() => Sinsta.favourites.set('2', 'carol', true));
  for (let i = 0; i < 100 && !(await storedFavs())[2]; i++) await page.waitForTimeout(100);
  assert.deepEqual(await storedFavs(), { 2: 'carol', 3: 'fav_of_a', 6: 'late_fav' });
});

test('Favourites list: another account logging in while it starts gets none of it', async () => {
  await freshContext();
  await logIn('111');
  farFavourite();
  accounts['111'].feeds.following = [media('Cc1', 'carol', { ago: 100 })];
  let answer;
  accounts['111'].favsGate = new Promise((r) => { answer = r; });
  await page.goto(`${ORIGIN}/?variant=following`);
  for (let i = 0; i < 100 && !favPages().length; i++) await page.waitForTimeout(100);
  assert.equal(favPages().length, 1);
  await logIn('222');
  answer();
  await page.waitForTimeout(1000);
  assert.deepEqual(await storedFavs('222'), {});
  assert.equal((await startNote()).posts, undefined);
});

test('Favourites: one heard of after the row loaded gets its stories at once, and only its own are asked for', async () => {
  await freshContext(FAVS);
  await logIn('111');
  farFavourite();
  // Its post comes once the row's own request is out.
  const asked = () => queryLog.filter((q) => q.vars && q.vars.reel_ids_arr).map((q) => q.vars.reel_ids_arr);
  accounts['111'].feeds.favorites = [media('Cf1', 'fav_of_a', { ago: 100 }), media('Cl1', 'late_fav', { ago: 200 })];
  accounts['111'].favsGate = (async () => {
    for (let i = 0; i < 100 && !asked().length; i++) await new Promise((r) => setTimeout(r, 50));
  })();
  assert.deepEqual(await favRowWith('late_fav'), ['late_fav', 'fav_of_a']);
  assert.deepEqual(asked(), [['3'], ['6']]);
});

test('Favourites: once Instagram has pushed back, their stories are not asked for again', async () => {
  await freshContext(FAVS);
  await logIn('111');
  accounts['111'].blocked = true;
  await page.goto(`${ORIGIN}/?variant=favorites`);
  await page.waitForTimeout(3000);
  assert.ok(queryLog.filter((q) => q.vars && q.vars.reel_ids_arr).length <= 1);
});

test('Favourites list: what the posts in Following say about their authors updates it', async () => {
  await freshContext(FAVS);
  await logIn('111');
  // Made carol a favourite and fav_of_a not, in Instagram's app.
  accounts['111'].favourites = ['2'];
  accounts['111'].feeds.following = [media('Cc1', 'carol', { ago: 100 }), media('Cf1', 'fav_of_a', { ago: 200 })];
  assert.deepEqual(await row('following'), ['fav_of_a', 'alice (watched)']);
  assert.deepEqual(await row('favorites'), ['carol']);
});

test('Favourites list: only the home feeds and profile cards are believed, not Explore', async () => {
  await freshContext(FAVS);
  await logIn('111');
  // Explore's posts may say "not a favourite" whatever the truth.
  const m = media('Ex1', 'fav_of_a', { ago: 100 });
  m.user.friendship_status.is_feed_favorite = false;
  accounts['111'].explore = [m];
  await page.goto(`${ORIGIN}/explore/`);
  await page.waitForSelector('#sinsta-surface .sf-tile');
  await page.waitForTimeout(500);
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('sinsta-favourites-by-account'))['111']);
  assert.deepEqual(kept, { 3: 'fav_of_a' });
});

// Clicks the profile picture on a profile; what the viewer then shows.
async function openFromProfile(username) {
  await page.goto(`${ORIGIN}/${username}/`);
  await page.click('header img');
  await page.waitForTimeout(1000);
  return page.evaluate(() => ({
    viewer: !!document.querySelector('#sinsta-viewer'),
    user: document.querySelector('#sinsta-viewer .sv-user')?.textContent ?? null,
    // Cards of other accounts: the account on stage has one of its own.
    cards: [...document.querySelectorAll('#sinsta-viewer .sv-peek-avatar')].filter((a) => a.alt !== document.querySelector('#sinsta-viewer .sv-user').textContent).length,
    instagramGotClick: window.__igClicks > 0,
    path: location.pathname,
  }));
}

test('Profile picture opens the story in the extension viewer, without a carousel', async () => {
  await freshContext();
  await logIn('111');
  assert.deepEqual(await openFromProfile('carol'),
    { viewer: true, user: 'carol', cards: 0, instagramGotClick: false, path: '/stories/carol/2001/' });
});

test('Title: the story on stage, then the profile\'s own again', async () => {
  await freshContext();
  await logIn('111');
  await openFromProfile('carol');
  await page.waitForFunction(() => document.title === "carol's story • Instagram");
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.title === 'carol (@carol) • Instagram photos and videos');
});

test('Profile picture without a story: the click goes on to Instagram', async () => {
  await freshContext();
  await logIn('111');
  assert.deepEqual(await openFromProfile('nostory'),
    { viewer: false, user: null, cards: 0, instagramGotClick: true, path: '/nostory/' });
});

test('A click outside the story closes the viewer; on the story, it does not', async () => {
  await freshContext();
  await logIn('111');
  await openFromProfile('carol');
  const isOpen = () => page.evaluate(() => !!document.querySelector('#sinsta-viewer'));
  // The left of the story: back, which on the first story stays put.
  const box = await page.locator('#sinsta-viewer .sv-stage').boundingBox();
  await page.mouse.click(box.x + 10, box.y + box.height / 2);
  assert.equal(await isOpen(), true);
  await page.mouse.click(10, box.y + box.height / 2);
  assert.equal(await isOpen(), false);
});

test('Pinch-zoomed in, scrolling pans the page rather than turning the carousel', async () => {
  await freshContext();
  await logIn('111');
  await openFromProfile('carol');
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, 'scale', { configurable: true, get: () => 2 });
    visualViewport.dispatchEvent(new Event('resize'));
  });
  const viewer = () => page.evaluate(() => {
    const v = document.querySelector('#sinsta-viewer');
    return { overflowX: getComputedStyle(v).overflowX, overscroll: getComputedStyle(v).overscrollBehaviorX, left: v.scrollLeft };
  });
  const before = await viewer();
  assert.equal(before.overflowX, 'hidden');
  assert.equal(before.overscroll, 'auto'); // contain would stop the pan
  // A mouse wheel (in lines), which the viewer otherwise turns itself.
  const prevented = await page.evaluate(() => {
    const e = new WheelEvent('wheel', { deltaY: 3, deltaMode: 1, bubbles: true, cancelable: true });
    document.querySelector('#sinsta-viewer .sv-stage').dispatchEvent(e);
    return e.defaultPrevented;
  });
  assert.equal(prevented, false);
  await page.waitForTimeout(600);
  assert.equal((await viewer()).left, before.left);
});

test('Name, buttons and reply box show only while the story is hovered', async () => {
  await freshContext();
  await logIn('111');
  await openFromProfile('carol');
  const opacity = () => page.evaluate(() => ['.sv-top', '.sv-foot']
    .map((s) => getComputedStyle(document.querySelector(`#sinsta-viewer ${s}`)).opacity).join());
  await page.mouse.move(5, 5);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#sinsta-viewer .sv-top')).opacity === '0');
  assert.equal(await opacity(), '0,0');
  await page.hover('#sinsta-viewer .sv-stage');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('#sinsta-viewer .sv-foot')).opacity === '1');
  assert.equal(await opacity(), '1,1');
});

test('Video story: seekbar and playback speed', async () => {
  await freshContext();
  await logIn('111');
  accounts['111'].tray = [videoReel('6', 'vid')];
  accounts['111'].favourites = [];
  assert.deepEqual(await row('following'), ['vid']);
  await page.click('.sinsta-story');
  const clock = page.locator('#sinsta-viewer .sinsta-clock');
  await clock.filter({ hasText: '/ 0:04' }).waitFor();
  const speed = page.locator('#sinsta-viewer .sinsta-speed');
  const rate = () => page.evaluate(() => document.querySelector('#sinsta-viewer video').playbackRate);
  assert.equal(await speed.textContent(), '1×');
  await speed.click();
  assert.equal(await speed.textContent(), '1.5×');
  assert.equal(await rate(), 1.5);
  await page.keyboard.press('>');
  assert.ok(Math.abs(await rate() - 1.6) < 0.00001);
  await page.keyboard.press('<');
  assert.equal(await speed.textContent(), '1.5×');
  await speed.click();
  assert.equal(await speed.textContent(), '1×');
  const slider = page.locator('#sinsta-viewer .sinsta-speed-slider');
  await speed.hover();
  const button = await speed.boundingBox();
  const track = await slider.boundingBox();
  assert.ok(Math.abs(track.x + track.width - button.x) < 1);
  assert.ok(Math.abs(track.y + track.height / 2 - button.y - button.height / 2) < 1);
  await page.mouse.move(track.x + track.width / 2, button.y + button.height / 2, { steps: 5 });
  assert.ok(await slider.isVisible());
  await slider.click({ position: { x: 4, y: 15 } });
  assert.equal(await speed.textContent(), '0.5×');
  await speed.click();
  assert.equal(await speed.textContent(), '1×');
  await speed.click();
  assert.equal(await speed.textContent(), '0.5×');
  assert.equal(await rate(), 0.5);
  await page.mouse.move(1, 1);
  await slider.waitFor({ state: 'hidden', timeout: 1000 });
  // Clicking the seekbar at three quarters seeks there.
  const box = await page.locator('#sinsta-viewer .sinsta-seek').boundingBox();
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2);
  const t = await page.evaluate(() => document.querySelector('#sinsta-viewer video').currentTime);
  assert.ok(t > 2.5 && t < 3.5, `seeked to ${t}`);
  // Seeking doesn't move on to another story or close the viewer.
  assert.equal(await page.locator('#sinsta-viewer').count(), 1);
  await clock.filter({ hasText: /^0:0[23] \/ 0:04$/ }).waitFor({ timeout: 1000 });
});

test('Video story: only crossing above 1× turns on sound when enabled', async () => {
  await freshContext({ 'sinsta-settings': { unmuteOnSpeedUp: true } });
  await logIn('111');
  accounts['111'].tray = [videoReel('6', 'vid')];
  accounts['111'].favourites = [];
  assert.deepEqual(await row('following'), ['vid']);
  await page.click('.sinsta-story');
  const muted = () => page.locator('#sinsta-viewer video').evaluate(v => v.muted);
  await page.keyboard.press('<');
  assert.equal(await muted(), true);
  await page.keyboard.press('>');
  assert.equal(await muted(), true);
  await page.keyboard.press('>');
  assert.equal(await muted(), false);
  await page.keyboard.press('m');
  await page.keyboard.press('>');
  assert.equal(await muted(), true);
});

test('Video story: reset speed for each story from the same account', async () => {
  await freshContext({ 'sinsta-settings': { resetSpeed: true } });
  await logIn('111');
  const r = videoReel('6', 'vid');
  r.items.push({
    ...r.items[0], pk: '6002', id: '6002',
    video_versions: [{ width: 90, height: 160, url: `${ORIGIN}/test/vid/story-7.mp4` }],
  });
  accounts['111'].tray = [r];
  accounts['111'].favourites = [];
  assert.deepEqual(await row('following'), ['vid']);
  await page.click('.sinsta-story');
  const speed = page.locator('#sinsta-viewer .sinsta-speed');
  const video = page.locator('#sinsta-viewer video');
  await speed.click();
  assert.equal(await video.evaluate(v => v.playbackRate), 1.5);
  assert.equal(await video.evaluate(v => v.muted), true);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => location.pathname === '/stories/vid/6002/' &&
    document.querySelector('#sinsta-viewer:not(.sv-loading) video')?.readyState >= 2);
  assert.equal(await speed.textContent(), '1×');
  assert.equal(await video.evaluate(v => v.playbackRate), 1);
});

test('Video story: with Mute again for each post or story on, unmuting lasts only for that story', async () => {
  await freshContext({ 'sinsta-settings': { autoRemute: true } });
  await logIn('111');
  const r = videoReel('6', 'vid');
  r.items.push({
    ...r.items[0], pk: '6002', id: '6002',
    video_versions: [{ width: 90, height: 160, url: `${ORIGIN}/test/vid/story-7.mp4` }],
  });
  accounts['111'].tray = [r];
  accounts['111'].favourites = [];
  assert.deepEqual(await row('following'), ['vid']);
  const muted = () => page.evaluate(() => document.querySelector('#sinsta-viewer video')?.muted);
  const shown = (id) => page.waitForFunction((pk) => {
    const v = document.querySelector('#sinsta-viewer video');
    return location.pathname === `/stories/vid/${pk}/` && v && v.readyState >= 2 && !v.paused;
  }, id);
  const open = async () => {
    await page.click('.sinsta-story');
    await shown('6001');
  };
  await open();
  assert.equal(await muted(), true);
  await page.keyboard.press('m');
  assert.equal(await muted(), false);
  // The next story starts muted again.
  await page.keyboard.press('ArrowRight');
  await shown('6002');
  assert.equal(await muted(), true);
  await page.keyboard.press('m');
  assert.equal(await muted(), false);
  // Closing the viewer while unmuted returns to muted browsing: turning the
  // setting off after closing still opens the next story muted.
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-viewer', { state: 'detached' });
  await page.click('#sinsta-bar .sinsta-gear');
  await page.click('#sinsta-settings input[name=autoRemute]');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sinsta-settings')).autoRemute), false);
  await page.keyboard.press('Escape');
  await open();
  assert.equal(await muted(), true);
  // With the setting off, sound stays on from one story to the next.
  await page.keyboard.press('m');
  assert.equal(await muted(), false);
  // (A click, a user gesture like a person's, lets the next video start with sound.)
  const box = await page.locator('#sinsta-viewer .sv-stage').boundingBox();
  await page.mouse.click(box.x + box.width * 0.8, box.y + box.height / 2);
  await shown('6002');
  assert.equal(await muted(), false);
});

test('Your own story: how many saw, liked and replied, and who', async () => {
  await freshContext();
  await logIn('111');
  accounts['111'].tray = [reel('111', 'me_myself', { ago: 120 }), reel('2', 'carol', { ago: 600 })];
  accounts['111'].favourites = [];
  // 25 viewers, in two pages; the one who liked comes after the first page.
  storyViewers['111001'] = [
    { username: 'eve', reply: 'nice' },
    ...Array.from({ length: 21 }, (_, i) => ({ username: `v${i}` })),
    { username: 'bob', liked: true },
    { username: 'zed', liked: true, reply: 'wow' },
    { username: 'last' },
  ];
  assert.deepEqual(await row('following'), ['me_myself', 'carol']);
  await page.click('.sinsta-story');
  const pill = page.locator('#sinsta-viewer .sv-seen');
  // Every page is read, so the counts are whole (the second page comes a
  // moment later: requests are paced).
  await pill.waitFor();
  const counts = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-viewer .sv-seen .sv-stat')]
    .map((s) => (s.hidden ? '-' : `${s.title} ${s.textContent}`)));
  await page.waitForFunction(() => [...document.querySelectorAll('#sinsta-viewer .sv-seen .sv-stat')]
    .map((s) => (s.hidden ? '-' : `${s.title} ${s.textContent}`)).join('|') === 'Viewers 25|Likes 2|Replies 2', null, { timeout: 5000 });
  assert.deepEqual(await counts(), ['Viewers 25', 'Likes 2', 'Replies 2']);
  const foot = () => page.evaluate(() => ({
    reply: !document.querySelector('#sinsta-viewer .sv-reply').hidden,
    like: !document.querySelector('#sinsta-viewer .sv-like').hidden,
    pill: !document.querySelector('#sinsta-viewer .sv-seen').hidden,
  }));
  assert.deepEqual(await foot(), { reply: false, like: false, pill: true });

  // V opens the list beside the story: likers first, then Instagram's order.
  await page.keyboard.press('v');
  const names = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-viewer .sv-viewer a')].map((a) => a.textContent));
  const panel = page.locator('#sinsta-viewer .sv-viewers');
  await panel.waitFor();
  const list = await names();
  assert.equal(list.length, 25);
  assert.deepEqual(list.slice(0, 4), ['bob', 'zed', 'eve', 'v0']);
  const [stage, side] = await Promise.all([page.locator('#sinsta-viewer .sv-stage').boundingBox(), panel.boundingBox()]);
  assert.ok(side.x >= stage.x + stage.width, 'beside the story, not over it');
  assert.equal(await page.locator('#sinsta-viewer .sv-viewer', { hasText: 'zed' }).locator('.sv-viewer-reply').textContent(), 'wow');
  // The filters. Clicked with the mouse: Playwright's own click scrolls the
  // panel into view, which turns the carousel (the viewer scrolls sideways).
  const tab = (n) => ({
    click: async () => {
      const b = await page.locator('#sinsta-viewer .sv-tab').nth(n).boundingBox();
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    },
  });
  assert.deepEqual(await page.locator('#sinsta-viewer .sv-tab').allTextContents(), ['All25', '2', '2']);
  await tab(1).click();
  assert.deepEqual(await names(), ['bob', 'zed']);
  await tab(2).click();
  assert.deepEqual(await names(), ['zed', 'eve']);
  await tab(0).click();

  // A click on the story closes the list, not the viewer, and doesn't move on.
  await page.mouse.click(stage.x + stage.width * 0.8, stage.y + 100);
  assert.equal(await panel.isHidden(), true);
  assert.equal(await page.locator('#sinsta-viewer .sv-user').textContent(), 'me_myself');
  // The pill opens it again; Esc closes only the list.
  await page.hover('#sinsta-viewer .sv-stage');
  await pill.click();
  assert.equal(await panel.isVisible(), true);
  await page.keyboard.press('Escape');
  assert.equal(await panel.isHidden(), true);
  assert.equal(await page.locator('#sinsta-viewer').count(), 1);

  // Someone else's story: the heart, no pill, and V does nothing.
  await page.keyboard.press('ArrowRight');
  await page.locator('#sinsta-viewer .sv-user', { hasText: 'carol' }).waitFor();
  assert.deepEqual(await foot(), { reply: false, like: true, pill: false });
  await page.keyboard.press('v');
  assert.equal(await panel.isHidden(), true);
});

test('Viewer: each story has its own address, and Back and Forward go through them', async () => {
  await freshContext();
  await logIn('111');
  accounts['111'].tray = [reel('111', 'me_myself', { ago: 120 }), reel('2', 'carol', { ago: 600 })];
  accounts['111'].favourites = [];
  storyViewers['111001'] = [{ username: 'eve', liked: true }];
  assert.deepEqual(await row('following'), ['me_myself', 'carol']);
  const where = () => page.evaluate(() => location.pathname + location.search);
  const user = (u) => page.locator('#sinsta-viewer .sv-user', { hasText: u }).waitFor();
  const panel = page.locator('#sinsta-viewer .sv-viewers');
  await page.evaluate(() => {
    window.__igPops = 0;
    addEventListener('popstate', () => window.__igPops++);
  });
  await page.click('.sinsta-story');
  await user('me_myself');
  await page.waitForFunction(() => location.pathname === '/stories/me_myself/111001/');
  // The list of viewers is a step of its own.
  await page.keyboard.press('v');
  await panel.waitFor();
  await page.keyboard.press('ArrowRight');
  await user('carol');
  assert.equal(await where(), '/stories/carol/2001/');
  await page.evaluate(() => history.back());
  await user('me_myself');
  await panel.waitFor();
  // Closing the list is a step too: Back opens it again.
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });
  assert.equal(await where(), '/stories/me_myself/111001/');
  await page.evaluate(() => history.back());
  await panel.waitFor();
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });
  // Closing the viewer is a step onto the row's address: Back reopens it
  // on the story it closed on.
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-viewer', { state: 'detached' });
  assert.equal(await where(), '/?variant=following');
  await page.evaluate(() => history.back());
  await user('me_myself');
  assert.equal(await where(), '/stories/me_myself/111001/');
  await page.evaluate(() => history.forward());
  await page.waitForSelector('#sinsta-viewer', { state: 'detached' });
  assert.equal(await where(), '/?variant=following');
  assert.equal(await page.evaluate(() => window.__igPops), 0);
});

// ---- Links to stories -------------------------------------------------------

const where = () => page.evaluate(() => location.pathname + location.search);
const viewing = (u) => page.locator('#sinsta-viewer .sv-user', { hasText: u }).waitFor();

test('A link to stories opens them in the extension viewer, over the profile', async () => {
  await freshContext();
  await logIn('111');
  await page.goto(`${ORIGIN}/stories/carol/`);
  await viewing('carol');
  assert.equal(await where(), '/stories/carol/2001/');
  // Instagram's page went to the profile first; closing leaves it.
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-viewer', { state: 'detached' });
  assert.equal(await where(), '/carol/');
});

test('A link to one story opens on that story', async () => {
  await freshContext();
  await logIn('111');
  const carol = accounts['111'].tray.find((r) => r.user.username === 'carol');
  carol.items.push({ ...carol.items[0], pk: '2002', id: '2002', taken_at: carol.items[0].taken_at + 60 });
  await page.goto(`${ORIGIN}/stories/carol/2002/`);
  await viewing('carol');
  await page.waitForFunction(() => location.pathname === '/stories/carol/2002/');
});

test('A link to stories followed from a page: the viewer opens over that page', async () => {
  await freshContext();
  await logIn('111');
  await row('following');
  await page.evaluate(() => {
    history.pushState({}, '', '/stories/carol/');
    document.querySelector('main').outerHTML = '<section class="ig-stories"></section>';
  });
  await viewing('carol');
  assert.equal(await where(), '/stories/carol/2001/');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-viewer', { state: 'detached' });
  assert.equal(await where(), '/?variant=following');
});

// What is open, and whether the page under it is locked.
const covers = () => page.evaluate(() => ({
  player: !!document.querySelector('#sinsta-reel-player'),
  viewer: !!document.querySelector('#sinsta-viewer'),
  locked: document.documentElement.classList.contains('sinsta-viewing'),
  path: location.pathname,
}));

test('Profile picture, then a post before the story is in: the story doesn\'t come once it is closed', async () => {
  await freshContext({ 'sinsta-surface': { layout: 'grid', cols: { profile: 3 } } });
  await logIn('111');
  accounts['111'].posts = { carol: [media('Pc1', 'carol')] };
  await page.goto(`${ORIGIN}/carol/`);
  await page.waitForSelector('main #sinsta-surface .sf-tile');
  // The story takes a while to come: it is still on its way as the post opens and closes.
  await page.route(/instagram\.com\/(api|graphql)\//, async (r) => {
    await new Promise((done) => setTimeout(done, 1500));
    await r.fallback().catch(() => {});
  });
  await page.click('header img');
  await page.click('.sf-tile[href="/p/Pc1/"]');
  await page.waitForSelector('#sinsta-reel-player');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  assert.equal(await page.evaluate(() => location.pathname), '/carol/');
  await page.waitForTimeout(4000);
  assert.deepEqual(await covers(), { player: false, viewer: false, locked: false, path: '/carol/' });
});

test('A story opening over a post takes its place, and the page stays locked until the story closes', async () => {
  await freshContext({ 'sinsta-surface': { layout: 'grid', cols: { following: 3 } } });
  await logIn('111');
  accounts['111'].feeds.following = [media('Fc1', 'carol'), media('Fc2', 'alice')];
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('.sf-tile');
  // A link to a post, then from it a link to stories, as Instagram's router follows them.
  await page.evaluate(() => {
    history.pushState({}, '', '/p/Fc1/');
    document.querySelector('main').outerHTML = '<main><div class="ig-post"><article><img alt=""></article></div></main>';
  });
  await page.waitForSelector('#sinsta-reel-player');
  await page.evaluate(() => {
    history.pushState({}, '', '/stories/carol/');
    document.querySelector('main').outerHTML = '<section class="ig-stories"></section>';
  });
  await viewing('carol');
  assert.deepEqual(await covers(), { player: false, viewer: true, locked: true, path: '/stories/carol/2001/' });
  // What Instagram's router hears from here on: nothing, as all of it is ours.
  await page.evaluate(() => {
    window.__igPops = [];
    addEventListener('popstate', () => window.__igPops.push(location.pathname));
  });
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-viewer', { state: 'detached' });
  await page.waitForTimeout(500);
  // Back on the post, as before the link.
  await page.waitForSelector('#sinsta-reel-player');
  assert.deepEqual(await covers(), { player: true, viewer: false, locked: true, path: '/p/Fc1/' });
  assert.deepEqual(await page.evaluate(() => window.__igPops), []);
  // Then out of the post to where its link was followed from; Forward goes
  // back through the post to the story.
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-reel-player', { state: 'detached' });
  await page.waitForTimeout(500);
  assert.deepEqual(await covers(), { player: false, viewer: false, locked: false, path: '/' });
  await page.evaluate(() => history.forward());
  await page.waitForSelector('#sinsta-reel-player');
  await page.evaluate(() => history.forward());
  await viewing('carol');
  assert.deepEqual(await covers(), { player: false, viewer: true, locked: true, path: '/stories/carol/2001/' });
  // Escape twice at once closes both, the post before it is showing again.
  await page.evaluate(() => {
    for (let i = 0; i < 2; i++) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(1000);
  assert.deepEqual(await covers(), { player: false, viewer: false, locked: false, path: '/' });
});

test('A link to stories there are none of is left to Instagram', async () => {
  await freshContext();
  await logIn('111');
  await page.goto(`${ORIGIN}/stories/nostory/`);
  await page.waitForFunction(() => location.pathname === '/stories/nostory/' && history.length === 2);
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-viewer')), false);
  assert.equal(await where(), '/stories/nostory/');
});

test('Scrubbing a side card to a story whose picture isn\'t in yet keeps the one showing behind it until it is', async () => {
  await freshContext();
  await logIn('111');
  const dan = reel('6', 'dan', { ago: 900 });
  for (const n of ['002', '003']) {
    dan.items.push({ ...dan.items[0], pk: `6${n}`, id: `6${n}`, image_versions2: { candidates: [{ width: 1080, height: 1920, url: `${ORIGIN}/test/pic/6${n}.jpg` }] } });
  }
  accounts['111'].tray = [reel('2', 'carol', { ago: 600 }), dan];
  accounts['111'].favourites = [];
  // Every picture a real one; dan's last held back until let go.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGNoIBEwjGoY1TB8NQAAJYSAEGy7FvQAAAAASUVORK5CYII=' /* 16px grey */, 'base64');
  let letGo;
  const held = new Promise((r) => { letGo = r; });
  await page.route('**/test/pic/**', async (route) => {
    if (route.request().url().endsWith('/6003.jpg')) await held;
    route.fulfill({ contentType: 'image/png', body: png });
  });
  assert.deepEqual(await row('following'), ['carol', 'dan']);
  await page.click('.sinsta-story');
  const card = '#sinsta-viewer .sv-peek:not(.sv-peek-off):not(.sv-peek-centre)';
  await page.waitForSelector(card);
  const src = (s) => document.querySelector(`${s} .sv-peek-img`).getAttribute('src');
  const stage = await page.locator('#sinsta-viewer .sv-stage').boundingBox();
  const box = await page.locator(card).boundingBox();
  const y = box.y + box.height / 2;
  await page.mouse.move(Math.max(box.x, stage.x + stage.width) + 2, y);
  await page.waitForSelector('#sinsta-viewer .sv-peek-open-r');
  await page.waitForTimeout(600); // fanned out
  const open = await page.locator(card).boundingBox();
  const a = Math.max(open.x, stage.x + stage.width);
  const b = open.x + open.width;
  await page.mouse.move(a + (b - a) * 0.5, y); // the second story
  await page.waitForFunction((s) => document.querySelector(`${s} .sv-peek-img`).getAttribute('src').endsWith('6002.jpg'), card);
  await page.mouse.move(b - 2, y); // the third, not in yet
  // It goes in as it loads (blurry first, a progressive JPEG), with the
  // second behind it until it is in.
  // A copy drawn from it, not loaded again: what is behind is painted.
  const behind = (s) => {
    const c = document.querySelector(`${s} canvas.sr-still`);
    return c && c.nextElementSibling?.classList.contains('sv-peek-img') && [...c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data].join();
  };
  await page.waitForFunction((s) => document.querySelector(`${s} .sv-peek-img`).getAttribute('src').endsWith('6003.jpg'), card);
  assert.equal(await page.evaluate(behind, card), '128,128,128,255');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(behind, card), '128,128,128,255');
  letGo();
  await page.waitForFunction((s) => !document.querySelector(`${s} canvas`), card);
});

test('A card per story: C gives each story a card, and scrolling goes through them, across accounts', async () => {
  await freshContext();
  await logIn('111');
  const dan = reel('6', 'dan', { ago: 600 });
  for (const n of ['002', '003']) {
    dan.items.push({ ...dan.items[0], pk: `6${n}`, id: `6${n}`, image_versions2: { candidates: [{ width: 1080, height: 1920, url: `${ORIGIN}/test/pic/6${n}.jpg` }] } });
  }
  accounts['111'].tray = [dan, reel('2', 'carol', { ago: 900 })];
  accounts['111'].favourites = [];
  assert.deepEqual(await row('following'), ['dan', 'carol']);
  await page.click('.sinsta-story');
  await page.waitForFunction(() => location.pathname === '/stories/dan/6001/');
  await page.waitForSelector('#sinsta-viewer .sv-peek:not(.sv-peek-off)');
  // The pictures on the cards to the right of the stage, nearest first.
  const right = () => settled(() => page.evaluate(() => {
    const mid = document.querySelector('#sinsta-viewer .sv-stage').getBoundingClientRect();
    return [...document.querySelectorAll('#sinsta-viewer .sv-peek:not(.sv-peek-off)')]
      .map((c) => [c.getBoundingClientRect(), c.querySelector('.sv-peek-img').getAttribute('src') || ''])
      .filter(([r]) => r.x + r.width / 2 > mid.x + mid.width / 2)
      .sort(([a], [b]) => a.x - b.x)
      .map(([, src]) => src.match(/(\d+)\.jpg/)?.[1]);
  }), 3000);
  assert.equal((await right())[0], '2001'); // a card per account
  await page.keyboard.press('c');
  assert.deepEqual((await right()).slice(0, 3), ['6002', '6003', '2001']);
  // Above the stage, in place of its bars, the rail: a bar per account, a
  // stretch per story, its middle over the stage's; the label of the account
  // on stage, and of the others. Every side card shows its account's picture;
  // its dots, only where the account changes.
  const rail = () => page.evaluate(() => {
    const v = document.querySelector('#sinsta-viewer');
    const mid = (e) => { const r = e.getBoundingClientRect(); return Math.round(r.x + r.width / 2); };
    const tags = [...v.querySelectorAll('.sv-rail-tag:not([hidden])')];
    return {
      bars: !!v.querySelector('.sv-bars').offsetParent,
      segs: [...v.querySelectorAll('.sv-rail-seg')].map((s) => s.offsetWidth),
      at: tags.filter((t) => !t.classList.contains('sv-rail-other')).map((t) => t.textContent),
      others: tags.filter((t) => t.classList.contains('sv-rail-other')).map((t) => t.textContent),
      centred: Math.abs(mid(v.querySelector('.sv-rail-mark')) - mid(v.querySelector('.sv-stage'))) <= 1,
      pictured: [...v.querySelectorAll('.sv-peek:not(.sv-peek-off):not(.sv-peek-centre) .sv-peek-avatar')].every((a) => a.offsetParent),
      dotted: [...v.querySelectorAll('.sv-peek:not(.sv-peek-off)')].filter((c) => c.querySelector('.sv-peek-dots').offsetParent)
        .map((c) => c.querySelector('.sv-peek-img').getAttribute('src').match(/(\d+)\.jpg/)?.[1]),
    };
  });
  assert.deepEqual(await rail(), { bars: false, segs: [72, 24], at: ['dan'], others: ['carol'], centred: true, pictured: true, dotted: ['2001'] });
  // A notch of a mouse wheel (Firefox: lines), then wait for it to settle.
  const notch = async (dy, path) => {
    await page.evaluate((dy) => document.querySelector('#sinsta-viewer .sv-stage')
      .dispatchEvent(new WheelEvent('wheel', { deltaY: dy, deltaMode: 1, bubbles: true, cancelable: true })), dy);
    await page.waitForFunction((p) => location.pathname === p && !document.querySelector('#sinsta-viewer.sv-scrolling'), path);
  };
  await notch(3, '/stories/dan/6002/');
  assert.deepEqual((await right()).slice(0, 2), ['6003', '2001']);
  await notch(3, '/stories/dan/6003/');
  await notch(3, '/stories/carol/2001/');
  assert.deepEqual(await rail(), { bars: false, segs: [72, 24], at: ['carol'], others: ['dan'], centred: true, pictured: true, dotted: ['6003'] });
  // A mouse or trackball whose driver scrolls smoothly: pixels, up and down.
  await page.mouse.move(20, 300);
  await page.mouse.wheel(0, -100);
  await page.waitForFunction(() => location.pathname === '/stories/dan/6003/' && !document.querySelector('#sinsta-viewer.sv-scrolling'));
  await page.mouse.wheel(0, 100);
  await page.waitForFunction(() => location.pathname === '/stories/carol/2001/' && !document.querySelector('#sinsta-viewer.sv-scrolling'));
  // And back: dan's last story, then the one before.
  await notch(-3, '/stories/dan/6003/');
  await notch(-3, '/stories/dan/6002/');
  // The next story turns the deck too; C goes back to a card per account.
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => location.pathname === '/stories/dan/6003/');
  assert.equal((await right())[0], '2001');
  await page.keyboard.press('c');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sinsta-settings')).cardPerStory), false);
  assert.equal((await right())[0], '2001');
  assert.equal((await rail()).bars, true);
});

test('A card per story: the accounts either side of the one on stage keep their labels on the rail, however long their names', async () => {
  await freshContext();
  await logIn('111');
  const long = ['bartholomew_the_wanderer_of_long_names', 'cy', 'dorothea_has_an_even_longer_name_than_that', 'ed'];
  accounts['111'].tray = long.map((name, i) => reel(String(i + 2), name, { ago: 600 + i * 100 }));
  accounts['111'].favourites = [];
  assert.deepEqual(await row('following'), long);
  // Set in the settings, from the tab bar's gear.
  await page.click('#sinsta-bar .sinsta-gear');
  await page.click('#sinsta-settings input[name="cardPerStory"]');
  await page.keyboard.press('Escape');
  await page.click('.sinsta-story');
  await page.waitForFunction(() => location.pathname === '/stories/bartholomew_the_wanderer_of_long_names/2001/');
  await page.waitForSelector('#sinsta-viewer.sv-per-story');
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => location.pathname === '/stories/cy/3001/' && !document.querySelector('#sinsta-viewer.sv-scrolling'));
  // Each account's label: shown, with its name or its picture only, inside the
  // rail and clear of the others.
  const tags = () => settled(() => page.evaluate(() => {
    const rail = document.querySelector('#sinsta-viewer .sv-rail').getBoundingClientRect();
    const all = [...document.querySelectorAll('#sinsta-viewer .sv-rail-tag')];
    const box = (t) => t.getBoundingClientRect();
    return all.map((t) => t.hidden ? null : {
      name: !t.classList.contains('sv-rail-pic'),
      inside: box(t).left >= rail.left - 0.5 && box(t).right <= rail.right + 0.5,
      apart: all.every((u) => u === t || u.hidden || box(t).right <= box(u).left || box(t).left >= box(u).right),
    });
  }), 3000);
  const [before, at, after] = await tags();
  // cy's own, with its name; the long names either side, there, moved aside.
  assert.deepEqual(at, { name: true, inside: true, apart: true });
  assert.deepEqual([before && before.inside && before.apart, after && after.inside && after.apart], [true, true]);
});

test('A card per story: an account whose stories come in after its card went up keeps its picture there until its story\'s is in', async () => {
  await freshContext({ 'sinsta-settings': { cardPerStory: true } });
  await logIn('111');
  accounts['111'].tray = [reel('2', 'carol', { ago: 300 }), reel('6', 'dan', { ago: 600 }), reel('7', 'erin', { ago: 900 })];
  accounts['111'].favourites = [];
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGNoIBEwjGoY1TB8NQAAJYSAEGy7FvQAAAAASUVORK5CYII=', 'base64');
  let letGo;
  const held = new Promise((r) => { letGo = r; });
  await page.route('**/test/pic/**', async (route) => {
    if (route.request().url().endsWith('/2001.jpg')) await held;
    route.fulfill({ contentType: 'image/png', body: png });
  });
  assert.deepEqual(await row('following'), ['carol', 'dan', 'erin']);
  await page.click('.sinsta-story[title="dan"]');
  await page.waitForSelector('#sinsta-viewer .sv-peek');
  // Every look of the cards left of the stage: their picture, and whether black.
  await page.evaluate(() => {
    window.looks = [];
    const v = document.querySelector('#sinsta-viewer');
    const look = () => {
      const mid = v.querySelector('.sv-stage').getBoundingClientRect();
      const left = [...v.querySelectorAll('.sv-peek:not(.sv-peek-off):not(.sv-peek-centre)')]
        .filter((c) => { const r = c.getBoundingClientRect(); return r.width && r.x + r.width / 2 < mid.x + mid.width / 2; })
        .map((c) => `${(c.querySelector('.sv-peek-img').getAttribute('src') || '').split('/').pop()}${c.classList.contains('sv-peek-wait') ? ' black' : ''}`).join();
      if (window.looks.at(-1) !== left) window.looks.push(left);
    };
    look();
    new MutationObserver(look).observe(v, { subtree: true, attributes: true, childList: true });
  });
  await page.waitForTimeout(1500); // carol's stories are in by now; her story's picture isn't
  assert.deepEqual(await page.evaluate(() => window.looks), ['2.jpg']);
  letGo();
  await page.waitForFunction(() => window.looks.at(-1) === '2001.jpg');
  assert.deepEqual(await page.evaluate(() => window.looks.filter((l) => l.includes('black'))), []);
});

test('A story photo slow to load goes on stage as it loads, over the story before, which stays under it until it is in', async () => {
  await freshContext();
  await logIn('111');
  const dan = reel('6', 'dan', { ago: 900 });
  dan.items.push({ ...dan.items[0], pk: '6002', id: '6002', image_versions2: { candidates: [{ width: 1080, height: 1920, url: `${ORIGIN}/test/pic/6002.jpg` }] } });
  accounts['111'].tray = [dan];
  accounts['111'].favourites = [];
  // Every picture a real one; dan's second held back until let go.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  let letGo;
  const held = new Promise((r) => { letGo = r; });
  await page.route('**/test/pic/**', async (route) => {
    if (route.request().url().endsWith('/6002.jpg')) await held;
    route.fulfill({ contentType: 'image/png', body: png });
  });
  assert.deepEqual(await row('following'), ['dan']);
  await page.click('.sinsta-story');
  const onStage = () => page.evaluate(() => [...document.querySelectorAll('#sinsta-viewer .sv-media > img')].map((i) => i.getAttribute('src').split('/').pop()));
  await page.waitForFunction(() => document.querySelector('#sinsta-viewer .sv-media > img')?.complete);
  assert.deepEqual(await onStage(), ['6001.jpg']);
  await page.keyboard.press('ArrowRight');
  // At first, the story before alone (a fast network's photo goes on once
  // decoded, drawn once); after a moment, the slow one over it.
  await page.waitForTimeout(200);
  assert.deepEqual(await onStage(), ['6001.jpg']);
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-viewer .sv-media > img').length === 2);
  assert.deepEqual(await onStage(), ['6001.jpg', '6002.jpg']);
  letGo();
  await page.waitForFunction(() => document.querySelectorAll('#sinsta-viewer .sv-media > img').length === 1);
  assert.deepEqual(await onStage(), ['6002.jpg']);
});

// ---- Highlights ---------------------------------------------------------------

const withHighlights = () => {
  accounts['111'].highlights = { carol: [highlight('71', 'carol', 'Trips'), highlight('72', 'carol', 'Food', 1)] };
};
const onStage = () => page.evaluate(() => ({
  title: document.querySelector('#sinsta-viewer .sv-user').textContent,
  path: location.pathname,
  bars: document.querySelectorAll('#sinsta-viewer .sv-bars > span').length,
}));

test('Hovering a highlight title waits for the owner when the stories are slow', async () => {
  await freshContext();
  await logIn('111');
  withHighlights();
  accounts['111'].feeds.home = [media('Cc1', 'carol')];
  await page.goto(`${ORIGIN}/carol/`);
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.route('**/api/graphql', async (route) => {
    if (route.request().postData()?.includes('reel_ids_arr')) await held;
    await route.fallback();
  });
  await page.click('a[aria-label="View Trips highlight"]');
  await page.hover('#sinsta-viewer .sv-user');
  await page.waitForTimeout(700); // past the hover delay
  assert.equal(await page.locator('#sinsta-viewer .sv-bars > span').count(), 0);
  release();
  assert.equal(await page.locator('.sinsta-card-user').textContent({ timeout: 4000 }), 'carol');
});

test('A highlight on a profile opens in the extension viewer, then the next one', async () => {
  await freshContext();
  await logIn('111');
  withHighlights();
  await page.goto(`${ORIGIN}/carol/`);
  await page.click('a[aria-label="View Trips highlight"]');
  await viewing('Trips');
  // From its first story, under the highlight's own address.
  assert.deepEqual(await onStage(), { title: 'Trips', path: '/stories/highlights/71/', bars: 2 });
  assert.equal(await page.evaluate(() => window.__igClicks), 0);
  // The next highlight is a card beside it.
  assert.equal(await page.locator('#sinsta-viewer .sv-peek').count() > 0, true);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await viewing('Food');
  assert.deepEqual(await onStage(), { title: 'Food', path: '/stories/highlights/72/', bars: 1 });
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-viewer', { state: 'detached' });
  assert.equal(await where(), '/carol/');
});

test('A link to a highlight opens it in the extension viewer, over its account\'s profile', async () => {
  await freshContext();
  await logIn('111');
  withHighlights();
  await page.goto(`${ORIGIN}/stories/highlights/72/`);
  await viewing('Food');
  assert.equal(await where(), '/stories/highlights/72/');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-viewer', { state: 'detached' });
  assert.equal(await where(), '/carol/');
});

test('A link to a highlight Instagram doesn\'t have is left to Instagram', async () => {
  await freshContext();
  await logIn('111');
  await page.goto(`${ORIGIN}/stories/highlights/79/`);
  await page.waitForTimeout(1000);
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-viewer')), false);
  assert.equal(await where(), '/stories/highlights/79/');
});

test('A highlight the query answers with no stories goes to Instagram\'s viewer', async () => {
  await freshContext();
  await logIn('111');
  accounts['111'].highlights = { carol: [highlight('73', 'carol', 'Empty', 0)] };
  await page.goto(`${ORIGIN}/carol/`);
  await page.click('a[aria-label="View Empty highlight"]');
  await page.waitForFunction(() => location.pathname === '/stories/highlights/73/');
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-viewer')), false);
  assert.equal(await where(), '/stories/highlights/73/');
});

// The row's stories reload every minute or so, also while the viewer is
// open; what comes back may not know yet about the stories just watched.
test('Watched accounts show as watched on closing the viewer, though the row reloaded meanwhile', async () => {
  await freshContext(FAVS);
  await logIn('111');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFElEQVR4nGNoIBEwjGoY1TB8NQAAJYSAEGy7FvQAAAAASUVORK5CYII=' /* 16px grey */, 'base64');
  await page.route('**/test/pic/**', (route) => route.fulfill({ contentType: 'image/png', body: png }));
  assert.deepEqual(await row('following'), ['carol', 'alice (watched)']);
  await page.click('.sinsta-story');
  await page.locator('#sinsta-viewer .sv-user', { hasText: 'carol' }).waitFor();
  await page.waitForSelector('#sinsta-viewer:not(.sv-loading)');
  // Ten minutes on: the tray reloads, from before carol's story was marked
  // (the stand-in never takes the marks in).
  const trays = () => requestLog.filter((r) => r.path === '/api/v1/feed/reels_tray/').length;
  const before = trays();
  await page.evaluate(() => {
    const real = Date.now;
    Date.now = () => real() + 600000;
    document.body.append(document.createElement('div'));
  });
  await settled(() => trays() > before, 3000);
  assert.ok(trays() > before, 'the tray reloaded');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sinsta-viewer', { state: 'detached' });
  const now = await settled(() => page.evaluate(() => [...document.querySelectorAll('.sinsta-story')]
    .map((a) => a.title + (a.classList.contains('sinsta-seen') ? ' (watched)' : ''))), 3000);
  assert.deepEqual(now, ['carol (watched)', 'alice (watched)']);
});

// Sending a story to people in your DMs: the paper plane beside the heart.
function shareable() {
  accounts['111'].tray[1].items[0].can_reshare = true; // carol's story
  accounts['111'].shareTo = [shareUser('71', 'fran'), shareGroup('9001', 'Climbing', ['72', '73']), shareUser('74', 'gus', { recent: false })];
}
const sheetNames = () => page.evaluate(() => [...document.querySelectorAll('.sd-sheet .sd-name')].map((n) => n.textContent));

test('Send: a story goes to the people and groups picked, one message each, and the story waits meanwhile', async () => {
  await freshContext();
  await logIn('111');
  shareable();
  accounts['111'].sendDelay = 300;
  await openFromProfile('carol');
  await page.hover('#sinsta-viewer .sv-stage');
  await page.click('#sinsta-viewer .sv-send');
  await page.waitForSelector('.sd-sheet .sd-row');
  assert.deepEqual(await sheetNames(), ['FRAN', 'Climbing']);
  assert.ok(await page.$('#sinsta-viewer.sv-paused'), 'paused while the sheet is open');
  await page.click('.sd-row:has-text("Climbing")');
  // A search finds someone you haven't messaged; the pick so far is kept.
  // Typing there doesn't drive the viewer (L would like the story).
  await page.click('.sd-search');
  await page.keyboard.type('l');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('gu');
  await page.waitForFunction(() => document.querySelector('.sd-sheet .sd-name')?.textContent === 'GUS');
  await page.click('.sd-row:has-text("GUS")');
  assert.equal(await page.textContent('.sd-to'), 'To: Climbing, GUS');
  assert.equal(await page.textContent('.sd-go'), 'Send separately');
  assert.ok(!queryLog.some((q) => q.doc === '26938887309082050'), 'no like sent');
  await page.click('.sd-go');
  await page.waitForSelector('.sd-go:has-text("Sending…")');
  await page.waitForSelector('.sd-sheet', { state: 'detached' });
  await page.waitForSelector('.sf-toast:has-text("Sent separately.")');
  assert.equal(await page.$('#sinsta-viewer.sv-paused'), null, 'plays on once the sheet closes');
  const story = { is_shh_mode: false, nullable_text: null, reel_id: '2', sampled: false, story_media_id: '2001', story_share_type: null };
  assert.deepEqual(sendCalls.map((c) => ({ ...c, data: { ...c.data, mutation_token: undefined, share_client_context: undefined }, send: { ...c.send, offline_threading_id: undefined } })), [
    { kind: 'story', data: { ...story, mutation_token: undefined, share_client_context: undefined },
      send: { forwarded_from_thread_id: null, is_forwarded_from_own_message: null, offline_threading_id: undefined, recipient_users: null, thread_id: '9001', reply_to_message_id: null } },
    { kind: 'story', data: { ...story, mutation_token: undefined, share_client_context: undefined },
      send: { forwarded_from_thread_id: null, is_forwarded_from_own_message: null, offline_threading_id: undefined, recipient_users: '["74"]', thread_id: null, reply_to_message_id: null } },
  ]);
  // Each message carries its own threading id, the same in both its parts.
  for (const c of sendCalls) assert.ok(/^\d+$/.test(c.send.offline_threading_id) && c.data.mutation_token === c.send.offline_threading_id);
  assert.notEqual(sendCalls[0].send.offline_threading_id, sendCalls[1].send.offline_threading_id);
});

test('Send: a failed send keeps the sheet open on whom it failed for; Escape closes the sheet, not the viewer', async () => {
  await freshContext();
  await logIn('111');
  shareable();
  accounts['111'].sendFails = ['71'];
  await openFromProfile('carol');
  await page.hover('#sinsta-viewer .sv-stage');
  await page.click('#sinsta-viewer .sv-send');
  await page.click('.sd-row:has-text("FRAN")');
  await page.click('.sd-row:has-text("Climbing")');
  await page.click('.sd-go');
  await page.waitForSelector('.sd-error:has-text("Couldn\'t send to FRAN. Try again.")');
  // Climbing got it and is unpicked; FRAN is still picked, to try again.
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.sd-row[data-on] .sd-name')].map((n) => n.textContent)), ['FRAN']);
  assert.equal(await page.textContent('.sd-go'), 'Send');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.sd-sheet', { state: 'detached' });
  assert.ok(await page.$('#sinsta-viewer'), 'the viewer stays open');
  assert.equal(sendCalls.length, 2);
});

test('Send: no paper plane on a story Instagram doesn\'t let you send', async () => {
  await freshContext();
  await logIn('111');
  shareable();
  accounts['111'].tray[1].items[0].can_reshare = false;
  await openFromProfile('carol');
  await page.hover('#sinsta-viewer .sv-stage');
  assert.equal(await page.isVisible('#sinsta-viewer .sv-send'), false);
  assert.ok(await page.isVisible('#sinsta-viewer .sv-like'));
});

test('Send: the sheet keeps the wheel, Tab and a drag that ends beside it from reaching the viewer or the page', async () => {
  await freshContext();
  await logIn('111');
  shareable();
  await openFromProfile('carol');
  await page.hover('#sinsta-viewer .sv-stage');
  await page.click('#sinsta-viewer .sv-send');
  await page.waitForSelector('.sd-sheet .sd-row');
  // A mouse wheel (Firefox: lines) over the list is the list's, not a turn
  // of the viewer to another account.
  const taken = await page.evaluate(() => {
    const e = new WheelEvent('wheel', { deltaY: 3, deltaMode: 1, bubbles: true, cancelable: true });
    document.querySelector('.sd-list').dispatchEvent(e);
    return e.defaultPrevented;
  });
  assert.equal(taken, false);
  await page.waitForTimeout(600);
  assert.equal(await page.textContent('#sinsta-viewer .sv-user'), 'carol');
  // Tab goes round the sheet's controls only.
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    assert.ok(await page.evaluate(() => !!document.activeElement.closest('.sd-sheet')), `focus left the sheet after ${i + 1} Tabs`);
  }
  // Pressing in the search box and letting go beside the box keeps it open.
  const box = await page.locator('.sd-search').boundingBox();
  await page.mouse.move(box.x + 10, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(20, 20);
  await page.mouse.up();
  assert.ok(await page.$('.sd-sheet'), 'still open');
  // A click beside it closes it.
  await page.mouse.click(20, 20);
  await page.waitForSelector('.sd-sheet', { state: 'detached' });
  assert.ok(await page.$('#sinsta-viewer'), 'the viewer stays open');
});

test('Switching accounts: a tray answer for the previous account does not stick to the new one', async () => {
  await freshContext(FAVS);
  await logIn('111');
  let release;
  accounts['111'].trayGate = new Promise((r) => { release = r; });
  await page.goto(`${ORIGIN}/?variant=following`);
  for (let i = 0; i < 100 && !requestLog.some((r) => r.path === '/api/v1/feed/reels_tray/'); i++) await page.waitForTimeout(50);
  // The account switches while the tray answer is on its way, then it lands.
  await logIn('222');
  release();
  // Wait until it landed: a leak shows in storage, the fix reloads the row.
  await page.waitForFunction(() => {
    const mine = JSON.parse(localStorage.getItem('sinsta-seen-reels-by-account') || '{}')['222'];
    return Object.keys(mine || {}).length || document.querySelector('.sinsta-story')?.title === 'dave';
  }, null, { timeout: 5000 });
  // A refresh on the new account shows only that account's stories.
  assert.deepEqual(await row('following'), ['dave']);
});

test('Switching accounts: favourite stories for the previous account do not stick to the new one', async () => {
  await freshContext(FAVS);
  await logIn('111');
  accounts['111'].tray = [reel('3', 'fav_of_a', { watched: true, ago: 900 })];
  let release;
  accounts['111'].reelsGate = new Promise((r) => { release = r; });
  await page.goto(`${ORIGIN}/?variant=favorites`);
  for (let i = 0; i < 100 && !queryLog.some((q) => q.vars && q.vars.reel_ids_arr); i++) await page.waitForTimeout(50);
  // The account switches while its favourites' stories are on their way.
  await logIn('222');
  release();
  // Wait until it landed: a leak shows in storage, the fix reloads the row.
  await page.waitForFunction(() => {
    const mine = JSON.parse(localStorage.getItem('sinsta-seen-reels-by-account') || '{}')['222'];
    return Object.keys(mine || {}).length || document.querySelector('.sinsta-story')?.title === 'fav_of_b';
  }, null, { timeout: 5000 });
  assert.deepEqual(await row('following'), ['dave']);
});
