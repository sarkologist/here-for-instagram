// The tab bar's Feedback button: a link to the form, in a new tab, carrying
// the extension's version and nothing else. Installed, as only then does the
// extension know its version.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORIGIN, accounts, media, page, freshContext, logIn } from './stand-in.mjs';

const LINK = '#sinsta-bar .sinsta-feedback';
const { version } = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
const FORM = `https://tally.so/r/rD6k1o?version=${version}`;

test('Feedback opens the form in a new tab, with the version alone, and leaves the page where it is', async () => {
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

  const opened = page.context().waitForEvent('page');
  await page.click(LINK);
  const form = await opened;
  await form.waitForURL(FORM);
  assert.deepEqual(asked, [{ url: FORM, referer: undefined }]);
  assert.equal(page.url(), `${ORIGIN}/?variant=following`);
  await form.close();
});
