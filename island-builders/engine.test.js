// Rules test: node island-builders/engine.test.js
const IB = require('./engine.js');
const assert = require('assert');
const G = IB.geo();
assert.strictEqual(G.hexes.length, 19); assert.strictEqual(G.verts.length, 54); assert.strictEqual(G.edges.length, 72); assert.strictEqual(G.coast.length, 30);

function botGame(seed, n, levels) {
  const s = IB.newGame({ seed, players: Array.from({ length: n }, (_, i) => ({ name: 'Bot' + i, kind: 'bot', level: levels[i % levels.length] })) });
  // tiles
  const counts = {}; s.tiles.forEach((t) => (counts[t.res] = (counts[t.res] || 0) + 1));
  assert.deepStrictEqual(counts, { wood: 4, brick: 3, wheat: 4, wool: 4, stone: 3, desert: 1 });
  let steps = 0;
  while (s.phase !== 'over' && steps < 20000) {
    steps++;
    if (s.phase === 'discard') {
      const p = Number(Object.keys(s.discard)[0]);
      const r = IB.apply(s, { type: 'discard', p, cards: IB.botDiscard(s, p) });
      assert(r.ok, r.err);
      continue;
    }
    const a = IB.botMove(s);
    const r = IB.apply(s, a);
    if (!r.ok) throw new Error(`seed ${seed} step ${steps} ${s.phase} ${JSON.stringify(a)}: ${r.err}`);
    // bank + hands always add up to 19 of each
    for (const res of IB.RES) assert.strictEqual(s.bank[res] + s.players.reduce((t, p) => t + p.hand[res], 0), 19, 'card count ' + res);
    assert(s.players.every((p) => IB.RES.every((res) => p.hand[res] >= 0)));
    if (s.round > 400) break;
  }
  return s;
}
let wins = 0, rounds = 0;
const N = 150;
for (let i = 1; i <= N; i++) {
  const s = botGame(i, 2 + (i % 3), i % 2 ? ['smart'] : ['smart', 'easy']);
  if (s.phase === 'over') { wins++; rounds += s.round; assert(IB.points(s, s.winner) >= s.target); }
}
console.log(`${wins}/${N} computer games finished, ${(rounds / wins).toFixed(1)} rounds on average`);
assert(wins >= N * 0.95, 'games should finish');

// longest road and blocking
{
  const s = IB.newGame({ seed: 7, players: [{ kind: 'bot' }, { kind: 'bot' }] });
  s.phase = 'main';
  const h = G.hexes[9], path = h.e.slice(0, 5); // 5 sides of the middle hex
  path.forEach((e) => (s.roads[e] = 0));
  assert.strictEqual(IB.roadLength(s, 0), 5);
  s.houses[h.v[2]] = { p: 1, castle: false }; // the corner between side 1 and side 2
  assert.strictEqual(IB.roadLength(s, 0), 3);
  s.roads[h.e[5]] = 0; delete s.houses[h.v[2]];
  assert.strictEqual(IB.roadLength(s, 0), 6);
}
// bank trade rate
{
  const s = IB.newGame({ seed: 3, players: [{ kind: 'human' }, { kind: 'bot' }] });
  s.phase = 'main'; s.players[0].hand.wood = 4;
  assert(IB.apply(s, { type: 'bank', give: 'wood', get: 'stone' }).ok);
  assert.strictEqual(s.players[0].hand.wood, 0); assert.strictEqual(s.players[0].hand.stone, 1);
}
console.log('All Island Builders tests passed.');
