/*
 * Build the weekday packs: js/weekdays.js, 100 boards for each day, Monday first.
 *
 *   node scripts/generate-weekdays.js
 *
 * scripts/weekday-profile.json describes past LinkedIn dailies as measurements
 * only (size, tiles, wildcards, how often a merge ruins the board), never the boards.
 * Each day draws original boards shaped like that day's profiles, then keeps
 * the ones that play closest to them. Same seeds, same output.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const engine = require('../js/engine.js');
const { features, mulberry32 } = require('./grade.js');
const PROFILE = require('./weekday-profile.json');

const PER_DAY = 100;
const POOL = 2000; // boards drawn per day
const SLICES = 10;
const OUT = path.join(__dirname, '..', 'js', 'weekdays.js');

const pick = (list, rng) => list[Math.floor(rng() * list.length)];
function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Sumbreak only launched in November 2026, so there are five or six past boards per
// weekday. Each day therefore also learns from the days either side, at half weight.
const nearby = (day) => [...PROFILE[day], ...PROFILE[day], ...(PROFILE[day - 1] || []), ...(PROFILE[day + 1] || [])];

// Leave gaps in a mirrored layout, keeping the rest in one piece.
function gaps(p, rng) {
  const total = p.rows * p.cols;
  const near = engine.neighbours(p.rows, p.cols);
  for (let tries = 0; tries < 60; tries++) {
    const out = new Set();
    if ((total - p.tiles) % 2) out.add(Math.floor(rng() * total)); // an odd gap has no twin
    for (let k = 0; out.size < total - p.tiles && k < 60; k++) {
      const x = Math.floor(rng() * total);
      if (new Set([...out, x, total - 1 - x]).size <= total - p.tiles) out.add(x).add(total - 1 - x);
    }
    const seen = new Set([[...Array(total).keys()].find((x) => !out.has(x))]);
    for (const x of seen) near[x].forEach((y) => { if (!out.has(y)) seen.add(y); });
    if (out.size === total - p.tiles && seen.size === p.tiles) return out;
  }
  return null;
}

// Play a game backwards: start from the last number and keep splitting tiles apart.
function drawPuzzle(p, rng) {
  const near = engine.neighbours(p.rows, p.cols);
  const blocked = gaps(p, rng);
  if (!blocked) return null;
  const tiles = new Array(p.rows * p.cols).fill(null);
  const cells = shuffle(tiles.map((_, i) => i).filter((i) => !blocked.has(i)), rng);
  // Aim near the past board's last number, not always at it, for variety.
  tiles[cells[0]] = p.final * (p.final % 4 ? 1 : pick([0.5, 1, 1, 2], rng));
  const wilds = shuffle(p.wilds ? p.wilds.split(' ') : [], rng);
  const favourBig = rng() * 1.5;
  for (let left = p.tiles - 1; left > 0; left--) {
    const splits = [];
    for (const to of cells) {
      if (!engine.isNumber(tiles[to])) continue;
      for (const from of near[to]) {
        if (tiles[from] !== null || blocked.has(from)) continue;
        const v = tiles[to];
        const w = wilds[wilds.length - 1];
        const before = w && (w[0] === '+' ? v - Number(w.slice(1)) : v / Number(w.slice(1)));
        if (w && before >= 1 && Number.isInteger(before) && rng() * left < wilds.length * 1.3) {
          splits.push(rng() < 0.5 ? [to, from, before, w] : [to, from, w, before]);
        } else if (v % 2 === 0) splits.push([to, from, v / 2, v / 2]);
      }
    }
    if (!splits.length) return null;
    const weight = splits.map((s) => tiles[s[0]] ** favourBig);
    let at = rng() * weight.reduce((x, y) => x + y, 0);
    const [to, from, a, b] = splits[weight.findIndex((w) => (at -= w) <= 0)] || splits[0];
    if (!engine.isNumber(a) || !engine.isNumber(b)) wilds.pop();
    tiles[to] = a;
    tiles[from] = b;
  }
  if (wilds.length) return null;
  const puzzle = { rows: p.rows, cols: p.cols, tiles };
  const f = features(puzzle, 12);
  return f && { puzzle, f };
}

const KEYS = { traps: 2.5, risky: 1, openings: 1, safeOpenings: 2, ones: 1.5 };

// One slice of a day's pool. Slices have their own seeds, so they can run at once.
function drawSlice({ day, slice }) {
  const rng = mulberry32(0x5a3d + day * 7919 + slice * 104729);
  const profiles = nearby(day);
  const pool = [];
  const seen = new Set();
  for (let i = slice; i < POOL; i += SLICES) {
    let drawn = null;
    for (let tries = 0; !drawn && tries < 300; tries++) drawn = drawPuzzle(profiles[i % profiles.length], rng);
    if (drawn && !seen.has(drawn.f.print)) pool.push(drawn);
    if (drawn) seen.add(drawn.f.print);
  }
  return pool;
}

// Boards already in some day, plus fingerprints of past dailies so none is repeated.
const taken = new Set(PROFILE.flat().map((p) => p.print));

function chooseDay(day, pool) {
  const rng = mulberry32(0x77 + day);
  const everyone = PROFILE.flat();
  const sd = {};
  for (const k in KEYS) {
    const mean = everyone.reduce((s, p) => s + p[k], 0) / everyone.length;
    sd[k] = Math.sqrt(everyone.reduce((s, p) => s + (p[k] - mean) ** 2, 0) / everyone.length);
  }
  // Deal the day's profiles round and round; each takes its nearest unused board.
  const chosen = [];
  const used = new Set();
  const order = shuffle(nearby(day), rng);
  for (let i = 0; i < PER_DAY; i++) {
    const p = order[i % order.length];
    let best = -1, bestD = Infinity;
    pool.forEach((b, j) => {
      if (used.has(j) || taken.has(b.f.print) || b.f.rows !== p.rows || b.f.cols !== p.cols || b.f.tiles !== p.tiles) return;
      let d = b.f.wilds === p.wilds ? 0 : 5;
      for (const k in KEYS) d += KEYS[k] * ((b.f[k] - p[k]) / sd[k]) ** 2;
      if (d < bestD) { bestD = d; best = j; }
    });
    used.add(best);
    taken.add(pool[best].f.print);
    chosen.push(pool[best].puzzle);
  }
  return shuffle(chosen, rng);
}

if (!isMainThread) {
  parentPort.postMessage(drawSlice(workerData));
} else {
  const jobs = [];
  for (let slice = 0; slice < SLICES; slice++) for (let day = 6; day >= 0; day--) jobs.push({ day, slice });
  const pools = Array.from({ length: 7 }, () => []);
  let left = jobs.length;
  const run = () => {
    const job = jobs.shift();
    if (!job) return;
    new Worker(__filename, { workerData: job })
      .on('error', (e) => { throw e; })
      .on('message', (pool) => {
        pools[job.day][job.slice] = pool;
        if (--left === 0) {
          const days = pools.map((p, day) => chooseDay(day, p.flat()));
          console.log('chose from ' + pools.map((p) => p.flat().length).join(', '));
          fs.writeFileSync(OUT, '/* Weekday boards, Monday first. Generated by scripts/generate-weekdays.js. Do not edit by hand. */\n' +
            'window.SUMBREAK_WEEKDAYS = [\n' + days.map((d) => '[\n' + d.map((p) => JSON.stringify(p)).join(',\n') + '\n]').join(',\n') + '\n];\n');
        }
        run();
      });
  };
  for (let i = 0; i < Math.max(1, os.cpus().length - 4); i++) run();
}
