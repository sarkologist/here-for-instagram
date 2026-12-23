import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, accounts, media, page, freshContext, logIn, FAVS, newTab } from './stand-in.mjs';

const panel = '#sinsta-manager';
const handles = () => page.locator(panel + ' li a').allTextContents();
const manage = async () => {
  await page.click('.sinsta-manage', { timeout: 5000 });
  await page.waitForSelector(panel + '[open]', { timeout: 3000 });
};

test('Installed: Following then show_many find a silent favourite, with no profile lookups', async () => {
  await freshContext({}, { asInstalled: true });
  await logIn('111');
  accounts['111'].feeds.favorites = [media('Cstar', 'fav_of_a')];
  const calls = [], profiles = [];
  page.on('request', req => {
    if (/^\/(quiet|other|fav_of_a)\//.test(new URL(req.url()).pathname)) profiles.push(req.url());
  });
  await page.route('**/api/v1/friendships/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    calls.push({ path: url.pathname, at: Date.now(), count: url.searchParams.get('count'),
      ids: new URLSearchParams(req.postData()).get('user_ids'), method: req.method() });
    if (url.pathname.endsWith('/following/')) return route.fulfill({ json: {
      users: [{ id: '3', username: 'fav_of_a', is_favorite: false }, { id: '75', username: 'quiet', is_favorite: false },
        { id: '76', username: 'other', is_favorite: true }], has_more: false,
    } });
    return route.fulfill({ json: { friendship_statuses: {
      75: { is_feed_favorite: true }, 76: { is_feed_favorite: false }, 3: { is_feed_favorite: true },
    } } });
  });
  await page.goto(ORIGIN + '/?variant=favorites');
  // The first request must be automatic, before opening the manager.
  await page.waitForRequest('**/friendships/111/following/**', { timeout: 40000 });
  await manage();
  const explanation = page.locator(panel + ' .fm-explanation');
  assert.ok(await explanation.isVisible());
  assert.match(await explanation.textContent(), /accounts you follow a few at a time/);
  await page.waitForSelector(panel + ' a[href="/quiet/"]', { timeout: 55000 });
  await explanation.waitFor({ state: 'hidden', timeout: 3000 });
  assert.deepEqual(await handles(), ['@quiet', '@fav_of_a']);
  assert.equal(await page.locator(panel + ' small').first().textContent(), 'No posts seen');
  assert.notEqual(await page.locator(panel + ' small').last().textContent(), 'No posts seen');
  assert.equal(await page.textContent(panel + ' .fm-count'), '2 / 50');
  assert.deepEqual(calls.map(c => c.path), ['/api/v1/friendships/111/following/', '/api/v1/friendships/show_many/']);
  assert.deepEqual(profiles, []);
  assert.equal(calls[0].count, '12');
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[1].ids, '3,75,76');
  assert.ok(calls[1].at - calls[0].at >= 14800);
  await page.keyboard.press('Escape');
  await page.waitForSelector(panel, { state: 'detached', timeout: 2000 });
  const other = await newTab();
  await other.goto(ORIGIN + '/?variant=favorites');
  await other.click('.sinsta-manage');
  await other.waitForSelector(panel + ' a[href="/quiet/"]', { timeout: 5000 });
  await other.close();
});

test('Manage Favourites: search, sort, remove, undo, refuse a failed removal and close on account switch', async () => {
  const favs = { 3: 'fav_of_a', 60: 'rain', 61: 'cloud', 62: 'fern' };
  await freshContext({ ...FAVS, 'sinsta-favourites-by-account': { 111: favs },
    'sinsta-discovery-111': { paused: true }, 'sinsta-favourite-posts': { 111: { 61: 1670000000 } } });
  await logIn('111');
  accounts['111'].feeds.favorites = [media('Cstar', 'fav_of_a')];
  const calls = [];
  await page.route('**/api/graphql', async route => {
    const form = new URLSearchParams(route.request().postData());
    if (form.get('doc_id') !== '27833939016209017') return route.fallback();
    const input = JSON.parse(form.get('variables')).input;
    calls.push(input);
    return route.fulfill({ json: { data: { xig_update_feed_favorites: {
      user_id_and_relationship_infos: [{ relationship_info: { is_feed_favorite: input.add.length > 0 || input.remove[0] === '62' } }],
    } } } });
  });
  await page.goto(ORIGIN + '/?variant=favorites');
  await page.waitForSelector('.sinsta-manage');
  await page.click('.sinsta-gear');
  await page.click('.sinsta-set-manage');
  await page.waitForFunction(() => document.querySelector('#sinsta-manager .fm-progress')?.textContent.includes('Paused'));
  assert.deepEqual(await handles(), ['@fern', '@rain', '@cloud', '@fav_of_a']);
  await page.selectOption(panel + ' select', 'name');
  assert.deepEqual(await handles(), ['@cloud', '@fav_of_a', '@fern', '@rain']);
  await page.fill(panel + ' input', '@Ra');
  assert.deepEqual(await handles(), ['@rain']);
  await page.click(panel + ' li button');
  await page.waitForSelector(panel + ' .fm-note button', { timeout: 3000 });
  assert.deepEqual(await handles(), []);
  assert.equal(await page.textContent(panel + ' .fm-count'), '3 / 50');
  await page.click(panel + ' .fm-note button');
  await page.waitForSelector(panel + ' a[href="/rain/"]');
  assert.deepEqual(calls.map(c => [c.add, c.remove]), [[[], ['60']], [['60'], []]]);
  await page.fill(panel + ' input', 'fern');
  await page.click(panel + ' li button');
  await page.waitForSelector(panel + ' .fm-note:has-text("Couldn’t")', { timeout: 3000 });
  assert.deepEqual(await handles(), ['@fern']);
  await logIn('222');
  await page.waitForSelector(panel, { state: 'detached', timeout: 3000 });
});

test('Manage Favourites: 50 stars fit a narrow screen and pause survives reload', async () => {
  const stars = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [100 + i, 'long_instagram_username_' + i]));
  await freshContext({ ...FAVS, 'sinsta-favourites-by-account': { 111: stars } });
  await logIn('111');
  accounts['111'].feeds.favorites = [];
  await page.setViewportSize({ width: 760, height: 640 });
  await page.route('**/api/v1/friendships/**', route => route.fulfill({ json: { users: [], has_more: false } }));
  await page.goto(ORIGIN + '/?variant=favorites');
  await manage();
  await page.getByRole('button', { name: 'Pause', exact: true }).click({ timeout: 4000 });
  await page.getByText('Resume', { exact: true }).waitFor({ timeout: 3000 });
  assert.equal((await handles()).length, 50);
  assert.equal(await page.textContent(panel + ' .fm-count'), '50 / 50');
  await page.setViewportSize({ width: 350, height: 560 });
  assert.ok(await page.locator(panel).evaluate(d => {
    const list = d.querySelector('ul');
    return d.scrollWidth <= d.clientWidth && d.offsetHeight <= innerHeight && list.scrollHeight > list.clientHeight;
  }));
  await page.setViewportSize({ width: 760, height: 640 });
  await page.reload();
  await manage();
  await page.getByText('Resume', { exact: true }).waitFor({ timeout: 3000 });
});
