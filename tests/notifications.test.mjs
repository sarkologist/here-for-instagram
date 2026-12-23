import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, accounts, media, page, freshContext, logIn, newTab } from './stand-in.mjs';

const badge = '26853171684350625';
const tip = 'a:has(svg[aria-label="Notifications"])';
const following = ORIGIN + '/?variant=following';
async function intercept(tab, count) {
  await tab.route('**/api/graphql', async route => {
    if (new URLSearchParams(route.request().postData()).get('doc_id') !== badge) return route.fallback();
    const total_count = count();
    await route.fulfill({ json: { data: { xdt_notification_badge: { badge_count: { total_count } } } } });
  });
}

test('Installed: visible tabs share one badge request, the guesses and the daily breakdown', async () => {
  await freshContext({}, { asInstalled: true });
  await logIn('111');
  accounts['111'].feeds.following = [media('Cone', 'alice', { ago: 30 })];
  const tabs = [page, await newTab(), await newTab()];
  let checks = 0;
  await Promise.all(tabs.map(async tab => {
    await intercept(tab, () => ++checks);
    await tab.goto(following);
  }));
  for (const tab of tabs) {
    await tab.waitForFunction(s => document.querySelector(s)?.title.includes("alice's post"), tip, { timeout: 12000 });
  }
  assert.equal(checks, 1);
  const last = tabs.at(-1);
  await last.click('.sinsta-gear');
  await last.click('.sinsta-usage summary');
  const usage = last.locator('.sinsta-usage > div');
  await usage.getByText('Notification checks').waitFor({ timeout: 4000 });
  const rows = await usage.locator(':scope > div').evaluateAll(nodes => Object.fromEntries(nodes.map(n => [n.firstChild.textContent, Number(n.lastChild.textContent)])));
  assert.equal(rows['Notification checks'], 1);
  assert.equal(rows['Home feeds'], 3);
  assert.ok(rows['Notification lookups'] >= 2);
  assert.equal(rows['Stories row'], 3);
  const total = rows['Total across tabs'];
  delete rows['Total across tabs'];
  assert.equal(Object.values(rows).reduce((a, b) => a + b, 0), total);
  await Promise.all(tabs.slice(1).map(t => t.close()));
});

test('a hidden tab waits for visibility, uses a fresh count and stops again when hidden', async () => {
  await freshContext({});
  await logIn('111');
  let checks = 0;
  await intercept(page, () => { checks++; return 0; });
  await page.addInitScript(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.testHidden !== false });
  });
  await page.goto(following);
  await page.waitForTimeout(2500);
  assert.equal(checks, 0);
  const hide = hidden => page.evaluate(h => {
    window.testHidden = h;
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await hide(false);
  await page.waitForFunction(() => localStorage.getItem('sinsta-badge-111'), null, { timeout: 5000 });
  assert.equal(checks, 1);
  await hide(true);
  await hide(false);
  await page.waitForTimeout(250);
  assert.equal(checks, 1);
  await hide(true);
  await logIn('222');
  await hide(false);
  await page.waitForFunction(() => localStorage.getItem('sinsta-badge-222'), null, { timeout: 5000 });
  assert.equal(checks, 2);
});
