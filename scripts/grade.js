/* Measures how a Sumbreak board plays, for matching boards to past dailies. */
'use strict';

const { createHash } = require('crypto');
const engine = require('../js/engine.js');

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The same short code for a board and all its turned and mirrored versions.
function fingerprint({ rows, cols, tiles }) {
  const keys = [];
  for (const [fr, fc] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
    const at = (r, c) => tiles[(fr ? rows - 1 - r : r) * cols + (fc ? cols - 1 - c : c)];
    const byRow = [], byCol = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) byRow.push(at(r, c));
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) byCol.push(at(r, c));
    keys.push(rows + 'x' + cols + ':' + byRow.join(), cols + 'x' + rows + ':' + byCol.join());
  }
  return createHash('sha1').update(keys.sort()[0]).digest('hex').slice(0, 12);
}

// null if the board cannot be finished.
function features(puzzle, runs = 24) {
  if (!engine.solve(puzzle)) return null;
  const rng = mulberry32(7);
  const known = new Map();
  const alive = (tiles) => {
    const key = tiles.join();
    if (!known.has(key)) known.set(key, engine.isSolved(tiles) || engine.solve(puzzle, tiles) !== null);
    return known.get(key);
  };
  // Play it through several times without ever losing, noting how many of the
  // merges on offer would have ruined the board, and how many turns had one.
  let traps = 0, offers = 0, risky = 0, turns = 0, last = 0;
  for (let k = 0; k < runs; k++) {
    let tiles = puzzle.tiles;
    while (!engine.isSolved(tiles)) {
      const after = engine.moves(puzzle, tiles).map(([a, b]) => engine.apply(tiles, a, b));
      const good = after.filter(alive);
      traps += after.length - good.length;
      offers += after.length;
      risky += after.length > good.length ? 1 : 0;
      turns++;
      tiles = good[Math.floor(rng() * good.length)];
    }
    last = tiles.find((t) => t !== null);
  }
  const first = engine.moves(puzzle, puzzle.tiles);
  const wild = puzzle.tiles.filter((t) => typeof t === 'string');
  const n = puzzle.tiles.filter((t) => t !== null).length;
  return {
    print: fingerprint(puzzle),
    rows: puzzle.rows,
    cols: puzzle.cols,
    tiles: n,
    wild: wild.length,
    wilds: wild.sort().join(' '),
    traps: +(traps / offers).toFixed(3),
    risky: +(risky / runs).toFixed(2),
    openings: first.length,
    safeOpenings: +(first.filter(([a, b]) => alive(engine.apply(puzzle.tiles, a, b))).length / first.length).toFixed(3),
    final: Math.round(last),
    ones: +(puzzle.tiles.filter((t) => t === Math.min(...puzzle.tiles.filter(engine.isNumber))).length / n).toFixed(3),
  };
}

module.exports = { features, mulberry32 };
