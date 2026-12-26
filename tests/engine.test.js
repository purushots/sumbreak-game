'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engine.js');

const board = (rows, cols, ...tiles) => ({ rows, cols, tiles });

test('equal numbers add up, others refuse', () => {
  assert.equal(E.merge(4, 4), 8);
  assert.equal(E.merge(4, 2), null);
  assert.equal(E.merge(4, null), null);
});

test('wildcards work from either side, but not on each other', () => {
  assert.equal(E.merge('×4', 3), 12);
  assert.equal(E.merge(3, '+2'), 5);
  assert.equal(E.merge('×2', '+2'), null);
});

test('the total lands on the target and leaves a gap', () => {
  assert.deepEqual(E.apply([1, 1, 2], 0, 1), [null, 2, 2]);
});

test('direction decides whether a row can be finished', () => {
  const p = board(1, 3, 1, 1, 2);
  assert.ok(E.solve(p));
  assert.equal(E.solve(p, [2, null, 2]), null);
});

test('a lone wildcard is not a win', () => {
  assert.equal(E.isSolved(['×2', null]), false);
  assert.equal(E.isSolved([null, 8]), true);
});

// The solver only tries the smallest number's merges, so check it against a full search.
test('solver agrees with trying everything', () => {
  let seed = 11;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
  const full = (p, tiles, seen = new Map()) => {
    if (E.isSolved(tiles)) return true;
    const key = tiles.join();
    if (!seen.has(key)) seen.set(key, E.moves(p, tiles).some(([a, b]) => full(p, E.apply(tiles, a, b), seen)));
    return seen.get(key);
  };
  const kinds = [1, 1, 1, 2, 2, 3, 4, 4, 8, '+1', '+2', '×2', null];
  let yes = 0;
  for (let k = 0; k < 4000; k++) {
    const p = board(2 + rnd(2), 3, ...[]);
    p.tiles = Array.from({ length: p.rows * 3 }, () => kinds[rnd(kinds.length)]);
    if (!p.tiles.some(E.isNumber)) continue;
    const truth = full(p, p.tiles);
    if (truth) yes++;
    assert.equal(E.solve(p) !== null, truth, JSON.stringify(p));
  }
  assert.ok(yes > 100, 'enough solvable boards: ' + yes);
});
