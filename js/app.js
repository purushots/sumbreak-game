/* Sumbreak: merging tiles. Puzzle logic is in engine.js, the rest of the page in shell.js. */
(function () {
  'use strict';

  const E = window.SumbreakEngine;
  const $ = (id) => document.getElementById(id);
  const boardEl = $('board');
  let near, cells;
  let picked = -1;    // tile chosen by tapping, waiting for its partner
  let drag = null;    // { id, from, x, y, to }
  let hinted = null;  // [from, to] on show
  let landed = -1;    // square that just received a merge

  const shell = window.Shell({
    id: 'sumbreak',
    name: 'Sumbreak',
    pack: window.SUMBREAK_WEEKDAYS,
    colors: ['#ffcf45', '#f58a3c', '#b93f3a', '#5f2f75'],
    size: (p) => p.rows + ' by ' + p.cols,
    fresh: (p) => p.tiles,
    build,
    draw,
    hint,
    share: () => 'Merged down to ' + state.play.find((t) => t !== null),
  });
  const { state } = shell;

  // ---------- Board ----------

  // Equal numbers always share a colour, and doubling a number deepens it. Numbers
  // built from 3 or 5 get their own families, so a 3 never looks like a 4.
  function shade(n) {
    let odd = n, step = 0;
    while (odd % 2 === 0) { odd /= 2; step++; }
    const family = odd === 1 ? 'a' : odd === 3 ? 'b' : odd === 5 ? 'c' : 'd';
    return family + Math.min(step, family === 'a' ? 10 : 4);
  }

  const spoken = (t) => (t === null ? 'Empty' : E.isNumber(t) ? String(t) : t[0] === '+' ? 'Add ' + t.slice(1) : 'Times ' + t.slice(1));

  function build() {
    const p = state.puzzle;
    near = E.neighbours(p.rows, p.cols);
    picked = landed = -1;
    drag = hinted = null;
    boardEl.style.setProperty('--rows', p.rows);
    boardEl.style.setProperty('--cols', p.cols);
    boardEl.style.setProperty('--fit', Math.min(1, p.cols / p.rows));
    boardEl.innerHTML = '';
    cells = p.tiles.map((_, i) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cell';
      cell.addEventListener('click', (e) => { if (e.detail === 0) tap(i); }); // keyboard only; pointers are below
      boardEl.appendChild(cell);
      return cell;
    });
  }

  function draw() {
    const { puzzle, play } = state;
    play.forEach((t, i) => {
      const cell = cells[i];
      cell.innerHTML = '';
      cell.classList.toggle('empty', t === null);
      cell.setAttribute('aria-label', spoken(t) + ', row ' + (Math.floor(i / puzzle.cols) + 1) + ', column ' + (i % puzzle.cols + 1));
      if (t === null) return;
      const tile = document.createElement('span');
      tile.className = 'tile ' + (E.isNumber(t) ? shade(t) : 'wild') + (i === landed ? ' landed' : '');
      tile.dataset.digits = Math.min(4, String(t).length);
      tile.textContent = t;
      cell.appendChild(tile);
    });
    landed = -1;
    mark();
    const stuck = !state.won && !E.isSolved(play) && !E.moves(puzzle, play).length;
    $('stuckPanel').hidden = !stuck;
    if (!state.won) $('tools').hidden = stuck;
  }

  // Shows the picked tile, where it can go, and any hint.
  function mark() {
    cells.forEach((cell, i) => {
      cell.classList.toggle('picked', i === picked);
      cell.classList.toggle('open', picked !== -1 && near[picked].includes(i) && E.merge(state.play[picked], state.play[i]) !== null);
      cell.classList.toggle('from', !!hinted && hinted[0] === i);
      cell.classList.toggle('to', !!hinted && hinted[1] === i);
    });
  }

  // ---------- Merging ----------

  function tryMerge(from, to) {
    const { play } = state;
    picked = -1;
    if (E.merge(play[from], play[to]) === null) {
      const wilds = [from, to].filter((i) => !E.isNumber(play[i])).length;
      shell.message(play[to] === null ? 'Tiles can’t move into a gap.' : wilds === 2 ? 'Two wildcards can’t merge.' : 'Numbers must match to merge.', 'error');
      window.Feel.play('error');
      mark();
      return;
    }
    hinted = null;
    landed = to;
    shell.message('');
    shell.commit(E.apply(play, from, to));
    window.Feel.play(E.isNumber(play[from]) && E.isNumber(play[to]) ? 'place' : 'alt');
    if (E.isSolved(state.play)) shell.win();
  }

  function tap(i) {
    if (shell.busy()) return;
    if (picked !== -1 && picked !== i && near[picked].includes(i) && state.play[i] !== null) {
      // A neighbour that doesn't match becomes the new pick, so a slip costs nothing.
      if (E.merge(state.play[picked], state.play[i]) !== null) { tryMerge(picked, i); return; }
    }
    picked = state.play[i] === null || picked === i ? -1 : i;
    if (picked !== -1) window.Feel.play('mark');
    shell.message('');
    mark();
  }

  boardEl.addEventListener('pointerdown', (e) => {
    const from = cells.indexOf(e.target.closest('.cell'));
    if (shell.busy() || e.button || drag || from === -1) return;
    drag = { id: e.pointerId, from, x: e.clientX, y: e.clientY, to: -1, moved: false };
    boardEl.setPointerCapture(e.pointerId);
  });
  boardEl.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id || state.play[drag.from] === null) return;
    const size = cells[0].offsetWidth;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    const { cols } = state.puzzle;
    const across = Math.abs(dx) > Math.abs(dy);
    const to = drag.from + (across ? Math.sign(dx) : Math.sign(dy) * cols);
    drag.to = Math.max(Math.abs(dx), Math.abs(dy)) > size * 0.35 && near[drag.from].includes(to) ? to : -1;
    // The tile slides one way at a time, as far as the next square.
    const reach = (d) => Math.max(-size, Math.min(size, d));
    const tile = cells[drag.from].firstElementChild;
    tile.style.transform = across ? `translateX(${reach(dx)}px)` : `translateY(${reach(dy)}px)`;
    cells.forEach((cell, i) => {
      cell.classList.toggle('dragging', i === drag.from);
      cell.classList.toggle('under', i === drag.to && E.merge(state.play[drag.from], state.play[i]) !== null);
    });
  });
  function endDrag(e, cancelled) {
    if (!drag || e.pointerId !== drag.id) return;
    const { from, to, moved } = drag;
    drag = null;
    cells.forEach((cell) => cell.classList.remove('dragging', 'under'));
    if (cells[from].firstElementChild) cells[from].firstElementChild.style.transform = '';
    if (cancelled) return;
    if (!moved) tap(from);
    else if (to !== -1) tryMerge(from, to);
  }
  boardEl.addEventListener('pointerup', (e) => endDrag(e, false));
  boardEl.addEventListener('pointercancel', (e) => endDrag(e, true));

  boardEl.addEventListener('keydown', (e) => {
    const i = cells.indexOf(document.activeElement);
    const { cols } = state.puzzle;
    const to = i + { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key];
    if (i === -1 || Number.isNaN(to)) return;
    e.preventDefault();
    if (near[i].includes(to)) cells[to].focus();
  });

  // ---------- Hint and dead ends ----------

  // Steps back to the latest position that can still be finished.
  function lastGood() {
    let back = 0;
    while (!E.solve(state.puzzle, state.play)) { state.play = state.undo.pop(); back++; }
    picked = -1;
    hinted = null;
    document.getElementById('undoBtn').disabled = !state.undo.length;
    draw();
    shell.save();
    return back;
  }

  function hint() {
    if (hinted) { tryMerge(...hinted); return; } // a second press plays it
    const back = lastGood();
    hinted = E.solve(state.puzzle, state.play)[0];
    mark();
    const [a, b] = hinted.map((i) => state.play[i]);
    const way = { '-1': 'to its left', 1: 'to its right' }[hinted[1] - hinted[0]] || (hinted[1] < hinted[0] ? 'above' : 'below');
    shell.message((back ? 'Went back ' + (back === 1 ? 'a move' : back + ' moves') + ' to where it could still be solved. ' : '') +
      'Drop the ' + a + ' on the ' + b + ' ' + way + '.');
    window.Feel.play('hint');
  }

  $('lastGoodBtn').addEventListener('click', () => {
    const back = lastGood();
    shell.message('Went back ' + (back === 1 ? 'a move.' : back + ' moves.'));
    window.Feel.play('erase');
  });
  $('restartBtn').addEventListener('click', shell.clear);
  // Undo and Clear redraw the board, so drop any pick or hint first.
  ['undoBtn', 'clearBtn', 'restartBtn'].forEach((id) => $(id).addEventListener('click', () => { picked = -1; hinted = null; }, true));

  shell.begin();
  window.__sumbreak = { state, tryMerge, playDay: shell.playDay }; // for automated tests
})();
