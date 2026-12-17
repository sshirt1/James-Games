// Franchise Frenzy: the game rules, with no screen code, so they can be tested and tuned in Node.
// The browser loads this as a plain script (window.FF); Node can require() it.
(function (root) {
  'use strict';

  // ── Sports and leagues. Level i is league floor(i/5), sport i%5. ──
  const SPORTS = [
    { id: 'baseball',   emoji: '⚾', name: 'Baseball',   snack: ['🌭', 'Hot Dog Cart'],  field: ['#2f8f46', '#c9965b'] },
    { id: 'soccer',     emoji: '⚽', name: 'Soccer',     snack: ['🥨', 'Pretzel Stand'], field: ['#2b9348', '#55a630'] },
    { id: 'basketball', emoji: '🏀', name: 'Basketball', snack: ['🍿', 'Popcorn Stand'], field: ['#c77d3a', '#e9a55a'] },
    { id: 'football',   emoji: '🏈', name: 'Football',   snack: ['🍕', 'Pizza Stand'],   field: ['#237a3b', '#3a9d4f'] },
    { id: 'hockey',     emoji: '🏒', name: 'Hockey',     snack: ['☕', 'Cocoa Hut'],     field: ['#8ecae6', '#cfe8f5'] },
  ];
  const LEAGUES = [
    { name: 'Backyard League', emoji: '🏡' }, { name: 'Little League', emoji: '🧢' },
    { name: 'High School League', emoji: '🏫' }, { name: 'College League', emoji: '🎓' },
    { name: 'Minor League', emoji: '🚌' }, { name: 'Pro League', emoji: '🏟️' },
    { name: 'All-Star League', emoji: '⭐' }, { name: 'World League', emoji: '🌍' },
  ];
  const TEAMS = [
    'Backyard Bulldogs', 'Puddle Pups', 'Sandbox Sharks', 'Treehouse Tigers', 'Snowfort Seals',
    'Lakeside Lions', 'Maple Moose', 'Riverside Rockets', 'Hilltop Hawks', 'Pinecone Penguins',
    'Central Comets', 'Westfield Wolves', 'Northside Ninjas', 'Eastview Eagles', 'Southpoint Storm',
    'State Stingrays', 'Valley Vipers', 'Canyon Cougars', 'Prairie Panthers', 'Glacier Grizzlies',
    'Bay City Bears', 'Desert Dragons', 'Harbor Hurricanes', 'Thunder Turtles', 'Iron Ice Owls',
    'Metro Mammoths', 'Capital Crushers', 'Skyline Sabers', 'Liberty Lightning', 'Frost Falcons',
    'Galaxy Gorillas', 'Super Stars', 'Mighty Mustangs', 'Golden Giants', 'Polar Pythons',
    'World Wonders', 'Planet Panthers', 'Cosmic Crocs', 'Legend Lynx', 'Ultimate Unicorns',
  ];

  // ── The 8 money makers. Every level uses the first n of them (more in later levels). ──
  // cost: first buy · grow: price grows this much each level · time: seconds per run · profit: per run at level 1 · coach: hire price
  const STATIONS = [
    { id: 'tickets',  emoji: '🎟️', name: 'Ticket Booth', cost: 4,      grow: 1.07, time: 1,   profit: 1,       coach: 25 },
    { id: 'snacks',   emoji: '🌭', name: 'Snack Stand',  cost: 60,     grow: 1.15, time: 3,   profit: 60,      coach: 1500 },
    { id: 'shop',     emoji: '👕', name: 'Team Shop',    cost: 720,    grow: 1.14, time: 6,   profit: 540,     coach: 2e4 },
    { id: 'camp',     emoji: '🏕️', name: 'Sports Camp',  cost: 8640,   grow: 1.13, time: 12,  profit: 4320,    coach: 2e5 },
    { id: 'sponsors', emoji: '🤝', name: 'Sponsors',     cost: 103680, grow: 1.12, time: 24,  profit: 51840,   coach: 1.2e6 },
    { id: 'suites',   emoji: '🛋️', name: 'VIP Suites',   cost: 1.24e6, grow: 1.11, time: 48,  profit: 622080,  coach: 1e7 },
    { id: 'tv',       emoji: '📺', name: 'TV Deal',      cost: 1.49e7, grow: 1.10, time: 96,  profit: 7.46e6,  coach: 1.1e8 },
    { id: 'world',    emoji: '🛰️', name: 'World TV',     cost: 1.79e8, grow: 1.09, time: 192, profit: 8.96e7,  coach: 5.5e8 },
  ];
  // Reaching one of these levels doubles a money maker's profit.
  const MILESTONES = [10, 25, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000];
  const milestonesHit = (lv) => { let n = 0; for (const m of MILESTONES) if (lv >= m) n++; else break; return n; };
  const nextMilestone = (lv) => MILESTONES.find((m) => m > lv) || null;

  // ── Star cards (from 🎁 boxes). They stay forever and boost that money maker in every level. ──
  const RARITY = {
    common:    { name: 'Common',    color: '#74c0fc', boost: 0.25 },
    rare:      { name: 'Rare',      color: '#b197fc', boost: 0.5 },
    epic:      { name: 'Epic',      color: '#ff922b', boost: 1 },
    legendary: { name: 'Legendary', color: '#ffd43b', boost: 0.25 }, // boosts everything
  };
  const CARDS = [
    ['tina', '🙋‍♀️', 'Ticket Tina', 'tickets', 'common'], ['ted', '🧍‍♂️', 'Turnstile Ted', 'tickets', 'rare'], ['sally', '🤩', 'Sold-Out Sally', 'tickets', 'epic'],
    ['hank', '👨‍🍳', 'Hot Dog Hank', 'snacks', 'common'], ['nora', '👩‍🍳', 'Nacho Nora', 'snacks', 'rare'], ['champ', '🧑‍🍳', 'Chef Champ', 'snacks', 'epic'],
    ['jay', '🧑‍🎨', 'Jersey Jay', 'shop', 'common'], ['cora', '👸', 'Cap Queen Cora', 'shop', 'rare'], ['dex', '🕶️', 'Designer Dex', 'shop', 'epic'],
    ['will', '🧑‍🏫', 'Whistle Will', 'camp', 'common'], ['kim', '🏃‍♀️', 'Coach Kim', 'camp', 'rare'], ['cam', '🦸', 'Captain Cam', 'camp', 'epic'],
    ['hal', '🧑‍💼', 'Handshake Hal', 'sponsors', 'common'], ['dee', '👩‍💼', 'Deal-Maker Dee', 'sponsors', 'rare'], ['max', '🤑', 'Mega-Brand Max', 'sponsors', 'epic'],
    ['bo', '🤵', 'Butler Bo', 'suites', 'common'], ['carla', '💁‍♀️', 'Comfy Carla', 'suites', 'rare'], ['rex', '🤴', 'Royal Rex', 'suites', 'epic'],
    ['cal', '🎥', 'Camera Cal', 'tv', 'common'], ['ann', '🎙️', 'Announcer Ann', 'tv', 'rare'], ['stella', '🌟', 'Superstar Stella', 'tv', 'epic'],
    ['sam', '📡', 'Satellite Sam', 'world', 'common'], ['gabi', '🌐', 'Globe-Trot Gabi', 'world', 'rare'], ['ruby', '🚀', 'Rocket Ruby', 'world', 'epic'],
    ['moose', '🫎', 'Mascot Moose', null, 'legendary'], ['goat', '🐐', 'Golden Goat', null, 'legendary'], ['lucy', '🍀', 'Lucky Lucy', null, 'legendary'],
  ].map(([id, emoji, name, station, rarity]) => ({ id, emoji, name, station, rarity }));
  const CARD = Object.fromEntries(CARDS.map((c) => [c.id, c]));
  // Copies needed in all to reach each card level (level 1 = 1 copy, level 2 = 3, level 3 = 6, ...).
  const CARD_LEVELS = [1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66, 78, 91, 105, 120];
  const cardLevel = (copies) => { let lv = 0; for (const need of CARD_LEVELS) if (copies >= need) lv++; else break; return lv; };
  const cardCopiesForNext = (copies) => CARD_LEVELS.find((n) => n > copies) || null;
  const cardBoost = (card, lv) => 1 + RARITY[card.rarity].boost * lv;

  // ── Boxes ──
  const BOXES = {
    locker: { name: 'Locker Box', emoji: '🎁', cards: 3, price: 30,  odds: { common: 70, rare: 25, epic: 5, legendary: 0 } },
    big:    { name: 'Trophy Box', emoji: '🏆', cards: 8, price: 100, odds: { common: 52, rare: 33, epic: 12, legendary: 3 } },
  };
  const FREE_BOX_EVERY = 4 * 3600e3;   // a free Locker Box every 4 hours
  const HYPE_LENGTH = 3600e3;          // 📣 Hype: double money for 1 hour…
  const HYPE_EVERY = 4 * 3600e3;       // …ready again 4 hours after you use it
  const AWAY_CAP = 12 * 3600e3;        // coaches keep earning up to 12 hours while you're away
  const WARP = { gems: 25, hours: 1 }; // ⏩ Time Warp: 1 hour of coach money now

  // ── Levels ──
  const LEVEL_DATA = (root.FF_LEVELS || (typeof require === 'function' ? require('./levels.js') : []));
  const LEVEL_COUNT = TEAMS.length;
  const stationCount = (L) => Math.min(8, 3 + Math.floor(L / 2));
  const levelScale = (L) => Math.pow(10, Math.floor(L / 5)); // bigger numbers in bigger leagues
  function levelInfo(L) {
    const sport = SPORTS[L % SPORTS.length], league = LEAGUES[Math.floor(L / 5)] || LEAGUES[LEAGUES.length - 1];
    return { L, sport, league, team: TEAMS[L] || 'Team ' + (L + 1), n: stationCount(L), scale: levelScale(L), tasks: (LEVEL_DATA[L] || {}).tasks || [] };
  }
  function stationInfo(L, k) {
    const s = STATIONS[k];
    if (s.id === 'snacks') { const sp = SPORTS[L % SPORTS.length]; return { ...s, emoji: sp.snack[0], name: sp.snack[1] }; }
    return s;
  }

  // ── Money maths ──
  function cardMults(cards) {
    const m = Object.fromEntries(STATIONS.map((s) => [s.id, 1])); let all = 1;
    for (const c of CARDS) {
      const lv = cardLevel(cards[c.id] || 0); if (!lv) continue;
      if (c.station) m[c.station] *= cardBoost(c, lv); else all *= cardBoost(c, lv);
    }
    for (const k in m) m[k] *= all;
    return m;
  }
  // Money for one run of station k at level lv (without Hype).
  function profitAt(L, k, lv, mults) {
    if (lv <= 0) return 0;
    return STATIONS[k].profit * levelScale(L) * lv * Math.pow(2, milestonesHit(lv)) * (mults ? mults[STATIONS[k].id] : 1);
  }
  // Price to buy n more levels from level lv.
  function costOf(L, k, lv, n) {
    const s = STATIONS[k], g = s.grow, first = s.cost * levelScale(L) * Math.pow(g, lv);
    return first * (Math.pow(g, n) - 1) / (g - 1);
  }
  function maxAffordable(L, k, lv, coins) {
    const s = STATIONS[k], g = s.grow, first = s.cost * levelScale(L) * Math.pow(g, lv);
    if (coins < first) return 0;
    let n = Math.floor(Math.log(coins * (g - 1) / first + 1) / Math.log(g));
    while (n > 0 && costOf(L, k, lv, n) > coins * (1 + 1e-9)) n--;
    return n;
  }
  const coachCost = (L, k) => STATIONS[k].coach * levelScale(L);

  // ── Save state ──
  function newLevelState(L) {
    const n = stationCount(L);
    return { level: L, coins: 0, earned: 0, claimed: [], started: Date.now(),
      stations: Array.from({ length: n }, (_, k) => ({ lv: k === 0 ? 1 : 0, prog: 0, run: false, coach: false })) };
  }
  function newGame(now = Date.now()) {
    return { v: 1, ...newLevelState(0), gems: 10, trophies: 0, cards: {}, boxes: { locker: 1, big: 0 },
      freeBoxAt: now + FREE_BOX_EVERY, hypeUntil: 0, hypeReadyAt: 0, last: now, lifetime: 0, opened: 0, buy: 1, created: now };
  }

  // Run the clock forward dt ms. Coached stations loop; a tapped station finishes its one run.
  // Returns coins earned and which stations finished a run (for the little "+🪙" pops).
  function advance(S, dt, now = Date.now()) {
    if (dt <= 0) return { coins: 0, done: [] };
    const mults = cardMults(S.cards);
    let earned = 0; const done = [];
    // Split at the moment Hype runs out so the double money stops on time.
    const hypeLeft = Math.max(0, Math.min(dt, S.hypeUntil - (now - dt)));
    const parts = hypeLeft > 0 && hypeLeft < dt ? [[hypeLeft, 2], [dt - hypeLeft, 1]] : [[dt, hypeLeft > 0 ? 2 : 1]];
    for (const [ms, hype] of parts) {
      S.stations.forEach((st, k) => {
        if (st.lv <= 0 || (!st.coach && !st.run)) return;
        const t = STATIONS[k].time * 1000, p = profitAt(S.level, k, st.lv, mults) * hype;
        st.prog += ms / t;
        if (st.coach) {
          const runs = Math.floor(st.prog); st.prog -= runs; st.run = true;
          if (runs > 0) { earned += runs * p; done.push(k); }
        } else if (st.prog >= 1) { earned += p; st.prog = 0; st.run = false; done.push(k); }
      });
    }
    S.coins += earned; S.earned += earned; S.lifetime += earned;
    return { coins: earned, done };
  }
  // Coins per second from coached stations (what you earn while away).
  function awayRate(S) {
    const mults = cardMults(S.cards);
    return S.stations.reduce((sum, st, k) => sum + (st.coach && st.lv > 0 ? profitAt(S.level, k, st.lv, mults) / STATIONS[k].time : 0), 0);
  }

  function tap(S, k) { const st = S.stations[k]; if (st.lv > 0 && !st.coach && !st.run) { st.run = true; st.prog = 0; return true; } return false; }
  function buyCount(S, k) {
    const st = S.stations[k], mode = S.buy;
    if (st.lv === 0) return 1;
    if (mode === 'max') return Math.max(1, maxAffordable(S.level, k, st.lv, S.coins));
    if (mode === 'next') return (nextMilestone(st.lv) || st.lv + 1) - st.lv;
    return mode;
  }
  function buy(S, k, n = buyCount(S, k)) {
    const st = S.stations[k], c = costOf(S.level, k, st.lv, n);
    if (S.coins < c * (1 - 1e-9)) return false;
    S.coins = Math.max(0, S.coins - c); st.lv += n; return true;
  }
  function hire(S, k) {
    const st = S.stations[k], c = coachCost(S.level, k);
    if (st.lv <= 0 || st.coach || S.coins < c) return false;
    S.coins -= c; st.coach = true; st.run = true; return true;
  }

  // ── Tasks ──
  // { t:'earn', n } · { t:'open', s } · { t:'coach', s } · { t:'level', s, n }
  function taskProgress(S, task) {
    const st = S.stations[task.s];
    switch (task.t) {
      case 'earn': return Math.min(1, S.earned / task.n);
      case 'open': return st && st.lv > 0 ? 1 : 0;
      case 'coach': return st && st.coach ? 1 : 0;
      case 'level': return st ? Math.min(1, st.lv / task.n) : 0;
    }
    return 0;
  }
  const taskDone = (S, task) => taskProgress(S, task) >= 1;
  // The tasks on screen: the first 3 not yet claimed.
  function visibleTasks(S) {
    if (S.champion) return [];
    const tasks = levelInfo(S.level).tasks, out = [];
    for (let i = 0; i < tasks.length && out.length < 3; i++) if (!S.claimed[i]) out.push(i);
    return out;
  }
  const taskReward = (L, i) => ({ gems: 3 + Math.floor(L / 2), box: i % 3 === 2 ? 'locker' : null });
  const levelReward = (L) => ({ gems: 15 + 3 * L, box: 'big', trophies: 1 });
  function claimTask(S, i) {
    const task = levelInfo(S.level).tasks[i];
    if (!task || S.claimed[i] || !taskDone(S, task) || !visibleTasks(S).includes(i)) return null;
    S.claimed[i] = true;
    const r = taskReward(S.level, i);
    S.gems += r.gems; if (r.box) S.boxes[r.box] = (S.boxes[r.box] || 0) + 1;
    return r;
  }
  const levelComplete = (S) => { if (S.champion) return false; const t = levelInfo(S.level).tasks; return t.length > 0 && t.every((_, i) => S.claimed[i]); };
  function nextLevel(S) {
    if (!levelComplete(S)) return null;
    const r = levelReward(S.level);
    S.gems += r.gems; S.boxes[r.box] = (S.boxes[r.box] || 0) + 1; S.trophies += r.trophies;
    if (S.level + 1 >= LEVEL_COUNT) { S.champion = true; S.claimed = []; S.earned = 0; return r; } // keep playing the last team for fun
    Object.assign(S, newLevelState(S.level + 1));
    return r;
  }
  const finishedAll = (S) => !!S.champion;

  // ── Boxes, Hype, Time Warp ──
  function rollCards(kind, rnd = Math.random) {
    const box = BOXES[kind], out = [];
    for (let i = 0; i < box.cards; i++) {
      let r = rnd() * 100, rarity = 'common';
      for (const [name, w] of Object.entries(box.odds)) { if (r < w) { rarity = name; break; } r -= w; }
      const pool = CARDS.filter((c) => c.rarity === rarity);
      out.push(pool[Math.floor(rnd() * pool.length)].id);
    }
    return out;
  }
  function openBox(S, kind, rnd) {
    if (!(S.boxes[kind] > 0)) return null;
    S.boxes[kind]--; S.opened++;
    const ids = rollCards(kind, rnd);
    return ids.map((id) => {
      const before = cardLevel(S.cards[id] || 0);
      S.cards[id] = (S.cards[id] || 0) + 1;
      const after = cardLevel(S.cards[id]);
      return { id, isNew: before === 0, levelUp: after > before && before > 0, level: after };
    });
  }
  function buyBox(S, kind) { const p = BOXES[kind].price; if (S.gems < p) return false; S.gems -= p; S.boxes[kind] = (S.boxes[kind] || 0) + 1; return true; }
  function claimFreeBox(S, now = Date.now()) { if (now < S.freeBoxAt) return false; S.boxes.locker = (S.boxes.locker || 0) + 1; S.freeBoxAt = now + FREE_BOX_EVERY; return true; }
  function startHype(S, now = Date.now()) { if (now < S.hypeReadyAt) return false; S.hypeUntil = now + HYPE_LENGTH; S.hypeReadyAt = now + HYPE_EVERY; return true; }
  function timeWarp(S, now = Date.now()) {
    if (S.gems < WARP.gems) return null;
    const rate = awayRate(S); if (rate <= 0) return null;
    S.gems -= WARP.gems; const c = rate * WARP.hours * 3600 * (now < S.hypeUntil ? 2 : 1);
    S.coins += c; S.earned += c; S.lifetime += c; return c;
  }

  // ── Numbers for kids: 1.2K, 3.4M, 5.6B … ──
  const UNITS = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc', 'Ud', 'Dd', 'Td', 'Qad', 'Qid', 'Sxd', 'Spd', 'Ocd', 'Nod', 'Vg'];
  function fmt(n) {
    if (!isFinite(n)) return '∞';
    if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1) : String(Math.floor(n));
    let u = Math.floor(Math.log10(n) / 3); if (u >= UNITS.length) return n.toExponential(2);
    const v = n / Math.pow(1000, u);
    return (v >= 100 ? Math.floor(v) : v >= 10 ? (Math.floor(v * 10) / 10) : (Math.floor(v * 100) / 100)) + UNITS[u];
  }
  function fmtTime(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    if (s < 60) return s + 's';
    const m = Math.floor(s / 60); if (m < 60) return m + 'm ' + String(s % 60).padStart(2, '0') + 's';
    const h = Math.floor(m / 60); return h + 'h ' + String(m % 60).padStart(2, '0') + 'm';
  }

  const FF = { SPORTS, LEAGUES, TEAMS, STATIONS, MILESTONES, RARITY, CARDS, CARD, CARD_LEVELS, BOXES,
    FREE_BOX_EVERY, HYPE_LENGTH, HYPE_EVERY, AWAY_CAP, WARP, LEVEL_COUNT,
    milestonesHit, nextMilestone, cardLevel, cardCopiesForNext, cardBoost, cardMults, stationCount, levelScale, levelInfo, stationInfo,
    profitAt, costOf, maxAffordable, coachCost, newGame, newLevelState, advance, awayRate, tap, buyCount, buy, hire,
    taskProgress, taskDone, visibleTasks, taskReward, levelReward, claimTask, levelComplete, nextLevel, finishedAll,
    rollCards, openBox, buyBox, claimFreeBox, startHype, timeWarp, fmt, fmtTime };
  if (typeof module === 'object' && module.exports) module.exports = FF; else root.FF = FF;
})(typeof window !== 'undefined' ? window : globalThis);
