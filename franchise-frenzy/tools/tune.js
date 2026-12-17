// Plays every level with a simple "kid" bot on a daily check-in schedule and writes levels.js,
// so each level's tasks match how far a player gets in the target time.
//   node franchise-frenzy/tools/tune.js        (writes franchise-frenzy/levels.js and prints a table)
const fs = require('fs'), path = require('path');
const FF = require('../engine.js');
const H = 3600;

// Target time (hours of real time) to beat each level. First few in one sitting, then longer.
const TARGET = [0.05, 0.1, 0.17, 0.3, 0.45,  2, 4, 6, 9, 12,  16, 18, 20, 22, 24,  28, 30, 32, 34, 36,
  40, 42, 44, 46, 48,  52, 54, 56, 58, 60,  64, 66, 68, 70, 72,  76, 80, 84, 88, 96];

// Check-ins: day 0 starts 16:00 with a 75-min play; then every day 7:30 (5m), 15:30 (15m), 18:00 (10m), 20:00 (5m).
const DAILY = [[7.5, 5], [15.5, 15], [18, 10], [20, 5]];
function sessions() {
  const out = [[16 * H, 16 * H + 75 * 60]];
  for (let d = 1; d < 400; d++) for (const [h, m] of DAILY) out.push([d * 24 * H + h * H, d * 24 * H + h * H + m * 60]);
  return out;
}
const SESS = sessions();

let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const NICE = [5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 175, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000];
const niceDown = (n) => { let r = 0; for (const x of NICE) if (x <= n) r = x; return r; };
const sig2 = (n) => { const e = Math.floor(Math.log10(n)) - 1; return Number(Math.floor(n / Math.pow(10, e)) + 'e' + e); };

const P = { cards: {}, gems: 10, boxes: { locker: 1, big: 0 }, nextFree: FF.FREE_BOX_EVERY / 1000 };
function openAll(t) {
  if (t >= P.nextFree) { P.boxes.locker++; P.nextFree = t + FF.FREE_BOX_EVERY / 1000; }
  while (P.gems >= FF.BOXES.locker.price) { P.gems -= FF.BOXES.locker.price; P.boxes.locker++; }
  for (const k of ['locker', 'big']) while (P.boxes[k] > 0) { P.boxes[k]--; for (const id of FF.rollCards(k, rnd)) P.cards[id] = (P.cards[id] || 0) + 1; }
}

function playLevel(L, t0, target) {
  const n = FF.stationCount(L), st = Array.from({ length: n }, (_, k) => ({ lv: k === 0 ? 1 : 0, coach: false }));
  let coins = 0, earned = 0, t = t0, hypeUntil = -1, hypeReady = -1;
  const events = [], snaps = [], end = t0 + target * H, fr = [0.15, 0.3, 0.45, 0.6, 0.75, 0.9];
  let mults = FF.cardMults(P.cards);
  const rateOf = (k, active) => (st[k].lv > 0 && (active || st[k].coach)) ? FF.profitAt(L, k, st[k].lv, mults) / FF.STATIONS[k].time : 0;
  const rate = (active) => st.reduce((s, _, k) => s + rateOf(k, active), 0);
  function shop(time) {
    for (let guard = 0; guard < 5000; guard++) {
      // Coaches first (cheapest first), they keep money coming while away.
      let did = false;
      for (let k = 0; k < n; k++) if (st[k].lv > 0 && !st[k].coach && coins >= FF.coachCost(L, k)) { coins -= FF.coachCost(L, k); st[k].coach = true; events.push({ time, task: { t: 'coach', s: k } }); did = true; }
      if (did) continue;
      // Otherwise the best value buy: one level, or up to the next ⭐ milestone.
      let best = null;
      for (let k = 0; k < n; k++) {
        const lv = st[k].lv, before = lv > 0 ? FF.profitAt(L, k, lv, mults) : 0;
        for (const m of lv === 0 ? [1] : [1, (FF.nextMilestone(lv) || lv + 1) - lv]) {
          const c = FF.costOf(L, k, lv, m), gain = (FF.profitAt(L, k, lv + m, mults) - before) / FF.STATIONS[k].time;
          const score = c / gain;
          if (!best || score < best.score) best = { k, m, c, score };
        }
      }
      if (!best || coins < best.c) return;
      coins -= best.c; if (st[best.k].lv === 0) events.push({ time, task: { t: 'open', s: best.k } });
      st[best.k].lv += best.m;
    }
  }
  const snapAt = (time) => { while (snaps.length < fr.length && time >= t0 + fr[snaps.length] * target * H) snaps.push({ time, lv: st.map((s) => s.lv), earned }); };
  let si = SESS.findIndex(([a, b]) => b > t);
  while (t < end) {
    const [a, b] = SESS[si];
    if (t < a) { // away: coaches earn, up to the cap
      const stop = Math.min(a, end), away = Math.min(stop - t, FF.AWAY_CAP / 1000);
      const hy = Math.max(0, Math.min(away, hypeUntil - t)), r = rate(false);
      coins += r * (away + hy); earned += r * (away + hy); t = stop; snapAt(t); continue;
    }
    // playing: tap everything, shop every 2 s, use Hype and boxes when ready
    if (t >= hypeReady) { hypeUntil = t + FF.HYPE_LENGTH / 1000; hypeReady = t + FF.HYPE_EVERY / 1000; }
    openAll(t); mults = FF.cardMults(P.cards);
    const stop = Math.min(b, end);
    while (t < stop) {
      shop(t);
      const dt = Math.min(5, stop - t), r = rate(true) * (t < hypeUntil ? 2 : 1);
      coins += r * dt; earned += r * dt; t += dt; snapAt(t);
    }
    if (t >= b) si++;
  }
  return { st, earned, events, snaps, end: t };
}

const levels = [], rows = [];
let t = 16 * H;
for (let L = 0; L < FF.LEVEL_COUNT; L++) {
  const target = TARGET[L] || TARGET[TARGET.length - 1];
  const r = playLevel(L, t, target);
  const tasks = [];
  if (L === 0) tasks.push({ t: 'earn', n: 10 });
  const ev = [...r.events];
  // Upgrade goals from where the bot was at each snapshot, rotating through the money makers.
  r.snaps.forEach((s, i) => {
    const owned = s.lv.map((lv, k) => [k, lv]).filter(([, lv]) => lv >= 5);
    if (!owned.length) return;
    const [k, lv] = owned[(i * 3 + L) % owned.length];
    const n = niceDown(lv);
    if (n >= 5 && !ev.some((e) => e.task.t === 'level' && e.task.s === k && e.task.n >= n)) ev.push({ time: s.time, task: { t: 'level', s: k, n } });
  });
  const mid = r.snaps[2], goal = sig2(r.earned);
  if (mid && mid.earned > 0 && sig2(mid.earned) < goal / 3) ev.push({ time: mid.time, task: { t: 'earn', n: sig2(mid.earned) } });
  ev.sort((a, b) => a.time - b.time);
  // Opening a money maker is its own task only in the first two levels; after that, hiring its coach covers it.
  for (const e of ev) if (e.task.t !== 'open' || L < 2) if (!(e.task.t === 'coach' && e.task.s === 0 && L > 2)) tasks.push(e.task);
  tasks.push({ t: 'earn', n: goal });
  levels.push({ tasks });
  // rewards: tasks + level box go into the bot's collection for later levels
  tasks.forEach((_, i) => { const w = FF.taskReward(L, i); P.gems += w.gems; if (w.box) P.boxes[w.box]++; });
  const lr = FF.levelReward(L); P.gems += lr.gems; P.boxes.big++;
  const day = Math.floor(r.end / 24 / H);
  rows.push(`L${String(L + 1).padStart(2)} ${String(target).padStart(5)}h  day ${String(day).padStart(3)}  tasks ${String(tasks.length).padStart(2)}  stations ${r.st.map((s) => s.lv + (s.coach ? 'c' : '')).join(',')}  goal ${FF.fmt(sig2(r.earned))}  cardsTotal ${Object.values(P.cards).reduce((a, b) => a + b, 0)}`);
  // next level starts at the next check-in if this one ended while away
  t = r.end; const s = SESS.find(([a, b]) => b > t); if (t < s[0]) t = s[0];
}
console.log(rows.join('\n'));
const out = `// Made by tools/tune.js (don't edit by hand): the tasks for each level.\n(function (r) { const D = ${JSON.stringify(levels)};\n if (typeof module === 'object' && module.exports) module.exports = D; else r.FF_LEVELS = D; })(typeof window !== 'undefined' ? window : globalThis);\n`;
fs.writeFileSync(path.join(__dirname, '..', 'levels.js'), out);
