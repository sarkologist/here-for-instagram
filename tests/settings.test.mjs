// The settings' Feedback link: the form, in a new tab, carrying nothing; its
// tooltip shows the extension's version, for the user to fill in. Installed,
// as only then does the extension know its version. And the gear, which
// stays in the bar however narrow.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORIGIN, accounts, media, page, freshContext, logIn, newTab, unloadExtension, loadExtension } from './stand-in.mjs';

const LINK = '#sinsta-settings .sinsta-feedback';
const { version } = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
const FORM = 'https://tally.so/r/rD6k1o';

test('Feedback opens the form in a new tab, with nothing in its address, and leaves the page where it is', async () => {
  await freshContext({}, { asInstalled: true });
  await logIn('111');
  accounts['111'].feeds.following = [media('Cone', 'alice')];
  const asked = [];
  await page.context().route('https://tally.so/**', (route) => {
    asked.push({ url: route.request().url(), referer: route.request().headers().referer });
    return route.fulfill({ contentType: 'text/html', body: '<!doctype html><link rel="icon" href="data:,">the form' });
  });
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.click('#sinsta-bar .sinsta-gear');
  await page.waitForSelector(LINK);
  assert.deepEqual(asked, [], 'nothing is asked of the form before a click');
  assert.ok((await page.getAttribute(LINK, 'title')).startsWith(`Feedback on Here for Instagram ${version}:`), 'the tooltip shows the version');

  const opened = page.context().waitForEvent('page');
  await page.click(LINK);
  const form = await opened;
  await form.waitForURL(FORM);
  assert.deepEqual(asked, [{ url: FORM, referer: undefined }]);
  assert.equal(page.url(), `${ORIGIN}/?variant=following`);
  await form.close();
});

test('In a narrow window, the wordmark goes only once the bar has no label left to give up, and the gear stays', async () => {
  await freshContext({ 'sinsta-surface': { layout: 'grid' } });
  await logIn('111');
  accounts['111'].feeds.following = [media('Cone', 'alice')];
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('#sinsta-surface .sf-tile');
  const [WIDE, NARROW] = [450, 400]; // px: with every label gone, the wordmark fits, then doesn't
  const at = async (width) => {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    return page.evaluate(() => {
      const bar = document.querySelector('#sinsta-bar');
      return {
        mark: !!bar.querySelector('.sinsta-mark').getClientRects().length,
        gear: !!bar.querySelector('.sinsta-gear').offsetParent,
        labels: [...bar.querySelectorAll('.sinsta-label')].some((l) => l.offsetParent),
        fits: bar.querySelector('.sinsta-controls').scrollWidth <= bar.clientWidth,
      };
    });
  };
  assert.deepEqual(await at(WIDE), { mark: true, gear: true, labels: false, fits: true });
  assert.deepEqual(await at(NARROW), { mark: false, gear: true, labels: false, fits: true });
  assert.deepEqual(await at(WIDE), { mark: true, gear: true, labels: false, fits: true });
});

test('Installed, a change in the settings reaches the other Instagram tabs at once', async () => {
  await freshContext({}, { asInstalled: true });
  await logIn('111');
  accounts['111'].feeds.following = [media('Cone', 'alice')];
  const shown = (tab) => tab.evaluate(() => document.querySelectorAll('#sinsta-bar .sinsta-tab:not([hidden])').length);
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('#sinsta-bar .sinsta-tab');
  const other = await newTab();
  await other.goto(`${ORIGIN}/?variant=following`);
  await other.waitForSelector('#sinsta-bar .sinsta-tab');
  await page.click('#sinsta-bar .sinsta-gear');
  // Quick clicks, each kept: this tab's own writes coming back undo none.
  await page.click('#sinsta-settings label:has-text("Reels") input');
  await page.click('#sinsta-settings label:has-text("Algo") input');
  await other.waitForFunction(() => document.querySelectorAll('#sinsta-bar .sinsta-tab:not([hidden])').length === 3);
  await page.waitForTimeout(500);
  assert.deepEqual([await shown(page), await shown(other)], [3, 3]);
  await other.close();
});

test('On a profile, the settings stay open as their layout controls scroll the page', async () => {
  await freshContext({ 'sinsta-surface': { layout: 'grid', cols: { following: 3 } } });
  await logIn('111');
  accounts['111'].posts = { alice: Array.from({ length: 24 }, (_, i) => media(`Pa${i + 1}`, 'alice')) };
  await page.goto(`${ORIGIN}/alice/`);
  await page.waitForSelector('#sinsta-surface .sf-tile');
  await page.click('#sinsta-surface .sinsta-gear');
  const before = await page.textContent('#sinsta-settings .sf-count');
  await page.click('#sinsta-settings .sf-step[title^="More"]');
  await page.waitForTimeout(300);
  assert.equal(await page.textContent('#sinsta-settings .sf-count'), String(Number(before) + 1));
  assert.equal(await page.evaluate(() => !!document.querySelector('#sinsta-settings').getClientRects().length), true);
  // Still under the gear.
  const [gear, panel] = await page.evaluate(() => ['#sinsta-surface .sinsta-gear', '#sinsta-settings'].map((s) => document.querySelector(s).getBoundingClientRect()));
  assert.ok(Math.abs(panel.top - gear.bottom - 8) <= 1, `${panel.top} ${gear.bottom}`);
});

// Old settings kept in the extension's storage by earlier versions.
const seedExtensionStorage = (seed) => page.addInitScript((seed) => {
  const data = { ...seed };
  window.__extensionStorage = data;
  const local = {
    async get(keys) {
      if (keys === null) return { ...data };
      return Object.fromEntries([].concat(keys).filter((k) => k in data).map((k) => [k, data[k]]));
    },
    async set(items) { Object.assign(data, items); },
    async remove(keys) { for (const k of [].concat(keys)) delete data[k]; },
  };
  window.browser = { storage: { local, onChanged: { addListener() {} } } };
}, seed);

test('Settings saved in the extension storage move into the page storage, and the old copies are removed', async () => {
  await freshContext({});
  await logIn('111');
  accounts['111'].feeds.following = [media('Cone', 'alice')];
  await seedExtensionStorage({
    'sinsta-settings': { reelsMosaic: true, cardPerStory: false, hiddenTabs: ['explore'], byPerson: true },
    storyCardPerStory: true,
    'sinsta-surface': { layout: 'grid', cols: { following: 3 }, speed: 1.3 },
    'sinsta-layout': 'list',
    'sinsta-cols:following': 5,
    'sinsta-reels': { grid: false, columns: 2 },
  });
  const old = ['sinsta-settings', 'storyCardPerStory', 'sinsta-surface', 'sinsta-layout', 'sinsta-cols:following', 'sinsta-reels'];
  const state = () => page.evaluate((old) => ({
    local: Object.fromEntries(old.map((k) => [k, JSON.parse(localStorage.getItem(k))])),
    leftInExtension: old.filter((k) => k in window.__extensionStorage),
  }), old);
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('#sinsta-surface .sf-post');
  const expected = {
    'sinsta-settings': { hiddenTabs: ['explore'], cardPerStory: false, byPerson: true, gridMosaic: true, autoRemute: false, resetSpeed: false, unmuteOnSpeedUp: false },
    storyCardPerStory: null,
    'sinsta-surface': { layout: 'grid', cols: { following: 3 }, speed: 1.3 },
    'sinsta-layout': 'list',
    'sinsta-cols:following': 5,
    'sinsta-reels': { grid: false, columns: 2 },
  };
  assert.deepEqual(await state(), { local: expected, leftInExtension: [] });
  // With the extension's storage now empty, the page's own copy still wins.
  await page.reload();
  await page.waitForSelector('#sinsta-surface .sf-post');
  assert.deepEqual(await state(), { local: expected, leftInExtension: [] });
  await page.click('#sinsta-bar .sinsta-gear');
  assert.equal(await page.isChecked('#sinsta-settings input[name=gridMosaic]'), true);
  assert.equal(await page.textContent('#sinsta-settings .sf-count'), '5');
});

test('The old story card flag moves into the settings when there are none yet', async () => {
  await freshContext({});
  await logIn('111');
  accounts['111'].feeds.following = [media('Cone', 'alice')];
  await seedExtensionStorage({ storyCardPerStory: true });
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('#sinsta-surface .sf-tile');
  assert.deepEqual(await page.evaluate(() => ({
    settings: JSON.parse(localStorage.getItem('sinsta-settings')),
    left: ['sinsta-settings', 'storyCardPerStory'].filter((k) => k in window.__extensionStorage),
  })), { settings: { hiddenTabs: [], cardPerStory: true, byPerson: false, gridMosaic: false, autoRemute: false, resetSpeed: false, unmuteOnSpeedUp: false }, left: [] });
});

test('Playback: settings default to off and survive reload', async () => {
  await freshContext({});
  await logIn('111');
  accounts['111'].feeds.following = [media('Cone', 'alice')];
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('#sinsta-surface .sf-tile');
  await page.click('#sinsta-bar .sinsta-gear');
  assert.equal(await page.isChecked('#sinsta-settings input[name=autoRemute]'), false);
  assert.equal(await page.isChecked('#sinsta-settings input[name=resetSpeed]'), false);
  assert.equal(await page.isChecked('#sinsta-settings input[name=unmuteOnSpeedUp]'), false);
  await page.click('#sinsta-settings input[name=autoRemute]');
  await page.click('#sinsta-settings input[name=resetSpeed]');
  await page.click('#sinsta-settings input[name=unmuteOnSpeedUp]');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sinsta-settings')).autoRemute), true);
  await page.reload();
  await page.waitForSelector('#sinsta-surface .sf-tile');
  await page.click('#sinsta-bar .sinsta-gear');
  assert.equal(await page.isChecked('#sinsta-settings input[name=autoRemute]'), true);
  assert.equal(await page.isChecked('#sinsta-settings input[name=resetSpeed]'), true);
  assert.equal(await page.isChecked('#sinsta-settings input[name=unmuteOnSpeedUp]'), true);
});

test('Installed, grid settings survive unloading and loading the extension again', async () => {
  await freshContext({}, { asInstalled: true });
  await logIn('111');
  accounts['111'].feeds.following = [media('Cone', 'alice')];
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('#sinsta-surface .sf-tile');
  await page.click('#sinsta-bar .sinsta-gear');
  await page.click('#sinsta-settings .sf-step[title^="More"]');
  await page.click('#sinsta-settings input[name=gridMosaic]');
  const count = await page.textContent('#sinsta-settings .sf-count');
  await unloadExtension();
  await loadExtension();
  await page.reload();
  await page.waitForSelector('#sinsta-surface .sf-tile');
  await page.click('#sinsta-bar .sinsta-gear');
  assert.equal(await page.textContent('#sinsta-settings .sf-count'), count);
  assert.equal(await page.isChecked('#sinsta-settings input[name=gridMosaic]'), true);
});

test('Installed, changing layout in an older tab keeps the column count chosen in another', async () => {
  await freshContext({}, { asInstalled: true });
  await logIn('111');
  accounts['111'].feeds.following = [media('Cone', 'alice')];
  const other = await newTab();
  for (const tab of [page, other]) {
    await tab.goto(`${ORIGIN}/?variant=following`);
    await tab.waitForSelector('.sf-tile');
    await tab.click('#sinsta-bar .sinsta-gear');
  }
  await page.click('#sinsta-settings .sf-step[title^="More"]');
  const count = await page.textContent('#sinsta-settings .sf-count');
  await other.click('#sinsta-settings .sf-lay[title^="List"]');
  await other.waitForSelector('.sf-post');
  await page.reload();
  await page.waitForSelector('.sf-post');
  await page.click('#sinsta-bar .sinsta-gear');
  await page.click('#sinsta-settings .sf-lay[title^="Grid"]');
  assert.equal(await page.textContent('#sinsta-settings .sf-count'), count);
  await other.close();
});

test('Installed, Hide seen still hides a saved post after removing and reinstalling the extension', async () => {
  await freshContext({}, { asInstalled: true });
  await logIn('111');
  accounts['111'].feeds.following = [media('Cone', 'alice', { saved: true })];
  await page.goto(ORIGIN + '/?variant=following');
  const tile = '.sf-tile[href="/p/Cone/"]';
  await page.hover(tile);
  await page.waitForSelector(tile + ' .sf-mark[data-on]', { state: 'attached' });
  const timestamp = () => page.evaluate(() => Number(localStorage.getItem('sinsta-seen:Cone')));
  const marked = await timestamp();
  assert.ok(marked > 0);
  await page.waitForFunction((t) => Math.floor(Date.now() / 1000) > t, marked);
  await unloadExtension();
  await loadExtension();
  accounts['111'].feeds.following.unshift(media('Cnew', 'alice'));
  await page.reload();
  await page.waitForSelector('.sf-tile[href="/p/Cnew/"]');
  assert.equal(await page.locator(tile).count(), 0);
  assert.equal(await timestamp(), marked);
});

test('Seen history merges both old formats, keeps newer marks and retries failed copies', async () => {
  await freshContext({});
  await logIn('111');
  accounts['111'].feeds.following = [media('Cone', 'alice')];
  const t = Math.floor(Date.now() / 1000) - 100;
  await seedExtensionStorage({
    'sinsta-seen': { Clist: t, Cancient: t - 61 * 86400 },
    'sinsta-seen:Cnewer': t,
    'sinsta-seen:Cfailed': t,
    'sinsta-seen:Cexpired': t - 61 * 86400,
    'sinsta-seen-reels-by-account': { '111': {} },
  });
  await page.addInitScript((t) => {
    localStorage.setItem('sinsta-seen:Cnewer', String(t + 1));
    localStorage.setItem('sinsta-seen:Cbroken', '{');
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'sinsta-seen:Cfailed') throw new DOMException('full', 'QuotaExceededError');
      write.call(this, key, value);
    };
    window.restore = () => { Storage.prototype.setItem = write; };
  }, t);
  await page.goto(ORIGIN + '/?variant=following');
  await page.waitForSelector('.sf-tile');
  const left = () => page.evaluate(() => Object.keys(window.__extensionStorage).filter((k) => k.startsWith('sinsta-seen')).sort());
  assert.deepEqual(await left(), ['sinsta-seen-reels-by-account', 'sinsta-seen:Cfailed']);
  assert.deepEqual(await page.evaluate(() => [
    localStorage.getItem('sinsta-seen:Clist'), localStorage.getItem('sinsta-seen:Cnewer'),
    localStorage.getItem('sinsta-seen:Cancient'), localStorage.getItem('sinsta-seen:Cexpired'),
    localStorage.getItem('sinsta-seen:Cfailed'), Sinsta.home.seenAt('Cfailed'),
  ]), [String(t), String(t + 1), null, null, null, t]);
  await page.evaluate(async () => {
    window.restore();
    await Sinsta.seenStore.load();
  });
  assert.equal(await page.evaluate(() => localStorage.getItem('sinsta-seen:Cfailed')), String(t));
  assert.deepEqual(await left(), ['sinsta-seen-reels-by-account']);
});

test('Unmarking after a failed seen migration removes the mark from both old lists', async () => {
  const t = Math.floor(Date.now() / 1000) - 100;
  await freshContext({ 'sinsta-seen': { Xold: t, Xother: t } });
  await logIn('111');
  accounts['111'].feeds.following = [media('Cone', 'alice')];
  await seedExtensionStorage({ 'sinsta-seen': { Xold: t } });
  await page.route('**/test/ext/seen.js', (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `
      const originalWrite = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'sinsta-seen:Xold') throw new DOMException('full', 'QuotaExceededError');
        originalWrite.call(this, key, value);
      };
      const originalSet = browser.storage.local.set;
      browser.storage.local.set = async (items) => {
        if ('sinsta-seen:Xold' in items) throw new Error('full');
        await originalSet(items);
      };
      window.restore = () => {
        Storage.prototype.setItem = originalWrite;
        browser.storage.local.set = originalSet;
      };
    ` + readFileSync(new URL('../seen.js', import.meta.url), 'utf8'),
  }));
  await page.goto(ORIGIN + '/?variant=following');
  await page.waitForSelector('.sf-tile');
  assert.deepEqual(await page.evaluate(async () => {
    const before = Sinsta.home.seenAt('Xold');
    window.restore();
    const removed = await Sinsta.seenStore.remove('Xold');
    const after = await Sinsta.seenStore.load();
    return [before, removed, after.has('Xold'), after.get('Xother')];
  }), [t, true, false, t]);
});
