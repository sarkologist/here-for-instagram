// The shared helpers every other script builds on (api.js: Instagram's data;
// page.js: navigation, history, title, DOM helpers) use nothing of the
// scripts built on them: the story viewer, content.js, the feed and its
// player. Each file is a closure, so the one way back is through a global the
// later scripts fill in (Sinsta.openViewer, Sinsta.home, SinstaPlayer), at
// call time, where load order hides the cycle. They only create Sinsta.
// Whole-line comments are skipped; a line with code is checked whole, its
// trailing comment too (name a later script's global there and it fails).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(join(ROOT, file), 'utf8');
const SCRIPTS = JSON.parse(read('manifest.json')).content_scripts.flatMap((cs) => cs.js ?? []);
const HELPERS = ['pacing.js', 'api.js', 'page.js'];
const DEFINES = /^(?:const Sinsta = |Object\.assign\(Sinsta, )/;

// The globals the later scripts declare or set, and Sinsta, which they fill
// in. A name counts unless it follows a dot (console.log is not a global log).
const DECLARES = /^(?:const|let|var|(?:async )?function\*?|class) (\w+)|\b(?:window|globalThis|self)\.(\w+)\s*=[^=]/gm;
const later = [...new Set(['Sinsta', ...SCRIPTS.filter((f) => !HELPERS.includes(f))
  .flatMap((f) => [...read(f).matchAll(DECLARES)].map((m) => m[1] || m[2]))])];
const reach = new RegExp(`(?<![.\\w$])(?:${later.join('|')})\\b`);

for (const file of HELPERS) {
  test(`${file} reads no global the later scripts fill in`, () => {
    const uses = read(file).split('\n')
      .map((line, i) => [i + 1, line])
      .filter(([, line]) => !DEFINES.test(line) && !/^\s*\/\//.test(line) && reach.test(line));
    assert.deepEqual(uses, [], `${file} must not reach the scripts built on it (${later.join(', ')})`);
  });
}

test('the manifest loads the shared helpers first', () => {
  assert.deepEqual(SCRIPTS.slice(0, HELPERS.length), HELPERS);
});
