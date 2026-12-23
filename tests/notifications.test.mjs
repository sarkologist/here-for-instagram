import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FAVS, ORIGIN, accounts, media, page, freshContext, logIn, newTab } from './stand-in.mjs';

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
  await freshContext(FAVS);
  await logIn('111');
  let checks = 0;
  const storyIds = [];
  page.on('request', req => {
    if (!req.url().endsWith('/api/graphql')) return;
    const form = new URLSearchParams(req.postData());
    if (form.get('doc_id') === '28739385832429456') storyIds.push(JSON.parse(form.get('variables')).reel_ids_arr);
  });
  await intercept(page, () => { checks++; return checks === 2 ? 1 : 0; });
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
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('sinsta-badge-222'))?.guesses, null, { timeout: 6000 });
  assert.equal(checks, 2);
  assert.deepEqual(storyIds, [['5']]);
});

test('a panel refresh waits for a slow shared lookup and clears both tabs', async () => {
  await freshContext({ ...FAVS, 'sinsta-discovery-111': { paused: true } });
  await logIn('111');
  accounts['111'].feeds.following = [media('Cone', 'alice')];
  const other = await newTab();
  let checks = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  const tabs = [page, other];
  let signal;
  const held = new Promise(resolve => { signal = resolve; });
  await page.context().route('**/api/v1/feed/reels_tray/', async route => {
    if (checks === 1) {
      signal(true);
      await gate;
    }
    await route.fallback();
  });
  try {
    await Promise.all(tabs.map(async tab => {
      await intercept(tab, () => ++checks === 1 ? 1 : 0);
      await tab.goto(following);
      await tab.evaluate(s => document.querySelector(s).addEventListener('click', e => e.preventDefault()), tip);
    }));
    assert.ok(await Promise.race([held, page.waitForTimeout(12000)]));
    await other.waitForFunction(s => document.querySelector(s)?.title.includes('only shows'), tip, { timeout: 3000 });
    await other.locator(tip).dispatchEvent('click');
    await other.waitForTimeout(3300);
    assert.equal(checks, 1);
    release();
    for (const tab of tabs) await tab.waitForFunction(s => !document.querySelector(s).title, tip, { timeout: 5000 });
    assert.equal(checks, 2);
  } finally {
    release();
    await other.close();
  }
});
