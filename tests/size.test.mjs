// No source file the extension ships grows without limit. Past `limit` lines
// a file holds more than one part, and parallel branches all edit it: in an
// earlier project, one file reached 26,600 lines and was in 13 of 15
// conflicted merges. Files already past the limit are listed in
// size-baseline.json at their size; they may shrink but not grow, and the
// list only ever goes down: when a file shrinks, its entry goes down with it,
// and a change that raises an entry, adds one or raises the limit fails
// against master's list. Split a file that would grow past its entry.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = 'tests/size-baseline.json';
const BASE_REF = process.env.SIZE_BASE_REF || 'origin/master'; // what the list is compared with
const baseline = JSON.parse(readFileSync(join(ROOT, BASELINE), 'utf8'));

// What ships: the scripts and styles the manifest names.
function shipped() {
  const m = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
  const files = new Set([...(m.background?.scripts ?? [])]);
  for (const cs of m.content_scripts ?? []) for (const f of [...(cs.js ?? []), ...(cs.css ?? [])]) files.add(f);
  return [...files];
}

const lines = (file) => {
  const s = readFileSync(join(ROOT, file), 'utf8');
  return s === '' ? 0 : s.split('\n').length - (s.endsWith('\n') ? 1 : 0);
};

test('no shipped file is over the line limit, unless listed, and listed ones do not grow', () => {
  const problems = [];
  const files = shipped();
  for (const f of files) {
    const n = lines(f);
    const listed = baseline.files[f];
    if (listed === undefined) {
      if (n > baseline.limit) problems.push(`${f}: ${n} lines, over the limit of ${baseline.limit}. Split it along a seam it has (see player.js and saving.js, made from feed.js).`);
    } else if (n > listed) {
      problems.push(`${f}: ${n} lines, up from ${listed}. It may only shrink: split something out of it first.`);
    } else if (n <= baseline.limit) {
      problems.push(`${f}: ${n} lines, now within the limit: take it out of ${BASELINE}.`);
    } else if (n < listed) {
      problems.push(`${f}: ${n} lines, down from ${listed}: lower its entry in ${BASELINE} to ${n}.`);
    }
  }
  for (const f of Object.keys(baseline.files)) if (!files.includes(f)) problems.push(`${f} is listed in ${BASELINE} but no longer ships: take it out.`);
  assert.deepEqual(problems, []);
});

// Master's list, or null if master has none yet. Without master to compare
// with, the check is skipped, except on CI (which fetches it).
function baseList() {
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    git('rev-parse', '--verify', `${BASE_REF}^{commit}`);
  } catch {
    return undefined;
  }
  try {
    return JSON.parse(git('show', `${BASE_REF}:${BASELINE}`));
  } catch {
    return null;
  }
}

test('the list only goes down from master\'s', (t) => {
  const base = baseList();
  if (base === undefined) {
    assert.ok(!process.env.CI, `${BASE_REF} is missing on CI: the checkout must fetch it`);
    return t.skip(`no ${BASE_REF} to compare with`);
  }
  if (base === null) return t.skip(`${BASE_REF} has no ${BASELINE} yet`);
  const problems = [];
  if (baseline.limit > base.limit) problems.push(`the limit went up from ${base.limit} to ${baseline.limit}`);
  for (const [f, n] of Object.entries(baseline.files)) {
    if (base.files[f] === undefined) problems.push(`${f} was added to the list (at ${n})`);
    else if (n > base.files[f]) problems.push(`${f} went up from ${base.files[f]} to ${n}`);
  }
  assert.deepEqual(problems, [], 'Split the file instead of raising the list.');
});
