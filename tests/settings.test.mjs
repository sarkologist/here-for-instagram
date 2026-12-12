// The settings' Feedback link: the form, in a new tab, carrying nothing; its
// tooltip shows the extension's version, for the user to fill in. Installed,
// as only then does the extension know its version. And the gear, which
// stays in the bar however narrow.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORIGIN, accounts, media, page, freshContext, logIn } from './stand-in.mjs';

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
