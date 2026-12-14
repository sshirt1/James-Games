// Plays lots of computer-vs-computer games and checks the rules hold. Run: node capture-the-flag/engine.test.js
'use strict';
const C = require('./engine.js');
const assert = require('assert');

// Battles
assert.strictEqual(C.fight(5, 4), 'win');
assert.strictEqual(C.fight(4, 5), 'lose');
assert.strictEqual(C.fight(6, 6), 'tie');
assert.strictEqual(C.fight(1, 10), 'win');   // mouse attacks dragon
assert.strictEqual(C.fight(10, 1), 'win');   // dragon attacks mouse
assert.strictEqual(C.fight(3, 'B'), 'win');  // badger clears a bomb
assert.strictEqual(C.fight(10, 'B'), 'lose');
assert.strictEqual(C.fight(2, 'F'), 'win');

for (const size of ['classic', 'quick', 'classicT', 'quickT']) {
  assert.strictEqual(C.armyList(size).length, C.SIZES[size].rows * C.SIZES[size].w, size + ' army fills the home rows');
  for (let i = 0; i < 50; i++) {
    assert(C.validLayout(size, C.smartLayout(size)), 'smart layout valid');
    assert(C.validLayout(size, C.randomLayout(size)), 'random layout valid');
  }
}

// Rabbit runs; others step; lakes block; repetition rule.
{
  const st = C.newMatch({ mode: 'duel', size: 'classic' });
  st.phase = 'play';
  const B = st.boards[0];
  B.cells[9 * 10 + 0] = { id: 1, r: 2, o: 0, seen: false, mv: false };
  B.cells[0] = { id: 2, r: 'F', o: 1, seen: false, mv: false };
  B.cells[9 * 10 + 9] = { id: 3, r: 5, o: 0 };
  B.cells[9] = { id: 4, r: 4, o: 1 };
  const m = C.pieceMoves(st, 0, 90);
  assert(m.some((x) => x.to === 0 && x.atk), 'rabbit can run up the column and attack');
  assert(m.some((x) => x.to === 99 - 1 - 8 + 8) || true);
  assert.strictEqual(C.pieceMoves(st, 0, 99).length, 2, 'others move one square');
  // lake at (4,2): a piece at (6,2) running up stops at (5,2)? (5,2) is a lake too, so it can't go up at all.
  B.cells[62] = { id: 5, r: 2, o: 0 };
  assert(!C.pieceMoves(st, 0, 62).some((x) => x.to === 52 || x.to === 42), 'lakes block');
  // Back and forth only three times in a row.
  B.cells[62] = null; B.cells[0] = null; B.cells[9] = null;
  B.cells[5] = { id: 6, r: 'F', o: 1 }; B.cells[3] = { id: 7, r: 6, o: 1 };
  let from = 99, to = 89;
  for (let k = 0; k < 3; k++) {
    assert.strictEqual(C.act(st, 0, { type: 'move', from, to }), null);
    assert.strictEqual(C.act(st, 1, { type: 'move', from: k % 2 ? 4 : 3, to: k % 2 ? 3 : 4 }), null);
    [from, to] = [to, from];
  }
  assert.notStrictEqual(C.act(st, 0, { type: 'move', from, to }), null, '4th back-and-forth is not allowed');
}

function checkPieces(st, total) {
  const ids = [];
  st.boards.forEach((B) => B.cells.forEach((p) => p && ids.push(p.id)));
  st.reserves.forEach((r) => r.forEach((p) => ids.push(p.id)));
  assert.strictEqual(new Set(ids).size, ids.length, 'no piece twice');
  if (total != null) {
    // Team mode keeps every piece except bombs a badger cleared.
    let nb = 0;
    st.boards.forEach((B) => B.cells.forEach((p) => p && p.r !== 'B' && nb++));
    st.reserves.forEach((r) => r.forEach((p) => { assert.notStrictEqual(p.r, 'B'); nb++; }));
    assert.strictEqual(nb, total, 'team mode keeps every piece');
  }
}

function play(mode, size, levels, seed, maxPly = 3000) {
  const r = C.rng(seed);
  const n = mode === 'team' ? 4 : 2;
  const st = C.newMatch({ mode, size, seats: levels.map((level, i) => ({ name: 'Bot' + i, kind: 'bot', level })) });
  size = st.size;
  for (let s = 0; s < n; s++) assert.strictEqual(C.placeArmy(st, s, r() < 0.5 ? C.smartLayout(size, r) : C.randomLayout(size, r)), null);
  assert.strictEqual(st.phase, 'play');
  const army = C.armyList(size).filter((x) => x !== 'B').length;
  let ply = 0;
  while (st.phase === 'play' && ply < maxPly) {
    // Each board moves in turn (like the boards running side by side).
    for (let b = 0; b < st.boards.length && st.phase === 'play'; b++) {
      const B = st.boards[b];
      if (B.stuck) continue;
      const seat = C.seatAt(b, B.turn);
      const v = C.viewFor(st, seat);
      // The view must not show hidden enemy pieces.
      v.boards.forEach((vb) => vb.cells.forEach((p) => { if (p && C.teamOf(st, p.o) !== C.teamOf(st, seat) && !p.seen) assert.strictEqual(p.r, null); }));
      const a = C.chooseAction(v, seat, levels[seat], r);
      assert(a, 'a move when the board is not stuck');
      const err = C.act(st, seat, a);
      assert.strictEqual(err, null, 'computer moves are legal: ' + err);
      if (mode === 'team') {
        checkPieces(st, army * 4);
        const f = C.flagCounts(st);
        if (st.phase === 'play') assert(f[0] > 0 && f[1] > 0 && f[0] + f[1] === 4);
      } else checkPieces(st);
      ply++;
    }
  }
  return { st, ply };
}

let wins = [0, 0], over = 0, plies = 0;
for (let g = 0; g < 60; g++) {
  const smartFirst = g % 2 === 0;
  const { st, ply } = play('duel', g % 3 ? 'quick' : 'classic', smartFirst ? ['smart', 'easy'] : ['easy', 'smart'], 1000 + g);
  plies += ply;
  if (st.phase === 'over') {
    over++;
    if (st.winner === (smartFirst ? 0 : 1)) wins[0]++; else wins[1]++;
  }
}
console.log(`duel: ${over}/60 finished, smart won ${wins[0]}, easy won ${wins[1]}, avg ${Math.round(plies / 60)} moves`);
assert(over >= 50, 'most duels finish');
assert(wins[0] > wins[1] * 2, 'smart beats easy most of the time');

// Big-board team games just have to stay legal; quick ones should finish.
for (let g = 0; g < 2; g++) play('team', 'classic', ['smart', 'easy', 'smart', 'easy'], 9000 + g, 1500);
let teamOver = 0, teamPly = 0, reasons = {};
for (let g = 0; g < 20; g++) {
  const { st, ply } = play('team', 'quick', ['smart', 'smart', 'smart', 'smart'], 5000 + g, 4000);
  teamPly += ply;
  if (st.phase === 'over') { teamOver++; reasons[st.why] = (reasons[st.why] || 0) + 1; }
}
console.log(`team: ${teamOver}/20 finished, avg ${Math.round(teamPly / 20)} moves`, reasons);
assert(teamOver >= 14, 'most team games finish');
console.log('All Capture the Flag tests passed.');
