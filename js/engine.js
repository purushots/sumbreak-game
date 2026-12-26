/* Sumbreak puzzle logic: merge neighbours until one number is left.
 * Works in the browser (window.SumbreakEngine) and in Node.
 *
 * A puzzle is { rows, cols, tiles } with tiles left to right, top to bottom:
 * a number, '+2' or '×2' for a wildcard, or null for a gap. Two equal numbers
 * merge into their sum; a wildcard merges with any number. The result lands on
 * the square you drop onto, the other square stays empty, and nothing slides. */
(function () {
  'use strict';

  const isNumber = (t) => typeof t === 'number';

  function neighbours(rows, cols) {
    const out = [];
    for (let i = 0; i < rows * cols; i++) {
      const c = i % cols;
      const list = [];
      if (i >= cols) list.push(i - cols);
      if (c < cols - 1) list.push(i + 1);
      if (i < (rows - 1) * cols) list.push(i + cols);
      if (c > 0) list.push(i - 1);
      out.push(list);
    }
    return out;
  }

  // What two tiles make, or null if they don't merge.
  function merge(a, b) {
    if (a === null || b === null) return null;
    if (isNumber(a) && isNumber(b)) return a === b ? a + b : null;
    if (!isNumber(a) && !isNumber(b)) return null;
    const wild = isNumber(a) ? b : a;
    const n = isNumber(a) ? a : b;
    const by = Number(wild.slice(1));
    return wild[0] === '+' ? n + by : n * by;
  }

  function apply(tiles, from, to) {
    const next = tiles.slice();
    next[to] = merge(tiles[from], tiles[to]);
    next[from] = null;
    return next;
  }

  function moves(puzzle, tiles) {
    const near = neighbours(puzzle.rows, puzzle.cols);
    const out = [];
    tiles.forEach((t, from) => {
      if (t === null) return;
      for (const to of near[from]) if (merge(t, tiles[to]) !== null) out.push([from, to]);
    });
    return out;
  }

  const isSolved = (tiles) => {
    const left = tiles.filter((t) => t !== null);
    return left.length === 1 && isNumber(left[0]);
  };

  // One way to finish from here as a list of [from, to], or null if there is none.
  //
  // Numbers only ever grow, so the smallest number can only merge with a twin or a
  // wildcard that is already beside it, and doing that first never hurts. Trying
  // only the smallest number's merges keeps the search short and still complete.
  function solve(puzzle, start) {
    const near = neighbours(puzzle.rows, puzzle.cols);
    const dead = new Set();

    function connected(tiles) {
      const first = tiles.findIndex((t) => t !== null);
      const seen = new Set([first]);
      const stack = [first];
      while (stack.length) {
        for (const y of near[stack.pop()]) {
          if (tiles[y] !== null && !seen.has(y)) { seen.add(y); stack.push(y); }
        }
      }
      return seen.size === tiles.filter((t) => t !== null).length;
    }

    function go(tiles) {
      if (isSolved(tiles)) return [];
      const key = tiles.join();
      if (dead.has(key)) return null;
      if (connected(tiles)) {
        const least = Math.min(...tiles.filter(isNumber));
        let options = null;
        tiles.forEach((t, i) => {
          if (t !== least) return;
          const list = near[i].filter((j) => merge(t, tiles[j]) !== null);
          if (!options || list.length < options.length) options = list.flatMap((j) => [[i, j], [j, i]]);
        });
        for (const [from, to] of options || []) {
          const rest = go(apply(tiles, from, to));
          if (rest) return [[from, to], ...rest];
        }
      }
      dead.add(key);
      return null;
    }
    return go(start || puzzle.tiles);
  }

  const api = { isNumber, neighbours, merge, apply, moves, isSolved, solve };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.SumbreakEngine = api;
})();
