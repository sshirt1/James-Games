// Island Builders rules engine: an island of hex tiles, roads, houses and castles.
// Pure functions on a plain JSON state, so the game can be saved, tested in Node,
// and played by computer players. Works as a browser script (window.IB) or a Node module.
(function (root) {
'use strict';

const RES = ['wood', 'brick', 'wheat', 'wool', 'stone'];
const RES_EMOJI = { wood: '🌲', brick: '🧱', wheat: '🌾', wool: '🐑', stone: '🪨' };
const RES_NAME = { wood: 'Wood', brick: 'Brick', wheat: 'Wheat', wool: 'Wool', stone: 'Stone' };
const LAND = { wood: 'Forest', brick: 'Clay hills', wheat: 'Farm', wool: 'Meadow', stone: 'Mountain', desert: 'Desert' };
const COST = {
  road: { wood: 1, brick: 1 },
  house: { wood: 1, brick: 1, wheat: 1, wool: 1 },
  castle: { wheat: 2, stone: 3 },
  card: { wheat: 1, wool: 1, stone: 1 },
};
// Surprise cards: rangers chase the raccoon, the rest are little bonuses.
const CARDS = {
  ranger: { emoji: '🛡️', name: 'Ranger', text: 'Move the raccoon and take a card from someone there.' },
  roads: { emoji: '🛤️', name: 'Road Crew', text: 'Build 2 roads for free.' },
  plenty: { emoji: '🎁', name: 'Gift Box', text: 'Take any 2 cards from the bank.' },
  grab: { emoji: '🧲', name: 'Magnet', text: 'Pick a card type. Everyone gives you all of theirs!' },
  star: { emoji: '⭐', name: 'Gold Star', text: 'Worth 1 point. Keep it secret!' },
};
const CARD_COUNTS = { ranger: 14, roads: 2, plenty: 2, grab: 2, star: 5 };
const PIECES = { road: 15, house: 5, castle: 4 };
const COLORS = ['#e03131', '#1c7ed6', '#f08c00', '#9c36b5'];

// ── random numbers kept in the state, so saved games carry on the same way ──
function rand(s) {
  let t = (s.rng = (s.rng + 0x6D2B79F5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle(s, a) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand(s) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ── board shape: 19 hexes (pointy-top, radius 2). Same every game; only tiles move. ──
let GEO = null;
function geo() {
  if (GEO) return GEO;
  const hexes = [], verts = [], edges = [], vkey = new Map(), ekey = new Map();
  const S3 = Math.sqrt(3);
  for (let q = -2; q <= 2; q++) {
    for (let r = Math.max(-2, -q - 2); r <= Math.min(2, -q + 2); r++) {
      const x = S3 * (q + r / 2), y = 1.5 * r;
      const h = { q, r, x, y, v: [], e: [], nb: [] };
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 180) * (60 * i - 90);
        const vx = x + Math.cos(a), vy = y + Math.sin(a);
        const k = Math.round(vx * 100) + ',' + Math.round(vy * 100);
        let id = vkey.get(k);
        if (id == null) { id = verts.length; vkey.set(k, id); verts.push({ x: vx, y: vy, hexes: [], adj: [], edges: [] }); }
        h.v.push(id); verts[id].hexes.push(hexes.length);
      }
      for (let i = 0; i < 6; i++) {
        const a = h.v[i], b = h.v[(i + 1) % 6], k = Math.min(a, b) + '-' + Math.max(a, b);
        let id = ekey.get(k);
        if (id == null) {
          id = edges.length; ekey.set(k, id); edges.push({ a, b, hexes: [] });
          verts[a].adj.push(b); verts[b].adj.push(a); verts[a].edges.push(id); verts[b].edges.push(id);
        }
        h.e.push(id); edges[id].hexes.push(hexes.length);
      }
      hexes.push(h);
    }
  }
  for (const e of edges) if (e.hexes.length === 2) { hexes[e.hexes[0]].nb.push(e.hexes[1]); hexes[e.hexes[1]].nb.push(e.hexes[0]); }
  // coast edges in order around the island, for placing harbors
  const coast = edges.map((e, i) => i).filter((i) => edges[i].hexes.length === 1);
  const ang = (i) => { const e = edges[i]; return Math.atan2((verts[e.a].y + verts[e.b].y) / 2, (verts[e.a].x + verts[e.b].x) / 2); };
  coast.sort((a, b) => ang(a) - ang(b));
  GEO = { hexes, verts, edges, coast };
  return GEO;
}
const pips = (n) => (n ? 6 - Math.abs(7 - n) : 0);

// ── a new game ──
// opts: { players: [{ name, kind: 'human'|'bot', level: 'easy'|'smart', color? }], target, friendly, seed }
function newGame(opts) {
  const G = geo();
  const s = {
    v: 1, rng: (opts.seed >>> 0) || ((Math.random() * 2 ** 32) >>> 0),
    target: opts.target || 10, friendly: opts.friendly !== false,
    players: opts.players.map((p, i) => ({
      ...p, // extra fields from the screen (account id, online seat info) ride along
      name: p.name || 'Player ' + (i + 1), kind: p.kind || 'human', level: p.level || 'smart', color: p.color || COLORS[i],
      hand: zero(), cards: [], rangers: 0, left: { ...PIECES }, st: { bought: 0, trades: 0 },
    })),
    tiles: [], harbors: [], robber: 0, houses: {}, roads: {},
    bank: { wood: 19, brick: 19, wheat: 19, wool: 19, stone: 19 },
    deck: [], phase: 'setupHouse', setup: { order: [], i: 0, last: null },
    turn: 0, round: 0, dice: null, rolled: false, playedCard: false, freeRoads: 0,
    discard: {}, after: null, longest: null, army: null, winner: null, log: [], gains: null,
  };
  // tiles and numbers; 6s and 8s never touch
  const kinds = shuffle(s, [...rep('wood', 4), ...rep('brick', 3), ...rep('wheat', 4), ...rep('wool', 4), ...rep('stone', 3), 'desert']);
  const nums0 = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];
  for (let tries = 0; tries < 500; tries++) {
    const nums = shuffle(s, nums0.slice());
    let k = 0;
    s.tiles = kinds.map((res) => ({ res, num: res === 'desert' ? 0 : nums[k++] }));
    const hot = (i) => s.tiles[i].num === 6 || s.tiles[i].num === 8;
    if (!G.hexes.some((h, i) => hot(i) && h.nb.some(hot))) break;
  }
  s.robber = s.tiles.findIndex((t) => t.res === 'desert');
  // 9 harbors spread around the coast
  const types = shuffle(s, ['any', 'any', 'any', 'any', ...RES]);
  const off = Math.floor(rand(s) * 3);
  for (let i = 0; i < 9; i++) s.harbors.push({ edge: G.coast[(off + Math.floor((i * G.coast.length) / 9)) % G.coast.length], type: types[i] });
  for (const [c, n] of Object.entries(CARD_COUNTS)) for (let i = 0; i < n; i++) s.deck.push(c);
  shuffle(s, s.deck);
  const n = s.players.length;
  for (let i = 0; i < n; i++) s.setup.order.push(i);
  for (let i = n - 1; i >= 0; i--) s.setup.order.push(i);
  s.turn = 0;
  log(s, `🏝️ A new island! First to ${s.target} ⭐ wins.`);
  return s;
}
function rep(x, n) { return Array(n).fill(x); }
function zero() { return { wood: 0, brick: 0, wheat: 0, wool: 0, stone: 0 }; }
function count(h) { return RES.reduce((t, r) => t + (h[r] || 0), 0); }
function has(h, cost) { return RES.every((r) => (h[r] || 0) >= (cost[r] || 0)); }
function pay(s, p, cost) { for (const r of RES) { const c = cost[r] || 0; s.players[p].hand[r] -= c; s.bank[r] += c; } }
function log(s, msg) { s.log.push(msg); if (s.log.length > 80) s.log.shift(); }
const nm = (s, p) => s.players[p].name;
const fmt = (h) => RES.filter((r) => h[r]).map((r) => RES_EMOJI[r].repeat(Math.min(h[r], 6)) + (h[r] > 6 ? '×' + h[r] : '')).join(' ');

// ── points ──
function points(s, p, hidden) {
  let v = 0;
  for (const b of Object.values(s.houses)) if (b.p === p) v += b.castle ? 2 : 1;
  if (s.longest === p) v += 2;
  if (s.army === p) v += 2;
  if (hidden !== false) v += s.players[p].cards.filter((c) => c.t === 'star').length;
  return v;
}
// what everyone can see (Gold Stars stay secret until the end)
const shownPoints = (s, p) => points(s, p, false);

// ── where things can go ──
function vertexFree(s, v) {
  const G = geo();
  return !s.houses[v] && G.verts[v].adj.every((a) => !s.houses[a]);
}
function touchesMyRoad(s, p, v) { return geo().verts[v].edges.some((e) => s.roads[e] === p); }
function canHouseAt(s, p, v) {
  if (!vertexFree(s, v)) return false;
  if (s.phase === 'setupHouse') return true;
  return touchesMyRoad(s, p, v);
}
function canRoadAt(s, p, e) {
  const G = geo();
  if (s.roads[e] != null) return false;
  const ed = G.edges[e];
  if (s.phase === 'setupRoad') return ed.a === s.setup.last || ed.b === s.setup.last;
  for (const v of [ed.a, ed.b]) {
    const b = s.houses[v];
    if (b && b.p === p) return true;
    if (b && b.p !== p) continue; // someone else's house blocks the way through
    if (G.verts[v].edges.some((x) => x !== e && s.roads[x] === p)) return true;
  }
  return false;
}
function houseSpots(s, p) { return geo().verts.map((_, i) => i).filter((v) => canHouseAt(s, p, v)); }
function roadSpots(s, p) { return geo().edges.map((_, i) => i).filter((e) => canRoadAt(s, p, e)); }
function castleSpots(s, p) { return Object.keys(s.houses).map(Number).filter((v) => s.houses[v].p === p && !s.houses[v].castle); }
function rate(s, p, r) {
  const G = geo();
  let best = 4;
  for (const h of s.harbors) {
    const e = G.edges[h.edge], mine = [e.a, e.b].some((v) => s.houses[v] && s.houses[v].p === p);
    if (!mine) continue;
    if (h.type === r) best = Math.min(best, 2);
    else if (h.type === 'any') best = Math.min(best, 3);
  }
  return best;
}
// hexes the raccoon may go to
function robberSpots(s) {
  const all = s.tiles.map((_, i) => i).filter((i) => i !== s.robber);
  if (!s.friendly) return all;
  const ok = all.filter((i) => !geo().hexes[i].v.some((v) => s.houses[v] && s.houses[v].p !== s.turn && shownPoints(s, s.houses[v].p) <= 2));
  return ok.length ? ok : all;
}
function victims(s, hex) {
  const out = [];
  for (const v of geo().hexes[hex].v) {
    const b = s.houses[v];
    if (b && b.p !== s.turn && !out.includes(b.p) && count(s.players[b.p].hand) > 0) {
      if (s.friendly && shownPoints(s, b.p) <= 2) continue;
      out.push(b.p);
    }
  }
  return out;
}

// ── longest road ──
function roadLength(s, p) {
  const G = geo();
  let best = 0;
  const used = new Set();
  const blocked = (v) => s.houses[v] && s.houses[v].p !== p;
  function dfs(v, len) {
    if (len > best) best = len;
    if (len > 0 && blocked(v)) return;
    for (const e of G.verts[v].edges) {
      if (s.roads[e] !== p || used.has(e)) continue;
      used.add(e);
      const ed = G.edges[e];
      dfs(ed.a === v ? ed.b : ed.a, len + 1);
      used.delete(e);
    }
  }
  const starts = new Set();
  for (const [e, o] of Object.entries(s.roads)) if (o === p) { starts.add(G.edges[e].a); starts.add(G.edges[e].b); }
  for (const v of starts) dfs(v, 0);
  return best;
}
function updateLongest(s) {
  const L = s.players.map((_, p) => roadLength(s, p));
  const h = s.longest, top = Math.max(...L);
  if (h != null && L[h] >= 5 && L[h] >= top) return;
  const who = L.map((l, p) => (l === top ? p : -1)).filter((p) => p >= 0);
  const next = top >= 5 && who.length === 1 ? who[0] : (h != null && L[h] >= 5 && L[h] === top ? h : null);
  if (next !== h) {
    s.longest = next;
    if (next != null) log(s, `🛤️ ${nm(s, next)} has the Longest Road (${top})! +2 ⭐`);
    else if (h != null) log(s, `🛤️ Nobody has the Longest Road now.`);
  }
}
function updateArmy(s, p) {
  const r = s.players[p].rangers;
  if (r >= 3 && s.army !== p && (s.army == null || r > s.players[s.army].rangers)) {
    s.army = p; log(s, `🛡️ ${nm(s, p)} has the Biggest Ranger Team! +2 ⭐`);
  }
}
function checkWin(s) {
  if (s.phase === 'over') return true;
  const p = s.turn;
  if (points(s, p) >= s.target) {
    s.winner = p; s.phase = 'over';
    log(s, `🏆 ${nm(s, p)} wins with ${points(s, p)} ⭐!`);
    return true;
  }
  return false;
}

// ── rolling ──
function produce(s, n) {
  const G = geo(), want = s.players.map(() => zero());
  s.tiles.forEach((t, i) => {
    if (t.num !== n || i === s.robber) return;
    for (const v of G.hexes[i].v) { const b = s.houses[v]; if (b) want[b.p][t.res] += b.castle ? 2 : 1; }
  });
  const gains = s.players.map(() => zero());
  for (const r of RES) {
    const total = want.reduce((t, w) => t + w[r], 0), takers = want.filter((w) => w[r]).length;
    if (!total) continue;
    if (total > s.bank[r] && takers > 1) { log(s, `🏦 The bank is out of ${RES_EMOJI[r]}, so nobody gets any.`); continue; }
    want.forEach((w, p) => { const g = Math.min(w[r], s.bank[r]); if (g) { gains[p][r] += g; s.players[p].hand[r] += g; s.bank[r] -= g; } });
  }
  return gains;
}
function startRobber(s, after) {
  s.after = after;
  s.phase = 'robber';
}
function afterSeven(s) {
  s.discard = {};
  s.players.forEach((pl, p) => { const n = count(pl.hand); if (n > 7) s.discard[p] = Math.floor(n / 2); });
  if (Object.keys(s.discard).length) s.phase = 'discard';
  else startRobber(s, 'main');
}

// ── the one entry point: apply(s, action) → { ok, err } ──
// Actions: setupHouse {v}, setupRoad {e}, roll {dice?}, discard {p, cards}, robber {hex}, steal {target},
// road {e}, house {v}, castle {v}, buyCard, play {card, res?, res2?}, bank {give, get},
// trade {to, give, get}, skipRoads, end
function apply(s, a) {
  const p = s.turn, pl = s.players[p], G = geo();
  const err = (m) => ({ ok: false, err: m });
  s.gains = null;
  switch (a.type) {
    case 'setupHouse': {
      if (s.phase !== 'setupHouse') return err('not now');
      if (!canHouseAt(s, p, a.v)) return err('Too close to another house.');
      s.houses[a.v] = { p, castle: false }; pl.left.house--;
      s.setup.last = a.v; s.phase = 'setupRoad';
      log(s, `🏠 ${pl.name} built a house.`);
      if (s.setup.i >= s.players.length) { // second house: collect its tiles
        const g = zero();
        for (const h of G.verts[a.v].hexes) { const t = s.tiles[h]; if (t.res !== 'desert' && s.bank[t.res] > 0) { g[t.res]++; pl.hand[t.res]++; s.bank[t.res]--; } }
        s.gains = s.players.map((_, i) => (i === p ? g : zero()));
        if (count(g)) log(s, `${pl.name} got ${fmt(g)}`);
      }
      return { ok: true };
    }
    case 'setupRoad': {
      if (s.phase !== 'setupRoad') return err('not now');
      if (!canRoadAt(s, p, a.e)) return err('The road must touch your new house.');
      s.roads[a.e] = p; pl.left.road--;
      s.setup.i++;
      if (s.setup.i >= s.setup.order.length) { s.turn = s.setup.order[0]; s.phase = 'roll'; s.round = 1; log(s, `🎲 Let's go! ${nm(s, s.turn)} rolls first.`); }
      else { s.turn = s.setup.order[s.setup.i]; s.phase = 'setupHouse'; }
      return { ok: true };
    }
    case 'roll': {
      if (s.phase !== 'roll') return err('not now');
      const d = a.dice || [1 + Math.floor(rand(s) * 6), 1 + Math.floor(rand(s) * 6)];
      s.dice = d; s.rolled = true;
      const n = d[0] + d[1];
      log(s, `🎲 ${pl.name} rolled ${n}.`);
      if (n === 7) { log(s, '🦝 A 7! The raccoon wakes up.'); afterSeven(s); return { ok: true }; }
      const g = produce(s, n);
      s.gains = g;
      g.forEach((h, i) => { if (count(h)) log(s, `${nm(s, i)} got ${fmt(h)}`); });
      s.phase = 'main';
      return { ok: true };
    }
    case 'discard': {
      if (s.phase !== 'discard') return err('not now');
      const need = s.discard[a.p];
      if (!need) return err('You don’t need to give any back.');
      const c = a.cards, h = s.players[a.p].hand;
      if (count(c) !== need || !has(h, c)) return err(`Pick ${need} cards.`);
      for (const r of RES) { h[r] -= c[r] || 0; s.bank[r] += c[r] || 0; }
      delete s.discard[a.p];
      log(s, `${nm(s, a.p)} gave back ${need} cards.`);
      if (!Object.keys(s.discard).length) startRobber(s, 'main');
      return { ok: true };
    }
    case 'robber': {
      if (s.phase !== 'robber') return err('not now');
      if (!robberSpots(s).includes(a.hex)) return err('The raccoon can’t go there.');
      s.robber = a.hex;
      log(s, `🦝 ${pl.name} moved the raccoon to a ${LAND[s.tiles[a.hex].res]}.`);
      const vs = victims(s, a.hex);
      if (vs.length > 1) { s.phase = 'steal'; return { ok: true }; }
      if (vs.length === 1) steal(s, vs[0]);
      s.phase = s.after; s.after = null;
      return { ok: true };
    }
    case 'steal': {
      if (s.phase !== 'steal') return err('not now');
      if (!victims(s, s.robber).includes(a.target)) return err('Pick someone next to the raccoon.');
      steal(s, a.target);
      s.phase = s.after; s.after = null;
      return { ok: true };
    }
    case 'road': {
      const free = s.phase === 'roads';
      if (s.phase !== 'main' && !free) return err('not now');
      if (pl.left.road <= 0) return err('No roads left.');
      if (!free && !has(pl.hand, COST.road)) return err('You need 🌲 🧱 for a road.');
      if (!canRoadAt(s, p, a.e)) return err('Roads must join your roads or houses.');
      if (!free) pay(s, p, COST.road);
      s.roads[a.e] = p; pl.left.road--;
      log(s, `🛤️ ${pl.name} built a road${free ? ' (free)' : ''}.`);
      if (free && (--s.freeRoads <= 0 || pl.left.road <= 0 || !roadSpots(s, p).length)) { s.freeRoads = 0; s.phase = 'main'; }
      updateLongest(s); checkWin(s);
      return { ok: true };
    }
    case 'skipRoads': {
      if (s.phase !== 'roads') return err('not now');
      s.freeRoads = 0; s.phase = 'main'; return { ok: true };
    }
    case 'house': {
      if (s.phase !== 'main') return err('not now');
      if (pl.left.house <= 0) return err('No houses left. Turn one into a castle!');
      if (!has(pl.hand, COST.house)) return err('You need 🌲 🧱 🌾 🐑 for a house.');
      if (!canHouseAt(s, p, a.v)) return err('Houses go on your road, not next to another house.');
      pay(s, p, COST.house);
      s.houses[a.v] = { p, castle: false }; pl.left.house--;
      log(s, `🏠 ${pl.name} built a house.`);
      updateLongest(s); checkWin(s);
      return { ok: true };
    }
    case 'castle': {
      if (s.phase !== 'main') return err('not now');
      if (pl.left.castle <= 0) return err('No castles left.');
      if (!has(pl.hand, COST.castle)) return err('You need 🌾🌾 🪨🪨🪨 for a castle.');
      const b = s.houses[a.v];
      if (!b || b.p !== p || b.castle) return err('Tap one of your houses.');
      pay(s, p, COST.castle);
      b.castle = true; pl.left.castle--; pl.left.house++;
      log(s, `🏰 ${pl.name} built a castle!`);
      checkWin(s);
      return { ok: true };
    }
    case 'buyCard': {
      if (s.phase !== 'main') return err('not now');
      if (!s.deck.length) return err('No surprise cards left.');
      if (!has(pl.hand, COST.card)) return err('You need 🌾 🐑 🪨 for a surprise card.');
      pay(s, p, COST.card);
      const t = s.deck.pop();
      pl.cards.push({ t, r: s.round });
      if (pl.st) pl.st.bought++;
      log(s, `🎁 ${pl.name} bought a surprise card.`);
      s.bought = t;
      checkWin(s);
      return { ok: true };
    }
    case 'play': {
      if (s.phase !== 'main' && s.phase !== 'roll') return err('not now');
      if (s.playedCard) return err('Only one surprise card each turn.');
      const i = pl.cards.findIndex((c) => c.t === a.card && c.r < s.round);
      if (a.card === 'star') return err('Gold Stars count by themselves.');
      if (i < 0) return err(pl.cards.some((c) => c.t === a.card) ? 'You can play it on your next turn.' : 'You don’t have that card.');
      if (s.phase === 'roll' && a.card !== 'ranger') return err('Roll first.');
      if (a.card === 'plenty' && !(RES.includes(a.res) && RES.includes(a.res2))) return err('Pick 2 cards.');
      if (a.card === 'grab' && !RES.includes(a.res)) return err('Pick a card type.');
      pl.cards.splice(i, 1); s.playedCard = true;
      const C = CARDS[a.card];
      log(s, `${C.emoji} ${pl.name} played ${C.name}!`);
      if (a.card === 'ranger') { pl.rangers++; updateArmy(s, p); if (!checkWin(s)) startRobber(s, s.phase); return { ok: true }; }
      if (a.card === 'roads') { s.freeRoads = Math.min(2, pl.left.road); if (s.freeRoads && roadSpots(s, p).length) s.phase = 'roads'; return { ok: true }; }
      if (a.card === 'plenty') {
        const g = zero();
        for (const r of [a.res, a.res2]) if (s.bank[r] > 0) { s.bank[r]--; pl.hand[r]++; g[r]++; }
        log(s, `${pl.name} got ${fmt(g)}`);
        return { ok: true };
      }
      if (a.card === 'grab') {
        let got = 0;
        s.players.forEach((o, j) => { if (j !== p) { got += o.hand[a.res]; o.hand[a.res] = 0; } });
        pl.hand[a.res] += got;
        log(s, `🧲 ${pl.name} pulled in ${got} ${RES_EMOJI[a.res]}!`);
        return { ok: true };
      }
      return err('?');
    }
    case 'bank': {
      if (s.phase !== 'main') return err('not now');
      const { give, get } = a, n = rate(s, p, give);
      if (!RES.includes(give) || !RES.includes(get) || give === get) return err('Pick two different cards.');
      if (pl.hand[give] < n) return err(`You need ${n} ${RES_EMOJI[give]}.`);
      if (s.bank[get] < 1) return err('The bank is out of that.');
      pl.hand[give] -= n; s.bank[give] += n; pl.hand[get]++; s.bank[get]--;
      log(s, `🏦 ${pl.name} traded ${n} ${RES_EMOJI[give]} for 1 ${RES_EMOJI[get]}.`);
      return { ok: true };
    }
    case 'trade': {
      if (s.phase !== 'main') return err('not now');
      const o = s.players[a.to];
      if (!o || a.to === p) return err('Pick someone to trade with.');
      if (!count(a.give) || !count(a.get)) return err('Pick cards on both sides.');
      if (!has(pl.hand, a.give)) return err('You don’t have those cards.');
      if (!has(o.hand, a.get)) return err(`${o.name} doesn’t have those cards.`);
      for (const r of RES) { const g = a.give[r] || 0, t = a.get[r] || 0; pl.hand[r] += t - g; o.hand[r] += g - t; }
      if (pl.st) pl.st.trades++;
      if (o.st) o.st.trades++;
      log(s, `🤝 ${pl.name} gave ${o.name} ${fmt(a.give)} for ${fmt(a.get)}.`);
      return { ok: true };
    }
    case 'end': {
      if (s.phase !== 'main') return err(s.phase === 'roll' ? 'Roll the dice first.' : 'not now');
      s.turn = (p + 1) % s.players.length;
      if (s.turn === 0) s.round++;
      s.phase = 'roll'; s.rolled = false; s.dice = null; s.playedCard = false; s.bought = null;
      // a Gold Star can win the game the moment your turn starts
      if (points(s, s.turn) >= s.target) checkWin(s);
      return { ok: true };
    }
  }
  return err('Unknown move');
}
function steal(s, v) {
  const h = s.players[v].hand, pool = [];
  for (const r of RES) for (let i = 0; i < h[r]; i++) pool.push(r);
  if (!pool.length) return;
  const r = pool[Math.floor(rand(s) * pool.length)];
  h[r]--; s.players[s.turn].hand[r]++;
  s.stolen = { from: v, to: s.turn, r };
  log(s, `🦝 ${nm(s, s.turn)} took a card from ${nm(s, v)}.`);
}

// what is the game waiting for, and from whom?
function waitingFor(s) {
  if (s.phase === 'over') return [];
  if (s.phase === 'discard') return Object.keys(s.discard).map(Number);
  return [s.turn];
}

// ════════════════════ computer players ════════════════════
function vertexScore(s, p, v, noise) {
  const G = geo();
  let sc = 0;
  const kinds = new Set();
  for (const h of G.verts[v].hexes) {
    const t = s.tiles[h];
    if (t.res === 'desert') continue;
    let w = pips(t.num);
    if (h === s.robber) w *= 0.5;
    // early on, brick and wood matter more; stone and wheat later
    if (t.res === 'stone' || t.res === 'wheat') w *= 1.05;
    sc += w; kinds.add(t.res);
  }
  sc += kinds.size * 1.2;
  // resources I don't have yet are worth more
  const mine = new Set();
  for (const [vv, b] of Object.entries(s.houses)) if (b.p === p) for (const h of G.verts[vv].hexes) mine.add(s.tiles[h].res);
  for (const k of kinds) if (!mine.has(k)) sc += 1.3;
  for (const h of s.harbors) {
    const e = G.edges[h.edge];
    if (e.a !== v && e.b !== v) continue;
    if (h.type === 'any') sc += 1.2;
    else {
      const prod = G.verts[v].hexes.reduce((t, x) => t + (s.tiles[x].res === h.type ? pips(s.tiles[x].num) : 0), 0)
        + [...Object.entries(s.houses)].filter(([, b]) => b.p === p).reduce((t, [vv]) => t + G.verts[vv].hexes.reduce((u, x) => u + (s.tiles[x].res === h.type ? pips(s.tiles[x].num) : 0), 0), 0);
      sc += prod >= 5 ? 2 : 0.4;
    }
  }
  if (noise) sc += rand(s) * noise;
  return sc;
}
const noiseOf = (s, p) => (s.players[p].level === 'easy' ? 7 : 0.3);

// nearest good spot I could reach with new roads, and the first road toward it
function roadPlan(s, p) {
  const G = geo();
  const net = new Set();
  for (const [e, o] of Object.entries(s.roads)) if (o === p) { net.add(G.edges[e].a); net.add(G.edges[e].b); }
  for (const [v, b] of Object.entries(s.houses)) if (b.p === p) net.add(Number(v));
  const dist = new Map(), first = new Map(), q = [];
  for (const v of net) {
    if (s.houses[v] && s.houses[v].p !== p) continue;
    dist.set(v, 0); q.push(v);
  }
  while (q.length) {
    const v = q.shift(), d = dist.get(v);
    if (d >= 3) continue;
    if (d > 0 && s.houses[v]) continue;
    for (const e of G.verts[v].edges) {
      if (s.roads[e] != null) continue;
      const ed = G.edges[e], w = ed.a === v ? ed.b : ed.a;
      if (dist.has(w)) continue;
      if (s.houses[w] && s.houses[w].p !== p) continue;
      dist.set(w, d + 1); first.set(w, d === 0 ? e : first.get(v)); q.push(w);
    }
  }
  let best = null;
  for (const [v, d] of dist) {
    if (d === 0 || !vertexFree(s, v)) continue;
    const sc = vertexScore(s, p, v, noiseOf(s, p)) - d * 2.2;
    if (!best || sc > best.sc) best = { v, d, sc, e: first.get(v) };
  }
  return best;
}
function bestRoadAny(s, p) {
  const spots = roadSpots(s, p);
  if (!spots.length) return null;
  const plan = roadPlan(s, p);
  if (plan && spots.includes(plan.e)) return plan.e;
  // otherwise, make the road longer
  let best = null, bl = -1;
  for (const e of spots) { s.roads[e] = p; const l = roadLength(s, p); delete s.roads[e]; if (l > bl) { bl = l; best = e; } }
  return best;
}
function need(hand, cost) { const n = zero(); for (const r of RES) n[r] = Math.max(0, (cost[r] || 0) - hand[r]); return n; }

// what this player is saving up for
function goal(s, p) {
  const pl = s.players[p];
  const spots = pl.left.house > 0 ? houseSpots(s, p) : [];
  const castles = pl.left.castle > 0 ? castleSpots(s, p) : [];
  const hand = pl.hand;
  const opts = [];
  if (spots.length) opts.push('house');
  if (castles.length) opts.push('castle');
  if (!spots.length && pl.left.road > 0 && pl.left.house > 0 && roadPlan(s, p)) opts.push('road');
  if (s.deck.length) opts.push('card');
  if (!opts.length) return null;
  // pick the one with the fewest missing cards, preferring bigger builds
  const pref = { castle: 0.6, house: 0.5, road: 0.3, card: -0.4 };
  let best = null;
  for (const o of opts) {
    const sc = -count(need(hand, COST[o])) + pref[o];
    if (!best || sc > best.sc) best = { o, sc };
  }
  return best.o;
}

// value of a card to a player right now (used for trades and discards)
function cardValue(s, p, r) {
  const g = goal(s, p), h = s.players[p].hand;
  let v = 1;
  if (g && need(h, COST[g])[r]) v += 3;
  if (h[r] === 0) v += 1;
  if (h[r] >= 4) v -= 1.5;
  return v;
}
function botDiscard(s, p) {
  const h = { ...s.players[p].hand }, out = zero();
  let n = s.discard[p];
  while (n-- > 0) {
    let best = null, bv = Infinity;
    for (const r of RES) if (h[r] > 0) { const v = cardValue(s, p, r) - h[r] * 0.6; if (v < bv) { bv = v; best = r; } }
    h[best]--; out[best]++;
  }
  return out;
}
function botRobber(s) {
  const p = s.turn, G = geo(), lead = s.players.map((_, i) => shownPoints(s, i));
  let best = null, bs = -Infinity;
  for (const i of robberSpots(s)) {
    let sc = 0;
    for (const v of G.hexes[i].v) {
      const b = s.houses[v];
      if (!b) continue;
      const w = pips(s.tiles[i].num) * (b.castle ? 2 : 1);
      if (b.p === p) sc -= w * 3;
      else sc += w * (1 + lead[b.p] / 4) + (count(s.players[b.p].hand) ? 1 : 0);
    }
    if (s.players[p].level === 'easy') sc = rand(s) * 5 + sc * 0.3;
    if (sc > bs) { bs = sc; best = i; }
  }
  return best;
}
function botSteal(s) {
  const vs = victims(s, s.robber);
  return vs.sort((a, b) => shownPoints(s, b) - shownPoints(s, a) || count(s.players[b].hand) - count(s.players[a].hand))[0];
}
// would this computer player say yes to a trade? give = what it gets, get = what it gives away
function botAccepts(s, bot, from, give, get) {
  if (!has(s.players[bot].hand, get)) return false;
  if (shownPoints(s, from) >= s.target - 2) return false; // no help for someone about to win
  let gain = 0, loss = 0;
  for (const r of RES) {
    for (let i = 0; i < (give[r] || 0); i++) gain += cardValue(s, bot, r);
    for (let i = 0; i < (get[r] || 0); i++) loss += cardValue(s, bot, r);
  }
  return gain > loss + (s.players[bot].level === 'easy' ? -0.5 : 0.4);
}

// the next move for the computer player whose turn it is
function botMove(s) {
  const p = s.turn, pl = s.players[p], smart = pl.level !== 'easy';
  const playable = (t) => !s.playedCard && pl.cards.some((c) => c.t === t && c.r < s.round);
  switch (s.phase) {
    case 'setupHouse': {
      let best = null, bs = -Infinity;
      for (const v of houseSpots(s, p)) { const sc = vertexScore(s, p, v, noiseOf(s, p)); if (sc > bs) { bs = sc; best = v; } }
      return { type: 'setupHouse', v: best };
    }
    case 'setupRoad': {
      const G = geo(), spots = roadSpots(s, p);
      let best = spots[0], bs = -Infinity;
      for (const e of spots) {
        const ed = G.edges[e], w = ed.a === s.setup.last ? ed.b : ed.a;
        let sc = 0;
        for (const x of G.verts[w].adj) if (x !== s.setup.last && vertexFree(s, x)) sc = Math.max(sc, vertexScore(s, p, x, noiseOf(s, p)));
        if (sc > bs) { bs = sc; best = e; }
      }
      return { type: 'setupRoad', e: best };
    }
    case 'roll': {
      if (playable('ranger')) {
        const onMe = geo().hexes[s.robber].v.some((v) => s.houses[v] && s.houses[v].p === p);
        if (onMe && s.tiles[s.robber].res !== 'desert') return { type: 'play', card: 'ranger' };
      }
      return { type: 'roll' };
    }
    case 'robber': return { type: 'robber', hex: botRobber(s) };
    case 'steal': return { type: 'steal', target: botSteal(s) };
    case 'roads': { const e = bestRoadAny(s, p); return e != null ? { type: 'road', e } : { type: 'skipRoads' }; }
    case 'main': {
      // surprise cards
      if (playable('ranger') && smart) {
        const onMe = geo().hexes[s.robber].v.some((v) => s.houses[v] && s.houses[v].p === p);
        const armyNext = pl.rangers + 1 >= 3 && s.army !== p && (s.army == null || pl.rangers + 1 > s.players[s.army].rangers);
        if (onMe || armyNext) return { type: 'play', card: 'ranger' };
      }
      if (playable('grab')) {
        let best = null, bn = 0;
        for (const r of RES) { const n = s.players.reduce((t, o, j) => t + (j === p ? 0 : o.hand[r]), 0); if (n > bn) { bn = n; best = r; } }
        if (bn >= 3) return { type: 'play', card: 'grab', res: best };
      }
      if (playable('plenty')) {
        const g = goal(s, p) || 'castle', n = need(pl.hand, COST[g]), pick = [];
        for (const r of RES) for (let i = 0; i < n[r]; i++) pick.push(r);
        while (pick.length < 2) pick.push(['stone', 'wheat'][pick.length]);
        if (count(n) <= 2 || !smart) return { type: 'play', card: 'plenty', res: pick[0], res2: pick[1] };
      }
      if (playable('roads') && pl.left.road >= 1 && roadSpots(s, p).length) return { type: 'play', card: 'roads' };
      if (playable('ranger') && !smart) return { type: 'play', card: 'ranger' };
      // building
      if (pl.left.castle > 0 && has(pl.hand, COST.castle)) {
        const cs = castleSpots(s, p);
        if (cs.length) {
          const G = geo();
          cs.sort((a, b) => G.verts[b].hexes.reduce((t, h) => t + pips(s.tiles[h].num), 0) - G.verts[a].hexes.reduce((t, h) => t + pips(s.tiles[h].num), 0));
          return { type: 'castle', v: cs[0] };
        }
      }
      if (pl.left.house > 0 && has(pl.hand, COST.house)) {
        const spots = houseSpots(s, p);
        if (spots.length) {
          let best = null, bs = -Infinity;
          for (const v of spots) { const sc = vertexScore(s, p, v, noiseOf(s, p)); if (sc > bs) { bs = sc; best = v; } }
          return { type: 'house', v: best };
        }
      }
      const g = goal(s, p);
      if (pl.left.road > 0 && has(pl.hand, COST.road) && (g === 'road' || (!houseSpots(s, p).length && pl.left.house > 0) || (smart && count(pl.hand) >= 7 && g !== 'castle'))) {
        const e = bestRoadAny(s, p);
        if (e != null) return { type: 'road', e };
      }
      if (s.deck.length && has(pl.hand, COST.card) && (g === 'card' || count(pl.hand) >= 8 || (g !== 'castle' && pl.hand.stone >= 2 && pl.hand.wheat >= 2))) return { type: 'buyCard' };
      // trade with the bank toward the goal
      if (g && (smart || rand(s) < 0.5)) {
        const n = need(pl.hand, COST[g]);
        const want = RES.filter((r) => n[r] > 0 && s.bank[r] > 0);
        if (want.length) {
          for (const r of RES) {
            const keep = COST[g][r] || 0;
            if (pl.hand[r] - keep >= rate(s, p, r)) return { type: 'bank', give: r, get: want[0] };
          }
        }
      }
      // don't sit on a big pile when a 7 could take half of it
      if (smart && count(pl.hand) > 7) {
        if (pl.left.road > 0 && has(pl.hand, COST.road)) { const e = bestRoadAny(s, p); if (e != null) return { type: 'road', e }; }
        const big = RES.slice().sort((a, b) => pl.hand[b] - pl.hand[a])[0], low = RES.filter((r) => s.bank[r] > 0).sort((a, b) => pl.hand[a] - pl.hand[b])[0];
        if (low && big !== low && pl.hand[big] >= rate(s, p, big)) return { type: 'bank', give: big, get: low };
      }
      return { type: 'end' };
    }
  }
  return null;
}

const api = {
  RES, RES_EMOJI, RES_NAME, LAND, COST, CARDS, CARD_COUNTS, PIECES, COLORS,
  geo, pips, newGame, apply, points, shownPoints, count, has, need, zero, fmt,
  houseSpots, roadSpots, castleSpots, robberSpots, victims, rate, roadLength, waitingFor,
  botMove, botDiscard, botAccepts, goal, rand,
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.IB = api;
})(typeof self !== 'undefined' ? self : this);
