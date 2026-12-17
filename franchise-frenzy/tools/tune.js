// Plays every level (and an event at every level) with a bot on a daily check-in schedule and writes
// levels.js, so each level's tasks and each event's prize goals match how far a player gets in the target time.
//   node franchise-frenzy/tools/tune.js        (writes franchise-frenzy/levels.js and prints a table)
const fs = require('fs'), path = require('path');
const FF = require('../engine.js');
const H = 3600;

// Target time (hours of real time) to beat each tuned level. First few in one sitting, then longer and longer.
// Levels past these copy the last 5 with bigger goals (see tasksFor() in engine.js), so the game never ends.
const TARGET = [0.05, 0.1, 0.17, 0.3, 0.45,  2, 4, 6, 9, 12,  16, 18, 20, 22, 24,  28, 30, 32, 34, 36,
  40, 42, 44, 46, 48,  52, 54, 56, 58, 60,  64, 66, 68, 70, 72,  76, 80, 84, 88, 96,
  100, 104, 108, 112, 116,  120, 124, 128, 132, 136,  140, 144, 148, 152, 156,  160, 164, 168, 172, 176];
const EVENT_HOURS = FF.EVENT_LENGTH / 1000 / H;
// When the bot reaches each prize tier, as a share of the event: the last ones take almost the whole 3½ days.
const TIER_AT = Array.from({ length: FF.EVENT_TIERS }, (_, i) => 0.95 * Math.pow((i + 1) / FF.EVENT_TIERS, 1.4));

// Check-ins: day 0 starts 16:00 with a 75-min play; then every day 7:30 (5m), 15:30 (15m), 18:00 (10m), 20:00 (5m).
const DAILY = [[7.5, 5], [15.5, 15], [18, 10], [20, 5]];
const SESS = [[16 * H, 16 * H + 75 * 60]];
for (let d = 1; d < 1000; d++) for (const [h, m] of DAILY) SESS.push([d * 24 * H + h * H, d * 24 * H + h * H + m * 60]);
const nextSessionStart = (t) => { const s = SESS.find(([a, b]) => b > t); return Math.max(t, s[0]); };

let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const NICE = [5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 125, 150, 175, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000];
const niceDown = (n) => { let r = 0; for (const x of NICE) if (x <= n) r = x; return r; };

const P = { cards: {}, gems: 10, boxes: { locker: 1, big: 0 }, nextFree: 16 * H + FF.FREE_BOX_EVERY / 1000 };
function openAll(t) {
  while (t >= P.nextFree) { P.boxes.locker++; P.nextFree += FF.FREE_BOX_EVERY / 1000; }
  while (P.gems >= FF.BOXES.locker.price) { P.gems -= FF.BOXES.locker.price; P.boxes.locker++; }
  for (const k of ['locker', 'big']) while (P.boxes[k] > 0) { P.boxes[k]--; for (const id of FF.rollCards(k, rnd)) P.cards[id] = (P.cards[id] || 0) + 1; }
}

// Play one board from t0 to t0 + hours. onTick(time, st, earned) is called as it goes.
function playBoard(L, event, t0, hours, onTick, onEvent) {
  const n = event ? Math.max(4, FF.stationCount(L)) : FF.stationCount(L), sport = event ? null : L % 5;
  const st = Array.from({ length: n }, (_, k) => ({ lv: k === 0 ? 1 : 0, coach: false }));
  let coins = 0, earned = 0, t = t0, hypeUntil = -1, hypeReady = -1;
  const end = t0 + hours * H;
  let mults = FF.cardMults(P.cards, sport);
  const rate = (active) => st.reduce((s, x, k) => s + ((x.lv > 0 && (active || x.coach)) ? FF.profitAt(L, k, x.lv, mults) / FF.STATIONS[k].time : 0), 0);
  function shop(time) {
    for (let guard = 0; guard < 5000; guard++) {
      let did = false;
      for (let k = 0; k < n; k++) if (st[k].lv > 0 && !st[k].coach && coins >= FF.coachCost(L, k, mults)) { coins -= FF.coachCost(L, k, mults); st[k].coach = true; onEvent && onEvent(time, { t: 'coach', s: k }); did = true; }
      if (did) continue;
      let best = null;
      for (let k = 0; k < n; k++) {
        const lv = st[k].lv, before = lv > 0 ? FF.profitAt(L, k, lv, mults) : 0;
        for (const m of lv === 0 ? [1] : [1, FF.nextMilestone(lv) - lv]) {
          const c = FF.costOf(L, k, lv, m), gain = (FF.profitAt(L, k, lv + m, mults) - before) / FF.STATIONS[k].time;
          const score = c / gain;
          if (!best || score < best.score) best = { k, m, c, score };
        }
      }
      if (!best || coins < best.c) return;
      coins -= best.c; if (st[best.k].lv === 0) onEvent && onEvent(time, { t: 'open', s: best.k });
      st[best.k].lv += best.m;
    }
  }
  let si = SESS.findIndex(([, b]) => b > t);
  while (t < end) {
    const [a, b] = SESS[si];
    if (t < a) { // away: coaches earn, up to the cap (in 10-minute steps, so goals can land mid-way)
      const stop = Math.min(a, end), capEnd = (si > 0 ? SESS[si - 1][1] : t) + FF.AWAY_CAP / 1000, r = rate(false);
      while (t < stop) {
        const dt = Math.min(600, stop - t), paid = Math.max(0, Math.min(t + dt, capEnd) - t);
        const hy = Math.max(0, Math.min(paid, hypeUntil - t));
        coins += r * (paid + hy); earned += r * (paid + hy); t += dt; onTick && onTick(t, st, earned);
      }
      continue;
    }
    if (t >= hypeReady) { hypeUntil = t + FF.HYPE_LENGTH / 1000; hypeReady = t + FF.HYPE_EVERY / 1000; }
    if (!event) { openAll(t); mults = FF.cardMults(P.cards, sport); }
    const stop = Math.min(b, end);
    while (t < stop) {
      shop(t);
      const dt = Math.min(5, stop - t), r = rate(true) * (t < hypeUntil ? 2 : 1);
      coins += r * dt; earned += r * dt; t += dt; onTick && onTick(t, st, earned);
    }
    if (t >= b) si++;
  }
  return { st, earned, end: t };
}

// Event prize goals for a player who is on level E+1, starting at time t.
const events = [];
function tuneEvent(E, t) {
  if (events[E]) return;
  const at = TIER_AT.map((f) => t + f * EVENT_HOURS * H), goals = [];
  playBoard(E, true, t, EVENT_HOURS, (time, st, earned) => { while (goals.length < at.length && time >= at[goals.length]) goals.push(FF.niceNum(earned)); });
  for (let i = 1; i < goals.length; i++) if (goals[i] <= goals[i - 1]) goals[i] = FF.niceNum(goals[i - 1] * 1.3);
  events[E] = goals;
}
// Event prizes the bot collects (it reaches 24 of 30 tiers): added when each event ends.
let nextEventEnd = 16 * H + EVENT_HOURS * H;
function eventPrizes(t, level) {
  while (t >= nextEventEnd) {
    const E = Math.max(0, level - 1);
    for (let i = 0; i < 24; i++) { const r = FF.eventReward(E, i); P.gems += r.gems; if (r.box) P.boxes[r.box]++; if (r.star) P.cards['ev-' + FF.EVENTS[0].id] = (P.cards['ev-' + FF.EVENTS[0].id] || 0) + r.star; }
    nextEventEnd += EVENT_HOURS * H;
  }
}

const levels = [], rows = [];
let t = 16 * H;
for (let L = 0; L < TARGET.length; L++) {
  tuneEvent(Math.max(0, L - 1), t);
  const target = TARGET[L], ev = [], snaps = [], fr = [0.15, 0.3, 0.45, 0.6, 0.75, 0.9];
  const r = playBoard(L, false, t, target, (time, st, earned) => {
    while (snaps.length < fr.length && time >= t + fr[snaps.length] * target * H) snaps.push({ time, lv: st.map((s) => s.lv), earned });
  }, (time, task) => ev.push({ time, task }));
  const tasks = [];
  if (L === 0) tasks.push({ t: 'earn', n: 10 });
  // Upgrade goals from where the bot was at each snapshot, rotating through the money makers.
  snaps.forEach((s, i) => {
    const owned = s.lv.map((lv, k) => [k, lv]).filter(([, lv]) => lv >= 5);
    if (!owned.length) return;
    const [k, lv] = owned[(i * 3 + L) % owned.length], n = niceDown(lv);
    if (n >= 5 && !ev.some((e) => e.task.t === 'level' && e.task.s === k && e.task.n >= n)) ev.push({ time: s.time, task: { t: 'level', s: k, n } });
  });
  const mid = snaps[2], goal = FF.niceNum(r.earned);
  if (mid && mid.earned > 0 && FF.niceNum(mid.earned) < goal / 3) ev.push({ time: mid.time, task: { t: 'earn', n: FF.niceNum(mid.earned) } });
  ev.sort((a, b) => a.time - b.time);
  // Opening a money maker is its own task only in the first two levels; after that, hiring its coach covers it.
  for (const e of ev) if ((e.task.t !== 'open' || L < 2) && !(e.task.t === 'coach' && e.task.s === 0 && L > 2)) tasks.push(e.task);
  tasks.push({ t: 'earn', n: goal });
  levels.push({ tasks });
  tasks.forEach((_, i) => { const w = FF.taskReward(L, i); P.gems += w.gems; if (w.box) P.boxes[w.box]++; });
  const lr = FF.levelReward(L); P.gems += lr.gems; P.boxes.big++;
  eventPrizes(r.end, L + 1);
  rows.push(`L${String(L + 1).padStart(2)} ${String(target).padStart(5)}h  day ${String(Math.floor(r.end / 24 / H)).padStart(3)}  tasks ${String(tasks.length).padStart(2)}  ${r.st.map((s) => s.lv).join(',')}  goal ${FF.fmt(goal)}  event top ${FF.fmt(events[Math.max(0, L - 1)].at(-1))}`);
  t = nextSessionStart(r.end);
}
for (let E = TARGET.length - 1; E < TARGET.length; E++) tuneEvent(E, t);
// How much goals grow every 5 levels past the tuned ones (beyond the bigger-league ×10).
const ratio = (arr, get) => { let s = 0; for (let i = 0; i < 5; i++) s += Math.log(get(arr[arr.length - 5 + i]) / get(arr[arr.length - 10 + i]) / 10); return Math.exp(s / 5); };
const grow = +ratio(levels, (l) => l.tasks.at(-1).n).toFixed(3), eventGrow = +ratio(events, (e) => e.at(-1)).toFixed(3);
console.log(rows.join('\n'));
console.log('grow per 5 levels after the tuned ones:', grow, ' events:', eventGrow, '  athletes copies:', Object.values(P.cards).reduce((a, b) => a + b, 0));
const out = `// Made by tools/tune.js (don't edit by hand): the tasks for each level and the prize goals for events.\n(function (r) { const D = ${JSON.stringify({ levels, events, grow, eventGrow })};\n if (typeof module === 'object' && module.exports) module.exports = D; else r.FF_LEVELS = D; })(typeof window !== 'undefined' ? window : globalThis);\n`;
fs.writeFileSync(path.join(__dirname, '..', 'levels.js'), out);
