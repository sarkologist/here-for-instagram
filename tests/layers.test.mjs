// The shared helpers every other script builds on (api.js: Instagram's data;
// page.js: navigation, history, title, DOM helpers) use nothing of the
// scripts built on them: the story viewer, content.js, the feed and its
// player. Each file is a closure, so the one way back is through a global the
// later scripts fill in (Sinsta.openViewer, Sinsta.home, SinstaPlayer), at
// call time, where load order hides the cycle. They only create Sinsta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFINES = /^(?:const Sinsta = |Object\.assign\(Sinsta, )/;

for (const file of ['api.js', 'page.js']) {
  test(`${file} reads no global the later scripts fill in`, () => {
    const uses = readFileSync(join(ROOT, file), 'utf8').split('\n')
      .map((line, i) => [i + 1, line])
      .filter(([, line]) => !DEFINES.test(line) && /\bSinsta\w*\b/.test(line.replace(/\/\/.*$/, '')));
    assert.deepEqual(uses, [], `${file} must not reach the scripts built on it`);
  });
}

test('the manifest loads the shared helpers first', () => {
  const js = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8')).content_scripts[0].js;
  assert.deepEqual(js.slice(0, 2), ['api.js', 'page.js']);
});
