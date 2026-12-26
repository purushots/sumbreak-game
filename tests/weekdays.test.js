'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const engine = require('../js/engine.js');

const win = {};
new Function('window', fs.readFileSync(path.join(__dirname, '..', 'js', 'weekdays.js'), 'utf8'))(win);
const PACK = win.SUMBREAK_WEEKDAYS;
const each = (check) => PACK.forEach((day, d) => day.forEach((p, i) => check(p, 'day ' + (d + 1) + ' board ' + (i + 1))));

test('weekdays: 100 different boards for each of the seven days', () => {
  assert.deepEqual(PACK.map((d) => d.length), new Array(7).fill(100));
  assert.equal(new Set(PACK.flat().map((p) => JSON.stringify(p))).size, 700);
});

test('weekdays: every board can be merged down to one number', () => each((p, label) => {
  const moves = engine.solve(p);
  assert.ok(moves, label + ': solvable');
  const end = moves.reduce((tiles, [from, to]) => {
    assert.ok(engine.moves(p, tiles).some(([a, b]) => a === from && b === to), label + ': legal move');
    return engine.apply(tiles, from, to);
  }, p.tiles);
  assert.ok(engine.isSolved(end), label + ': one number left');
}));
