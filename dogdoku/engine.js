// Dogdoku puzzle engine: makes and solves the puzzles. No DOM, so `node dogdoku/test/engine.test.js` can test it.
//
// The puzzle: an n×n yard split into n colored pens. Hide n dogs so that every row, every column and
// every pen has exactly one dog, and no two dogs touch (not even at the corners).
//
// Levels are made from a seed, so Level 37 is the same puzzle on every device. Changing the generator
// below changes every level's puzzle (saved progress is only a level number, so that is safe, but a
// level someone is halfway through would come back different).
(function (root) {
  'use strict';

  // ── seeded random numbers (mulberry32)
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(a, R) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const range = (n) => Array.from({ length: n }, (_, i) => i);

  // One column per row, no two in the same column, and rows next to each other at least 2 columns apart.
  function randomSolution(n, R) {
    const cols = [], used = new Array(n).fill(false);
    (function bt(r) {
      if (r === n) return true;
      for (const c of shuffle(range(n), R)) {
        if (used[c] || (r > 0 && Math.abs(cols[r - 1] - c) < 2)) continue;
        used[c] = true; cols[r] = c;
        if (bt(r + 1)) return true;
        used[c] = false;
      }
      return false;
    })(0);
    return cols;
  }

  // Grow the n pens outward from the n dogs, at random speeds, so pens come in different sizes.
  function growRegions(n, sol, R) {
    const reg = new Array(n * n).fill(-1);
    const label = shuffle(range(n), R); // so pen colors don't follow the rows
    for (let r = 0; r < n; r++) reg[r * n + sol[r]] = label[r];
    const w = range(n).map(() => 0.15 + R() * R() * 4);
    let left = n * n - n;
    while (left > 0) {
      const opts = []; let tot = 0;
      for (let i = 0; i < n * n; i++) {
        if (reg[i] !== -1) continue;
        const r = (i / n) | 0, c = i % n;
        const seen = new Set();
        if (r > 0 && reg[i - n] >= 0) seen.add(reg[i - n]);
        if (r < n - 1 && reg[i + n] >= 0) seen.add(reg[i + n]);
        if (c > 0 && reg[i - 1] >= 0) seen.add(reg[i - 1]);
        if (c < n - 1 && reg[i + 1] >= 0) seen.add(reg[i + 1]);
        for (const g of seen) { opts.push([i, g]); tot += w[g]; }
      }
      let x = R() * tot, pick = opts[opts.length - 1];
      for (const o of opts) { x -= w[o[1]]; if (x <= 0) { pick = o; break; } }
      reg[pick[0]] = pick[1]; left--;
    }
    return reg;
  }

  // How many ways to hide the dogs (stops counting at `limit`).
  function countSolutions(n, reg, limit = 2) {
    let count = 0;
    const colUsed = new Array(n).fill(false), regUsed = new Array(n).fill(false);
    (function bt(r, prev) {
      if (count >= limit) return;
      if (r === n) { count++; return; }
      for (let c = 0; c < n; c++) {
        const g = reg[r * n + c];
        if (colUsed[c] || regUsed[g] || (r > 0 && Math.abs(prev - c) < 2)) continue;
        colUsed[c] = regUsed[g] = true;
        bt(r + 1, c);
        colUsed[c] = regUsed[g] = false;
      }
    })(0, -9);
    return count;
  }

  // ── a solver that only uses steps a person could spot (no guessing)
  // tier 0 (easy): a row, column or pen with one spot left; a pen that sits in one row/column (or a row in one pen).
  // tier 1 (medium): also two pens in two rows (and so on), and "a dog here would block a whole pen".
  // tier 2 (hard): also three pens in three rows.
  const TIERS = [{ k: 1, block: false }, { k: 2, block: true }, { k: 3, block: true }];

  function makeState(n, reg) {
    const units = { row: range(n).map(() => []), col: range(n).map(() => []), reg: range(n).map(() => []) };
    for (let i = 0; i < n * n; i++) {
      units.row[(i / n) | 0].push(i); units.col[i % n].push(i); units.reg[reg[i]].push(i);
    }
    return { n, reg, units, cand: new Array(n * n).fill(true), dog: new Array(n * n).fill(false), done: { row: new Array(n).fill(false), col: new Array(n).fill(false), reg: new Array(n).fill(false) } };
  }
  const unitOf = (S, type, i) => (type === 'row' ? (i / S.n) | 0 : type === 'col' ? i % S.n : S.reg[i]);

  // Every cell a dog at i rules out: its row, column, pen and the 8 cells around it.
  function blocked(S, i) {
    const n = S.n, r = (i / n) | 0, c = i % n, out = new Set();
    for (const j of S.units.row[r]) out.add(j);
    for (const j of S.units.col[c]) out.add(j);
    for (const j of S.units.reg[S.reg[i]]) out.add(j);
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < n && cc >= 0 && cc < n) out.add(rr * n + cc);
    }
    out.delete(i);
    return out;
  }
  function place(S, i) {
    S.dog[i] = true; S.cand[i] = false;
    for (const j of blocked(S, i)) S.cand[j] = false;
    for (const t of ['row', 'col', 'reg']) S.done[t][unitOf(S, t, i)] = true;
  }
  const candsOf = (S, type, u) => S.units[type][u].filter((i) => S.cand[i]);

  function* combos(arr, k, start = 0, pre = []) {
    if (pre.length === k) { yield pre; return; }
    for (let i = start; i < arr.length; i++) yield* combos(arr, k, i + 1, [...pre, arr[i]]);
  }

  // The next step, or null if stuck. { place: cell } or { elim: [cells] }.
  function nextStep(S, tier) {
    const T = TIERS[tier], n = S.n;
    // 1. a row, column or pen with only one spot left
    for (const type of ['reg', 'row', 'col']) {
      for (let u = 0; u < n; u++) {
        if (S.done[type][u]) continue;
        const c = candsOf(S, type, u);
        if (c.length === 1) return { place: c[0], why: type };
      }
    }
    // 2. k pens squeezed into k rows (or k rows into k pens…): the rest of those rows can't have a dog
    for (let k = 1; k <= T.k; k++) {
      for (const [A, B] of [['reg', 'row'], ['reg', 'col'], ['row', 'reg'], ['col', 'reg'], ['row', 'col'], ['col', 'row']]) {
        const open = range(n).filter((u) => !S.done[A][u]);
        if (open.length <= k) continue;
        for (const set of combos(open, k)) {
          const inSet = new Set(set), bs = new Set();
          for (const u of set) for (const i of candsOf(S, A, u)) bs.add(unitOf(S, B, i));
          if (bs.size !== k) continue;
          const elim = [];
          for (const b of bs) for (const i of candsOf(S, B, b)) if (!inSet.has(unitOf(S, A, i))) elim.push(i);
          if (elim.length) return { elim, why: `${A}-${B}-${k}` };
        }
      }
    }
    // 3. a dog here would leave some row, column or pen with nowhere to go
    if (T.block) {
      for (let i = 0; i < n * n; i++) {
        if (!S.cand[i]) continue;
        const b = blocked(S, i);
        for (const type of ['reg', 'row', 'col']) {
          let hit = false;
          for (let u = 0; u < n && !hit; u++) {
            if (S.done[type][u] || u === unitOf(S, type, i)) continue;
            const c = candsOf(S, type, u);
            if (c.length && c.every((j) => b.has(j))) hit = true;
          }
          if (hit) return { elim: [i], why: 'block' };
        }
      }
    }
    return null;
  }

  // Solve as far as the tier allows. Returns { solved, steps, hardest } (hardest: the hardest kind of step needed).
  function solveLogic(n, reg, tier, dogs = []) {
    const S = makeState(n, reg);
    for (const i of dogs) place(S, i);
    let steps = 0, hardest = 0;
    for (;;) {
      if (S.done.row.every(Boolean)) return { solved: true, steps, hardest, S };
      const st = nextStep(S, tier);
      if (!st) return { solved: false, steps, hardest, S };
      steps++;
      if (st.place != null) place(S, st.place);
      else {
        for (const i of st.elim) S.cand[i] = false;
        const lv = st.why === 'block' ? 1 : +st.why.split('-')[2] - 1;
        hardest = Math.max(hardest, lv);
      }
    }
  }

  // The most obvious dog to find next, given the dogs already found (for the 💡 sniff hint).
  function hintCell(puz, foundCells) {
    const S = makeState(puz.n, puz.reg);
    for (const i of foundCells) place(S, i);
    for (let guard = 0; guard < 500; guard++) {
      const st = nextStep(S, 2);
      if (!st) break;
      if (st.place != null) return st.place;
      for (const i of st.elim) S.cand[i] = false;
    }
    const got = new Set(foundCells);
    return puz.dogs.find((i) => !got.has(i));
  }

  // ── making a puzzle
  // tier: the hardest steps allowed. With `stretch`, it tries for a puzzle that really needs that tier.
  function generate(n, tier, seed, stretch = false) {
    const R = rng(seed);
    let fallback = null;
    for (let attempt = 0; attempt < 4000; attempt++) {
      const sol = randomSolution(n, R);
      const reg = growRegions(n, sol, R);
      if (countSolutions(n, reg) !== 1) continue;
      const res = solveLogic(n, reg, tier);
      if (!res.solved) continue;
      const puz = { n, reg, sol, dogs: sol.map((c, r) => r * n + c), tier, seed };
      if (!stretch || tier === 0 || res.hardest >= tier || attempt > 300) return puz;
      fallback = fallback || puz;
    }
    return fallback;
  }

  // ── the Dog Path: what each level is
  // Kept on the easy side: small yards first, and only the gentler kinds of thinking for a long time.
  function levelSpec(L) {
    if (L <= 5) return { n: 5, tier: 0 };
    if (L <= 15) return { n: 6, tier: 0 };
    if (L <= 30) return { n: 7, tier: 0 };
    if (L <= 60) return { n: 7, tier: L % 3 === 0 ? 1 : 0 };
    if (L <= 100) return { n: 8, tier: L % 2 === 0 ? 1 : 0 };
    // past 100 the yard keeps growing (smaller squares): 9×9, then 10×10 from 151 on
    return { n: L <= 150 ? 9 : 10, tier: L % 5 === 0 ? 2 : 1 };
  }
  const levelSeed = (L) => (Math.imul(L, 2654435761) ^ 0x5eed0d06) >>> 0;
  function levelPuzzle(L) {
    const sp = levelSpec(L);
    const p = generate(sp.n, sp.tier, levelSeed(L), L > 30);
    p.level = L;
    return p;
  }

  // Practice puzzles for anyone (signed in or not).
  const PRACTICE = {
    easy: { n: 5, tier: 0, label: 'Easy' },
    medium: { n: 7, tier: 1, label: 'Medium' },
    hard: { n: 8, tier: 2, label: 'Hard' },
  };
  function practicePuzzle(diff, seed) {
    const sp = PRACTICE[diff] || PRACTICE.easy;
    const p = generate(sp.n, sp.tier, seed >>> 0, true);
    p.diff = diff;
    return p;
  }

  // ── which dog breeds live in a level
  // Breeds are numbered in the order they are met (see dogs.js). The first STARTER are there from the start;
  // after that a new breed joins every UNLOCK_EVERY levels, and shows up in the level where it joins.
  const STARTER = 9, UNLOCK_EVERY = 6;
  const unlockedAt = (L, total) => Math.min(total, STARTER + Math.floor((L - 1) / UNLOCK_EVERY));
  const debutLevel = (b) => (b < STARTER ? 1 : 1 + (b - STARTER + 1) * UNLOCK_EVERY);
  function levelBreeds(seed, n, unlocked, debut = -1) {
    const R = rng((seed ^ 0xd06d06) >>> 0);
    const pool = shuffle(range(unlocked).filter((b) => b !== debut), R);
    const out = pool.slice(0, debut >= 0 ? n - 1 : n);
    if (debut >= 0) out.splice(Math.floor(R() * n), 0, debut);
    return out;
  }
  function breedsForLevel(L, total) {
    const u = unlockedAt(L, total), prev = unlockedAt(L - 1, total);
    return levelBreeds(levelSeed(L), levelSpec(L).n, u, L > 1 && u > prev ? u - 1 : -1);
  }

  // ── Dog Path progress (the server's dogdoku_report() in supabase/dogdoku.sql does the same sums)
  function newProgress() {
    return { level: 1, plays: 0, wins: 0, losses: 0, perfects: 0, streak: 0, bestStreak: 0, perfectStreak: 0, bestPerfect: 0, stars: '', dogs: {} };
  }
  // r = { level, won, livesLost, dogs: [breed ids found] }. Only the level you are on counts.
  function applyResult(p0, r) {
    const p = { ...newProgress(), ...p0, dogs: { ...(p0 && p0.dogs) } };
    if (r.level !== p.level) return p;
    const lost = Math.max(0, Math.min(3, r.livesLost | 0));
    const won = !!r.won && lost < 3;
    p.plays++;
    if (won) {
      p.level++; p.wins++; p.streak++; p.bestStreak = Math.max(p.bestStreak, p.streak);
      p.stars += String(3 - lost);
      if (lost === 0) { p.perfects++; p.perfectStreak++; p.bestPerfect = Math.max(p.bestPerfect, p.perfectStreak); } else p.perfectStreak = 0;
    } else { p.losses++; p.streak = 0; p.perfectStreak = 0; }
    for (const b of (r.dogs || []).slice(0, 12)) if (/^[a-z]{2,16}$/.test(b)) p.dogs[b] = (p.dogs[b] || 0) + 1;
    return p;
  }

  // ── badges, worked out from the progress numbers (so they never need saving)
  const BADGES = [
    ...[[3, 'Good Pup'], [5, 'Fetch Fan'], [10, 'Top Dog'], [15, 'Pack Leader'], [20, 'Super Sniffer'], [30, 'Best in Show'], [40, 'Hot Dog'], [50, 'Dog Star'], [75, 'Howling Hero'], [100, 'Legend of the Leash']]
      .map(([v, name]) => ({ id: 'streak' + v, kind: 'streak', v, name, ico: '🔥', need: `Win ${v} levels in a row without running out of ❤️`, has: (p) => p.bestStreak >= v })),
    ...[[1, 'Clean Paws'], [3, 'Tidy Tails'], [5, 'Pawfect'], [10, 'Golden Bone'], [15, 'Shiny Coat'], [20, 'Crystal Collar'], [30, 'Royal Kennel'], [50, 'Diamond Dog']]
      .map(([v, name]) => ({ id: 'perfect' + v, kind: 'perfect', v, name, ico: '⭐', need: v === 1 ? 'Win a level without losing a ❤️' : `Win ${v} levels in a row without losing a ❤️`, has: (p) => p.bestPerfect >= v })),
    ...[[1, 'First Fetch'], [10, 'Puppy School'], [25, 'Sit! Stay!'], [50, 'Good Dog Graduate'], [100, 'Century Sniffer'], [150, 'Dog Park Mayor'], [200, 'Top of the Tail'], [300, 'Dogdoku Master']]
      .map(([v, name]) => ({ id: 'levels' + v, kind: 'levels', v, name, ico: '🏅', need: `Beat ${v} level${v > 1 ? 's' : ''}`, has: (p) => p.wins >= v })),
    ...[[12, 'Dog Friend'], [24, 'Dog Whisperer']]
      .map(([v, name]) => ({ id: 'breeds' + v, kind: 'breeds', v, name, ico: '🐕', need: `Meet ${v} different breeds`, has: (p) => Object.keys(p.dogs || {}).length >= v })),
  ];
  const earnedBadges = (p) => BADGES.filter((b) => b.has(p || newProgress()));

  const api = {
    rng, generate, countSolutions, solveLogic, hintCell, levelSpec, levelPuzzle, levelSeed, practicePuzzle, PRACTICE,
    STARTER, UNLOCK_EVERY, unlockedAt, debutLevel, levelBreeds, breedsForLevel, newProgress, applyResult, BADGES, earnedBadges,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Dogdoku = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
