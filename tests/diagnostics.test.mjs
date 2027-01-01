import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, accounts, media, page, freshContext, logIn, queryLog } from './stand-in.mjs';

const profileRequests = () => queryLog.filter(q => q.vars.userID || q.vars.username).length;
const isCard = request => new URLSearchParams(request.postData()).get('doc_id') === '28949219061332276';

async function openFollowing({ missingId = false, reject = false } = {}) {
  await freshContext({}, { asInstalled: true });
  await logIn('111');
  const post = media('Cprivate', 'private_author');
  if (missingId) delete (post.media || post).user.pk;
  accounts['111'].feeds.following = [post];
  if (reject) await page.route('**/api/graphql', route => {
    if (!isCard(route.request())) return route.fallback();
    return route.fulfill({ json: { errors: [{ message: 'secret response text' }] } });
  });
  await page.goto(ORIGIN + '/?variant=following');
  await page.hover('.sf-tile');
  const response = reject && page.waitForResponse(r => isCard(r.request()));
  await page.hover('.sf-tile .sf-tuser');
  if (response) await (await response).finished();
}

async function report() {
  const before = profileRequests();
  await page.click('#sinsta-bar .sinsta-gear');
  await page.click('.sinsta-diagnostics summary');
  await page.waitForFunction(() => document.querySelector('.sinsta-diagnostics textarea').value);
  const text = await page.inputValue('.sinsta-diagnostics textarea');
  assert.equal(profileRequests(), before);
  assert.doesNotMatch(text, /private_author|Cprivate|secret response|graphql|https:/);
  return text;
}

test('Installed: a card with no account ID is skipped before a request', async () => {
  await openFollowing({ missingId: true });
  const before = profileRequests();
  await page.waitForTimeout(850);
  assert.equal(profileRequests(), before);
  assert.match(await report(), /^Here grid[\s\S]*Hover · Skipped, no account ID/);
});

test('Installed: a GraphQL error is distinct from a skipped hover', async () => {
  await openFollowing({ reject: true });
  assert.match(await report(), /Profile card · GraphQL error/);
});

test('Installed: a rendered card is recorded and a reload clears it', async () => {
  await openFollowing();
  await page.waitForSelector('.sinsta-card');
  assert.match(await report(), /Hover · Card rendered[\s\S]*Profile card · User details received/);
  await page.reload();
  await page.waitForSelector('.sf-tile');
  assert.doesNotMatch(await report(), /Card rendered/);
});

test('A malformed timeline is reported without an extra query', async () => {
  await freshContext();
  await logIn('111');
  accounts['111'].feeds.following = [media('Cprivate', 'private_author')];
  let calls = 0;
  await page.route('**/graphql/query', route => {
    const form = new URLSearchParams(route.request().postData());
    if (!JSON.parse(form.get('variables')).variant) return route.fallback();
    calls++;
    return route.fulfill({ json: { data: { xdt_api__v1__feed__timeline__connection: {} } } });
  });
  await page.goto(ORIGIN + '/?variant=following');
  await page.waitForFunction(() => Sinsta.diagnosticReport().includes('Malformed timeline'));
  assert.match(await report(), /Malformed timeline/);
  assert.equal(calls, 1);
});
