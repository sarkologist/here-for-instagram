import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ORIGIN, freshContext, page } from './stand-in.mjs';

for (const pair of [false, true]) {
  test('Observer guard stops ' + (pair ? 'two observers triggering each other' : 'an observer triggering itself'), async () => {
    await freshContext();
    // A separate page so the harness does not fail this test on its
    // intentional page error. Cap the loop even if the guard breaks.
    const tab = await page.context().newPage();
    await tab.route(ORIGIN + '/', (r) => r.fulfill({ contentType: 'text/html', body: '<title>test</title>' }));
    await tab.goto(ORIGIN);
    const error = tab.waitForEvent('pageerror', { timeout: 3000 });
    const calls = await tab.evaluate(async (pair) => {
      const a = document.createElement('div'), b = pair ? document.createElement('div') : a;
      let calls = 0;
      const change = (node) => { if (++calls < 5000) node.textContent = 'same'; };
      new MutationObserver(function ping() { change(b); }).observe(a, { childList: true });
      if (pair) new MutationObserver(function pong() { change(a); }).observe(b, { childList: true });
      change(a);
      await new Promise((done) => setTimeout(done, 0));
      return calls;
    }, pair);
    assert.ok(calls < 5000, String(calls));
    const message = (await error).message;
    assert.match(message, /MutationObserver loop.*\n.*ping at .+/);
    if (pair) assert.match(message, /pong at .+/);
  });
}

test('Observer guard allows large batches and repeated work across tasks', async () => {
  await freshContext();
  const total = await page.evaluate(async () => {
    const box = document.createElement('div');
    let count = 0;
    new MutationObserver((records) => { count += records.length; }).observe(box, { childList: true });
    for (let i = 0; i < 2000; i++) box.textContent = String(i);
    const channel = new MessageChannel();
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 100; j++) {
        box.textContent = 'x';
        await Promise.resolve();
      }
      await new Promise((done) => {
        channel.port1.onmessage = () => done();
        channel.port2.postMessage(null);
      });
    }
    return count;
  });
  assert.equal(total, 2800);
});

test('Many observers answering the same change count as one round', async () => {
  await freshContext();
  const total = await page.evaluate(async () => {
    const box = document.createElement('div');
    let count = 0;
    for (let i = 0; i < 1000; i++) {
      new MutationObserver(() => count++).observe(box, { childList: true });
    }
    box.textContent = 'x';
    await Promise.resolve();
    return count;
  });
  assert.equal(total, 1000);
});

// No page observer here. Only the installed scripts see all these changes,
// so the error must make it out of Firefox's isolated extension world.
test('Installed observers report their registration sites to the test page', async () => {
  await freshContext({}, { asInstalled: true });
  const tab = await page.context().newPage();
  await tab.goto(ORIGIN + '/?variant=following');
  const error = tab.waitForEvent('pageerror', { timeout: 5000 });
  await tab.evaluate(async () => {
    const box = document.body.appendChild(document.createElement('div'));
    for (let i = 0; i < 800; i++) {
      box.textContent = String(i);
      await Promise.resolve();
    }
  });
  const message = (await error).message;
  assert.match(message, /MutationObserver loop/);
  assert.match(message, /moz-extension:.*\/page\.js:/);
});
