// node franchise-frenzy/test/engine.test.js
const assert = require('assert');
const FF = require('../engine.js');

// Costs and buying
let S = FF.newGame(0);
assert.equal(S.stations.length, 3);
assert.equal(S.stations[0].lv, 1);
assert(FF.tap(S, 0)); assert(!FF.tap(S, 0), 'already running');
FF.advance(S, 1000, 1000);
assert.equal(S.coins, 1); assert.equal(S.stations[0].run, false);
S.coins = 1000;
assert(FF.buy(S, 0, 9)); assert.equal(S.stations[0].lv, 10);
assert.equal(FF.milestonesHit(10), 1);
assert.equal(FF.profitAt(0, 0, 10, null), 20, 'level 10 doubles');
assert(Math.abs(FF.costOf(0, 0, 0, 3) - (4 + 4 * 1.07 + 4 * 1.07 ** 2)) < 1e-9);
const n = FF.maxAffordable(0, 0, 10, 500); assert(FF.costOf(0, 0, 10, n) <= 500 && FF.costOf(0, 0, 10, n + 1) > 500);

// Coaches run by themselves, and Hype stops on time
S = FF.newGame(0); S.coins = 100; assert(FF.hire(S, 0));
FF.advance(S, 5000, 5000); assert.equal(S.earned, 5);
S.hypeUntil = 7000; FF.advance(S, 4000, 9000); assert.equal(S.earned, 5 + 2 * 2 + 2);

// Tasks: claim in the order shown, then win the season
S = FF.newGame(0);
const tasks = FF.levelInfo(0).tasks; assert(tasks.length >= 5);
assert.deepEqual(FF.visibleTasks(S), [0, 1, 2]);
assert.equal(FF.claimTask(S, 0), null, 'not done yet');
S.earned = 1e12; S.stations.forEach((st) => { st.lv = 1000; st.coach = true; });
for (let i = 0; i < tasks.length; i++) assert(FF.claimTask(S, i), 'task ' + i);
assert(FF.levelComplete(S));
const g = S.gems; const r = FF.nextLevel(S);
assert.equal(S.level, 1); assert.equal(S.gems, g + r.gems); assert.equal(S.trophies, 1); assert.equal(S.boxes.big, 1); assert.equal(S.coins, 0);

// Every level has tasks that make sense
for (let L = 0; L < FF.LEVEL_COUNT; L++) {
  const li = FF.levelInfo(L); assert(li.tasks.length >= 5, 'level ' + L);
  for (const t of li.tasks) { if (t.s != null) assert(t.s < li.n, `level ${L} task station`); if (t.n != null) assert(t.n > 0 && isFinite(t.n)); }
  assert.equal(li.tasks[li.tasks.length - 1].t, 'earn');
}

// Boxes and cards
S = FF.newGame(0); let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const got = FF.openBox(S, 'locker', rnd); assert.equal(got.length, 3); assert.equal(S.boxes.locker, 0);
assert.equal(FF.openBox(S, 'locker', rnd), null);
assert.equal(FF.cardLevel(1), 1); assert.equal(FF.cardLevel(3), 2); assert.equal(FF.cardLevel(5), 2);
S.cards = { hank: 3 }; assert.equal(FF.cardMults(S.cards).snacks, 1.5);
S.cards = { moose: 1 }; assert.equal(FF.cardMults(S.cards).tickets, 1.25);
assert(!FF.claimFreeBox(S, 0)); assert(FF.claimFreeBox(S, FF.FREE_BOX_EVERY)); assert.equal(S.boxes.locker, 1);

// Last level: champion
S = FF.newGame(0); Object.assign(S, FF.newLevelState(FF.LEVEL_COUNT - 1));
S.earned = 1e40; S.stations.forEach((st) => { st.lv = 2000; st.coach = true; });
FF.levelInfo(S.level).tasks.forEach((_, i) => FF.claimTask(S, i));
FF.nextLevel(S); assert(FF.finishedAll(S)); assert.equal(S.level, FF.LEVEL_COUNT - 1); assert.deepEqual(FF.visibleTasks(S), []);

assert.equal(FF.fmt(1234), '1.23K'); assert.equal(FF.fmt(5), '5'); assert.equal(FF.fmt(2.5e9), '2.5B');
console.log('franchise-frenzy engine: all tests passed');
