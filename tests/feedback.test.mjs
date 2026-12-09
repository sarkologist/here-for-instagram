// The tab bar's Feedback button: a link to the form, in a new tab, carrying
// nothing; its tooltip shows the extension's version, for the user to fill in.
// Installed, as only then does the extension know its version.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORIGIN, accounts, media, page, freshContext, logIn } from './stand-in.mjs';

const LINK = '#sinsta-bar .sinsta-feedback';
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

test('In a narrow window, Feedback goes only once the bar has no label left to give up, and the bar then fits', async () => {
  await freshContext({ 'sinsta-surface': { layout: 'grid' } });
  await logIn('111');
  accounts['111'].feeds.following = [media('Cone', 'alice')];
  await page.goto(`${ORIGIN}/?variant=following`);
  await page.waitForSelector('#sinsta-surface .sf-tile');
  const at = async (width) => {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    return page.evaluate((link) => {
      const bar = document.querySelector('#sinsta-bar');
      return {
        feedback: !!document.querySelector(link).offsetParent,
        labels: [...bar.querySelectorAll('.sinsta-label')].some((l) => l.offsetParent),
        fits: bar.querySelector('.sinsta-controls').scrollWidth <= bar.clientWidth,
      };
    }, LINK);
  };
  assert.deepEqual(await at(700), { feedback: true, labels: false, fits: true });
  assert.deepEqual(await at(600), { feedback: false, labels: false, fits: true });
  assert.deepEqual(await at(700), { feedback: true, labels: false, fits: true });
});
