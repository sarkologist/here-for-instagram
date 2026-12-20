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
