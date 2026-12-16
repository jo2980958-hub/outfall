import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  addReading, monthsToFlag, breachInFlaggedWindow, windowCells, windowCounts, CHRONIC_MONTHS, FAR_MONTHS, WINDOW, NO_DATA,
} from './window.js';
import { monthIndex } from './calendar.js';

const realRows = JSON.parse(readFileSync(new URL('./fixtures/real-rows.json', import.meta.url), 'utf8'));

const M0 = monthIndex('2025-01');

/**
 * Series from a pattern string, one char per month starting at `start`:
 * '.' within (value 5 against 10), 'o' over by 10%, 'F' over by 50% (far for both groups),
 * 'g' over by 25% (far for Group II only), ' ' no report.
 * @param {string} pattern
 * @param {number} [start]
 */
function series(pattern, start = M0) {
  /** @type {import('./window.js').Series} */
  const s = new Map();
  const value = { '.': 5, o: 11, F: 15, g: 12.5 };
  [...pattern].forEach((c, k) => {
    if (c !== ' ') addReading(s, start + k, '<=', 10, /** @type {any} */ (value)[c]);
  });
  return s;
}

/** The oracle's months_to_flag (s1_multiyear.py), transcribed over the same series. */
function oracleMonthsToFlag(/** @type {import('./window.js').Series} */ s, /** @type {string} */ g, /** @type {number} */ m) {
  const trc = g === '1' ? 40 : g === '2' ? 20 : null;
  let best = 99;
  for (let end = m; end < m + 6; end++) {
    const past = [];
    for (let k = end - 5; k <= m; k++) past.push(s.get(k));
    const fut = end - m;
    let need = Math.max(0, 4 - past.filter((x) => x && x.over).length);
    if (need <= fut) best = Math.min(best, need);
    if (trc !== null) {
      need = Math.max(0, 2 - past.filter((x) => x && x.over && x.pct >= trc).length);
      if (need <= fut) best = Math.min(best, need);
    }
  }
  return best;
}

test('constants are the CFR numbers', () => {
  assert.equal(CHRONIC_MONTHS, 4);
  assert.equal(FAR_MONTHS, 2);
  assert.equal(WINDOW, 6);
  assert.equal(NO_DATA, 99);
});

test('addReading keeps the worst value in a month: over beats within', () => {
  const s = new Map();
  addReading(s, M0, '<=', 10, 11);
  addReading(s, M0, '<=', 10, 2);
  assert.equal(s.get(M0).over, true);
  const t = new Map();
  addReading(t, M0, '<=', 10, 2);
  addReading(t, M0, '<=', 10, 11);
  assert.equal(t.get(M0).over, true);
});

test('addReading keeps the larger percent when both are over, or both within', () => {
  const s = new Map();
  addReading(s, M0, '<=', 10, 12);
  addReading(s, M0, '<=', 10, 11);
  assert.equal(s.get(M0).pct, 20);
  addReading(s, M0, '<=', 10, 15);
  assert.equal(s.get(M0).pct, 50);
  const w = new Map();
  addReading(w, M0, '<=', 10, 2);
  addReading(w, M0, '<=', 10, 8);
  assert.equal(w.get(M0).pct, -20);
});

test('addReading: an equal result does not replace the first', () => {
  const s = new Map();
  addReading(s, M0, '<=', 10, 11);
  const first = s.get(M0);
  addReading(s, M0, '<=', 20, 22);
  assert.equal(s.get(M0), first);
});

test('addReading: lower limits (>=) breach downwards', () => {
  const s = new Map();
  addReading(s, M0, '>=', 5, 3);
  assert.deepEqual(s.get(M0), { over: true, pct: 40 });
});

// Months to flag at every chronic count 0-4, no far line (group "").
const CHRONIC = [
  ['......', 4], ['.....o', 3], ['....oo', 2], ['...ooo', 1], ['..oooo', 0], ['oooooo', 0],
  ['o.....', 4], ['oo....', 4], ['ooo...', 4], ['o....o', 3], ['.o.o.o', 1], ['oo.o..', 3],
];
for (const [p, n] of CHRONIC) {
  test(`months to flag, no far line, "${p}" -> ${n}`, () => {
    const s = series(/** @type {string} */ (p));
    assert.equal(monthsToFlag(s, '', M0 + 5), n);
  });
}

// Far-over months (2 of 6) for Group I and Group II.
const FAR = [
  ['.....F', '1', 1], ['....FF', '1', 0], ['F....F', '1', 0], ['F.....', '1', 2], ['.....g', '1', 2],
  ['.....g', '2', 1], ['....gg', '2', 0], ['...g.F', '2', 0], ['....oo', '2', 2], ['FF....', '1', 0],
  ['F.....', '2', 2], ['.F....', '2', 1], ['......', '1', 2], ['ooo..F', '1', 0],
];
for (const [p, g, n] of FAR) {
  test(`months to flag, group ${g}, "${p}" -> ${n}`, () => {
    assert.equal(monthsToFlag(series(/** @type {string} */ (p)), /** @type {string} */ (g), M0 + 5), n);
  });
}

test('months to flag with no data at all: four bad months away, or two far ones', () => {
  assert.equal(monthsToFlag(new Map(), '', M0), 4);
  assert.equal(monthsToFlag(new Map(), '1', M0), 2);
});

test('months to flag: future months are unknown, not good', () => {
  // three overs then nothing reported: one more bad month in the next three flags it
  const s = series('ooo');
  assert.equal(monthsToFlag(s, '', M0 + 2), 1);
  assert.equal(monthsToFlag(s, '', M0 + 5), 4);
});

test('windows run across fiscal years (Jul-Dec 2025 spans FY2025 and FY2026)', () => {
  const start = monthIndex('2025-07');
  const s = series('oooo..', start);
  assert.equal(monthsToFlag(s, '', monthIndex('2025-10')), 0);
  assert.equal(breachInFlaggedWindow(s, '', monthIndex('2025-07')), 'chronic');
  assert.equal(breachInFlaggedWindow(s, '', monthIndex('2025-10')), 'chronic');
});

test('breachInFlaggedWindow: within or missing months are never flagged', () => {
  const s = series('o.oo o');
  assert.equal(breachInFlaggedWindow(s, '', M0 + 1), null);
  assert.equal(breachInFlaggedWindow(s, '', M0 + 4), null);
  assert.equal(breachInFlaggedWindow(s, '', M0 + 30), null);
});

test('breachInFlaggedWindow: four of six is chronic for every breach in the window', () => {
  const s = series('o.oo.o');
  for (const k of [0, 2, 3, 5]) assert.equal(breachInFlaggedWindow(s, '', M0 + k), 'chronic', `month ${k}`);
});

test('breachInFlaggedWindow: three of six is not', () => {
  const s = series('o.o..o');
  for (const k of [0, 2, 5]) assert.equal(breachInFlaggedWindow(s, '', M0 + k), null);
});

test('breachInFlaggedWindow: seven months apart is outside one window', () => {
  const s = series('oo.....oo');
  assert.equal(breachInFlaggedWindow(s, '', M0), null);
});

test('breachInFlaggedWindow: two far months flag only the far months', () => {
  const s = series('F.o..F');
  assert.equal(breachInFlaggedWindow(s, '1', M0), 'far');
  assert.equal(breachInFlaggedWindow(s, '1', M0 + 5), 'far');
  assert.equal(breachInFlaggedWindow(s, '1', M0 + 2), null);
  assert.equal(breachInFlaggedWindow(s, '', M0), null);
});

test('breachInFlaggedWindow: 25% over is far for Group II, not Group I', () => {
  const s = series('g...g.');
  assert.equal(breachInFlaggedWindow(s, '2', M0), 'far');
  assert.equal(breachInFlaggedWindow(s, '1', M0), null);
});

test('exactly at the line counts as far (pct >= line)', () => {
  const s = new Map();
  addReading(s, M0, '<=', 100, 140);
  addReading(s, M0 + 1, '<=', 100, 140);
  assert.equal(breachInFlaggedWindow(s, '1', M0), 'far');
  const t = new Map();
  addReading(t, M0, '<=', 100, 120);
  addReading(t, M0 + 1, '<=', 100, 120);
  assert.equal(breachInFlaggedWindow(t, '2', M0), 'far');
});

test('1.4 x a limit of 1 lands a hair under 40% in doubles and is not far (same as the oracle)', () => {
  const s = new Map();
  addReading(s, M0, '<=', 1, 1.4);
  addReading(s, M0 + 1, '<=', 1, 1.4);
  assert.equal(breachInFlaggedWindow(s, '1', M0), null);
  assert.equal(monthsToFlag(s, '1', M0 + 1), 2);
});

test('a broken zero limit is far over', () => {
  const s = new Map();
  addReading(s, M0, '<=', 0, 0.5);
  addReading(s, M0 + 3, '<=', 0, 0.5);
  assert.equal(breachInFlaggedWindow(s, '2', M0), 'far');
});

test('windowCells and windowCounts', () => {
  const s = series('.oF g');
  const cells = windowCells(s, '1', M0 + 5);
  assert.equal(cells.length, 6);
  assert.deepEqual(cells.map((c) => c.reported), [true, true, true, false, true, false]);
  assert.deepEqual(cells.map((c) => c.over), [false, true, true, false, true, false]);
  assert.deepEqual(cells.map((c) => c.far), [false, false, true, false, false, false]);
  assert.equal(cells[3].pct, null);
  assert.equal(cells[1].pct, 10);
  assert.deepEqual(windowCounts(s, '1', M0 + 5), { over: 3, far: 1, reported: 4, hasFarLine: true });
  assert.deepEqual(windowCounts(s, '', M0 + 5), { over: 3, far: 0, reported: 4, hasFarLine: false });
});

// Exhaustive: every pattern of six months over {within, over, far, gap} for each group,
// checked against the oracle's months_to_flag at every month of the window and after.
const SYMS = ['.', 'o', 'F', ' '];
for (const g of ['', '1', '2']) {
  test(`exhaustive 4^6 patterns, group "${g}": months to flag equals the oracle's`, () => {
    for (let code = 0; code < 4 ** 6; code++) {
      let p = '';
      for (let k = 0, c = code; k < 6; k++, c = Math.floor(c / 4)) p += SYMS[c % 4];
      const s = series(p);
      for (let m = M0 - 1; m <= M0 + 8; m++) {
        assert.equal(monthsToFlag(s, g, m), oracleMonthsToFlag(s, g, m), `"${p}" at +${m - M0}`);
      }
    }
  });
}

// Golden: real row pairs. Two months of the same real row at the far-line boundary are far
// exactly when the oracle's percent reaches the line.
for (const [i, r] of realRows.entries()) {
  if (!r.usable || !r.kind.startsWith('far_line')) continue;
  test(`real far-line row ${i} (${r.kind}, ${r.permit} ${r.parameter}): two such months ${r.pct >= (r.group === '1' ? 40 : 20) ? 'are' : 'are not'} far`, () => {
    const s = new Map();
    addReading(s, M0, r.qualifier, Number(r.limitRaw), Number(r.valueRaw));
    addReading(s, M0 + 1, r.qualifier, Number(r.limitRaw), Number(r.valueRaw));
    const line = r.group === '1' ? 40 : 20;
    assert.equal(breachInFlaggedWindow(s, r.group, M0) === 'far', r.pct >= line);
  });
}
