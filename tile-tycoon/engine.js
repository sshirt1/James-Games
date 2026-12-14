// Tile Tycoon game rules. No DOM here, so the same file runs in the browser and in Node tests.
(function () {
'use strict';
const COLS = 12, ROWS = 9, N = COLS * ROWS, LETTERS = 'ABCDEFGHI';
const EMPTY = -1, LOOSE = 7;
const START_CASH = 6000, SHARES = 25, HAND = 6, SAFE = 11, END_SIZE = 41, MAX_BUY = 3;
// tier 0 = cheap, 1 = middle, 2 = pricey
const CHAINS = [
  { name: 'Rocket',  emoji: '🚀', color: '#e5484d', tier: 0 },
  { name: 'Pizza',   emoji: '🍕', color: '#f08c00', tier: 0 },
  { name: 'Dragon',  emoji: '🐉', color: '#2f9e44', tier: 1 },
  { name: 'Wave',    emoji: '🌊', color: '#3b5bdb', tier: 1 },
  { name: 'Circus',  emoji: '🎪', color: '#ae3ec9', tier: 1 },
  { name: 'Diamond', emoji: '💎', color: '#15aabf', tier: 2 },
  { name: 'Crown',   emoji: '👑', color: '#e0a800', tier: 2 },
];
const NC = CHAINS.length;

const label = (i) => (i % COLS + 1) + LETTERS[Math.floor(i / COLS)];
function nbrs(i) {
  const r = Math.floor(i / COLS), c = i % COLS, a = [];
  if (r > 0) a.push(i - COLS); if (r < ROWS - 1) a.push(i + COLS);
  if (c > 0) a.push(i - 1); if (c < COLS - 1) a.push(i + 1);
  return a;
}
function shuffle(a, rnd = Math.random) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const cn = (ch) => CHAINS[ch].emoji + ' ' + CHAINS[ch].name;
const money = (x) => '$' + x.toLocaleString('en-US');

function sizes(s) { const z = Array(NC).fill(0); for (const v of s.board) if (v >= 0 && v < NC) z[v]++; return z; }
function sizeOf(s, ch) { let n = 0; for (const v of s.board) if (v === ch) n++; return n; }
function priceAt(ch, size) {
  if (size < 2) return 0;
  const base = size <= 5 ? size * 100 : size <= 10 ? 600 : size <= 20 ? 700 : size <= 30 ? 800 : size <= 40 ? 900 : 1000;
  return base + CHAINS[ch].tier * 100;
}
const price = (s, ch) => priceAt(ch, sizeOf(s, ch));
function bank(s, ch) { let n = SHARES; for (const p of s.players) n -= p.shares[ch]; return n; }
function activeChains(s) { const z = sizes(s); return z.map((n, c) => (n > 0 ? c : -1)).filter((c) => c >= 0); }
function netWorth(s, p) {
  const z = sizes(s); let w = p.cash;
  for (let c = 0; c < NC; c++) if (z[c] > 0) w += p.shares[c] * priceAt(c, z[c]);
  return w;
}

// What would happen if a tile were placed at i?
function analyze(s, i) {
  if (s.board[i] !== EMPTY) return { type: 'taken', ok: false };
  const set = new Set(); let loose = false;
  for (const j of nbrs(i)) { const v = s.board[j]; if (v === LOOSE) loose = true; else if (v >= 0) set.add(v); }
  const chains = [...set];
  if (chains.length >= 2) {
    const z = sizes(s);
    if (chains.filter((c) => z[c] >= SAFE).length >= 2) return { type: 'merge', chains, ok: false, dead: true };
    return { type: 'merge', chains, ok: true };
  }
  if (chains.length === 1) return { type: 'grow', chains, ok: true };
  if (loose) {
    if (activeChains(s).length >= NC) return { type: 'found', chains, ok: false, blocked: true };
    return { type: 'found', chains, ok: true };
  }
  return { type: 'single', chains, ok: true };
}
const playable = (s, p) => p.tiles.filter((t) => analyze(s, t).ok);

// Turn every tile connected to `start` (loose tiles, `from` chains, `ch` itself) into chain ch.
function flood(s, start, ch, from = []) {
  const ok = (v) => v === LOOSE || v === ch || from.includes(v);
  const st = [start], seen = new Set([start]);
  while (st.length) {
    const i = st.pop(); s.board[i] = ch;
    for (const j of nbrs(i)) if (!seen.has(j) && ok(s.board[j])) { seen.add(j); st.push(j); }
  }
}

// Per-player numbers kept for the stats screen.
const st = (p) => p.stats || (p.stats = { bonuses: 0, founded: 0, mergers: 0 });

function log(s, msg) { s.log.push(msg); if (s.log.length > 60) s.log.shift(); }

function newGame(cfg, rnd = Math.random) {
  const s = {
    v: 1, id: 'tt-' + Date.now().toString(36) + '-' + Math.floor(rnd() * 1e9).toString(36), startedAt: Date.now(),
    board: Array(N).fill(EMPTY), pool: shuffle([...Array(N).keys()], rnd),
    players: cfg.map((c) => ({ name: c.name, ai: !!c.ai, cash: START_CASH, tiles: [], shares: Array(NC).fill(0), stats: { bonuses: 0, founded: 0, mergers: 0 } })),
    cur: 0, phase: 'play', merge: null, pending: null, log: [], lastTile: -1, turn: 1, skips: 0, final: null,
  };
  // Everyone draws one tile; it goes on the board and the lowest tile goes first.
  let best = N, first = 0;
  s.players.forEach((p, k) => {
    const t = s.pool.pop(); s.board[t] = LOOSE;
    log(s, `${p.name} drew ${label(t)}`);
    if (t < best) { best = t; first = k; }
  });
  for (const p of s.players) for (let k = 0; k < HAND; k++) p.tiles.push(s.pool.pop());
  s.cur = first;
  log(s, `${s.players[first].name} goes first!`);
  startTurn(s);
  return s;
}

function startTurn(s) {
  s.phase = 'play'; s.pending = null; s.merge = null;
  const p = s.players[s.cur];
  const anyone = s.players.some((q) => playable(s, q).length);
  if ((!anyone && !s.pool.length) || s.skips >= s.players.length * 2) { finish(s, 'No more tiles can be played.'); return; }
  if (!playable(s, p).length) {
    s.skips++;
    log(s, `${p.name} has no tile that can be played.`);
    s.phase = 'buy';
  }
}

function playTile(s, t) {
  const p = s.players[s.cur], a = analyze(s, t);
  if (!a.ok || !p.tiles.includes(t)) throw new Error('bad tile');
  p.tiles.splice(p.tiles.indexOf(t), 1);
  s.board[t] = LOOSE; s.lastTile = t; s.skips = 0;
  log(s, `${p.name} played ${label(t)}`);
  if (a.type === 'grow') { flood(s, t, a.chains[0]); s.phase = 'buy'; }
  else if (a.type === 'found') { s.phase = 'found'; s.pending = { tile: t }; }
  else if (a.type === 'merge') {
    const z = sizes(s), max = Math.max(...a.chains.map((c) => z[c]));
    const tied = a.chains.filter((c) => z[c] === max);
    if (tied.length > 1) { s.phase = 'survivor'; s.pending = { tile: t, chains: a.chains, tied }; }
    else beginMerge(s, t, a.chains, tied[0]);
  } else s.phase = 'buy';
}

function foundChain(s, ch) {
  const p = s.players[s.cur], t = s.pending.tile;
  flood(s, t, ch); s.pending = null; st(p).founded++;
  let msg = `${p.name} started ${cn(ch)}!`;
  if (bank(s, ch) > 0) { p.shares[ch]++; msg += ' (+1 free share)'; }
  log(s, msg);
  s.phase = 'buy';
}

function chooseSurvivor(s, ch) { const { tile, chains } = s.pending; s.pending = null; beginMerge(s, tile, chains, ch); }

function beginMerge(s, tile, chains, surv) {
  const z = sizes(s);
  const defuncts = chains.filter((c) => c !== surv).sort((a, b) => z[b] - z[a]);
  s.merge = { tile, surv, defuncts, k: 0, j: 0, order: [], bonuses: [], dsize: 0 };
  st(s.players[s.cur]).mergers++;
  startDefunct(s);
}

function bonusesFor(s, ch, size) {
  const pr = priceAt(ch, size), maj = pr * 10, min = pr * 5, r100 = (x) => Math.ceil(x / 100) * 100;
  const hold = s.players.map((p, k) => ({ k, n: p.shares[ch] })).filter((h) => h.n > 0).sort((a, b) => b.n - a.n);
  if (!hold.length) return [];
  const top = hold.filter((h) => h.n === hold[0].n);
  if (top.length > 1) return top.map((h) => ({ k: h.k, amt: r100((maj + min) / top.length), kind: 'tie for most' }));
  const rest = hold.filter((h) => h.n < hold[0].n);
  if (!rest.length) return [{ k: top[0].k, amt: maj + min, kind: 'most (and 2nd)' }];
  const sec = rest.filter((h) => h.n === rest[0].n);
  return [{ k: top[0].k, amt: maj, kind: 'most' }, ...sec.map((h) => ({ k: h.k, amt: r100(min / sec.length), kind: sec.length > 1 ? 'tie for 2nd' : '2nd most' }))];
}

function startDefunct(s) {
  const m = s.merge, d = m.defuncts[m.k];
  m.dsize = sizeOf(s, d);
  m.bonuses = bonusesFor(s, d, m.dsize);
  for (const b of m.bonuses) { s.players[b.k].cash += b.amt; st(s.players[b.k]).bonuses += b.amt; }
  log(s, `Merger! ${cn(m.surv)} takes over ${cn(d)}.`);
  for (const b of m.bonuses) log(s, `${s.players[b.k].name} gets a ${money(b.amt)} bonus (${b.kind})`);
  m.order = []; m.j = 0;
  for (let q = 0; q < s.players.length; q++) {
    const k = (s.cur + q) % s.players.length;
    if (s.players[k].shares[d] > 0) m.order.push(k);
  }
  s.phase = 'bonus';
}

function ackBonus(s) { s.phase = 'dispose'; if (!s.merge.order.length) finishDefunct(s); }

function disposeInfo(s) {
  const m = s.merge, d = m.defuncts[m.k], k = m.order[m.j], p = s.players[k];
  const have = p.shares[d], pr = priceAt(d, m.dsize);
  return { k, p, d, surv: m.surv, have, price: pr, maxTrade: Math.min(Math.floor(have / 2), bank(s, m.surv)) * 2 };
}

function dispose(s, sell, trade) {
  const info = disposeInfo(s), { p, d, surv } = info;
  sell = Math.max(0, sell | 0); trade = Math.max(0, trade | 0);
  if (trade % 2 || trade > info.maxTrade || sell + trade > info.have) throw new Error('bad dispose');
  p.shares[d] -= sell + trade; p.cash += sell * info.price; p.shares[surv] += trade / 2;
  const keep = p.shares[d], bits = [];
  if (sell) bits.push(`sold ${sell}`); if (trade) bits.push(`traded ${trade} for ${trade / 2} ${CHAINS[surv].emoji}`); if (keep) bits.push(`kept ${keep}`);
  log(s, `${p.name} ${bits.join(', ')} ${CHAINS[d].emoji}`);
  s.merge.j++;
  if (s.merge.j >= s.merge.order.length) finishDefunct(s);
}

function finishDefunct(s) {
  const m = s.merge; m.k++;
  if (m.k < m.defuncts.length) { startDefunct(s); return; }
  flood(s, m.tile, m.surv, m.defuncts);
  s.merge = null; s.phase = 'buy';
}

// How big the surviving company will be once the current merger is finished.
function survivorSizeAfter(s) {
  const m = s.merge; if (!m) return 0;
  const t = { board: s.board.slice() };
  flood(t, m.tile, m.surv, m.defuncts);
  return sizeOf(t, m.surv);
}

function canBuy(s, ch, cart = []) {
  const z = sizes(s); if (!z[ch]) return false;
  const p = s.players[s.cur], spent = cart.reduce((t, c) => t + priceAt(c, z[c]), 0);
  return cart.length < MAX_BUY && bank(s, ch) - cart.filter((c) => c === ch).length > 0 && p.cash - spent >= priceAt(ch, z[ch]);
}

function canEnd(s) {
  const z = sizes(s).filter((n) => n > 0);
  return z.length > 0 && (z.some((n) => n >= END_SIZE) || z.every((n) => n >= SAFE));
}

function buyAndEnd(s, cart, declare) {
  const p = s.players[s.cur], got = [];
  for (const ch of cart) {
    if (!canBuy(s, ch)) continue;
    p.cash -= price(s, ch); p.shares[ch]++; got.push(CHAINS[ch].emoji);
  }
  if (got.length) log(s, `${p.name} bought ${got.join(' ')}`);
  if (declare && canEnd(s)) { finish(s, `${p.name} ended the game!`); return; }
  // Swap tiles that can never be played, then draw back up.
  for (const t of [...p.tiles]) if (analyze(s, t).dead && s.pool.length) {
    p.tiles.splice(p.tiles.indexOf(t), 1); p.tiles.push(s.pool.pop());
    log(s, `${p.name} swapped dead tile ${label(t)}`);
  }
  while (p.tiles.length < HAND && s.pool.length) p.tiles.push(s.pool.pop());
  s.cur = (s.cur + 1) % s.players.length; s.turn++;
  startTurn(s);
}

function finish(s, why) {
  log(s, why);
  const z = sizes(s), fin = { why, chains: [], before: s.players.map((p) => p.cash) };
  for (let c = 0; c < NC; c++) if (z[c] > 0) {
    const b = bonusesFor(s, c, z[c]);
    for (const x of b) { s.players[x.k].cash += x.amt; st(s.players[x.k]).bonuses += x.amt; }
    fin.chains.push({ ch: c, bonuses: b });
  }
  for (const p of s.players) for (let c = 0; c < NC; c++) if (z[c] > 0) { p.cash += p.shares[c] * priceAt(c, z[c]); p.shares[c] = 0; }
  s.final = fin; s.phase = 'over';
}

// Who has to decide right now? (null = nobody, just an announcement)
function decider(s) {
  if (s.phase === 'dispose') return s.merge.order[s.merge.j];
  if (s.phase === 'bonus' || s.phase === 'over') return null;
  return s.cur;
}

/* ───────────── Computer players ───────────── */
const clone = (s) => JSON.parse(JSON.stringify(s));

function aiFound(s, k) {
  const act = new Set(activeChains(s)), p = s.players[k];
  const opts = [...Array(NC).keys()].filter((c) => !act.has(c));
  opts.sort((a, b) => (p.shares[b] - p.shares[a]) || (CHAINS[b].tier - CHAINS[a].tier) || (Math.random() - 0.5));
  return opts[0];
}
function aiDispose(s) {
  const info = disposeInfo(s), z = sizes(s), m = s.merge;
  const survAfter = priceAt(m.surv, z[m.surv] + m.dsize + 1);
  const mine = info.p.shares[m.surv];
  const others = Math.max(0, ...s.players.filter((q) => q !== info.p).map((q) => q.shares[m.surv]));
  const contend = mine + info.maxTrade / 2 >= others - 1;
  const trade = (survAfter >= info.price * 1.6 || contend) ? info.maxTrade : 0;
  return { sell: info.have - trade, trade };
}
// Settle every decision automatically (used to look ahead).
function autoResolve(s) {
  let guard = 50;
  while (guard-- > 0) {
    if (s.phase === 'found') foundChain(s, aiFound(s, s.cur));
    else if (s.phase === 'survivor') { const p = s.players[s.cur]; chooseSurvivor(s, s.pending.tied.slice().sort((a, b) => p.shares[b] - p.shares[a])[0]); }
    else if (s.phase === 'bonus') ackBonus(s);
    else if (s.phase === 'dispose') { const d = aiDispose(s); dispose(s, d.sell, d.trade); }
    else break;
  }
}
function aiScore(s, k) {
  const me = netWorth(s, s.players[k]);
  const best = Math.max(...s.players.filter((_, q) => q !== k).map((q) => netWorth(s, q)));
  return me - best;
}
function aiPickTile(s) {
  const k = s.cur, opts = playable(s, s.players[k]);
  let best = null, bestScore = -Infinity;
  for (const t of opts) {
    const sim = clone(s); const a = analyze(sim, t);
    playTile(sim, t); autoResolve(sim);
    let sc = aiScore(sim, k) + Math.random() * 150;
    if (a.type === 'found') sc += 350;
    if (a.type === 'single') sc -= 30;
    if (sc > bestScore) { bestScore = sc; best = t; }
  }
  return best;
}
function aiSurvivor(s) {
  const k = s.cur; let best = s.pending.tied[0], bs = -Infinity;
  for (const c of s.pending.tied) {
    const sim = clone(s); chooseSurvivor(sim, c); autoResolve(sim);
    const sc = aiScore(sim, k); if (sc > bs) { bs = sc; best = c; }
  }
  return best;
}
function aiBuy(s) {
  const k = s.cur, p = s.players[k], z = sizes(s), cart = [];
  const reserve = s.pool.length > 50 ? 400 : 200;
  for (let n = 0; n < MAX_BUY; n++) {
    let best = -1, bs = 0;
    for (const c of activeChains(s)) {
      if (!canBuy(s, c, cart)) continue;
      const pr = priceAt(c, z[c]);
      const spent = cart.reduce((t, x) => t + priceAt(x, z[x]), 0);
      const my = p.shares[c] + cart.filter((x) => x === c).length;
      const oth = s.players.filter((_, q) => q !== k).map((q) => q.shares[c]).sort((a, b) => b - a);
      const o1 = oth[0] || 0, o2 = oth[1] || 0;
      let v;
      if (my > o1 + 3) v = 1.5;          // already well ahead
      else if (my + 1 > o1) v = 10;      // take or keep the lead
      else if (my + 1 >= o1 - 1) v = 7;  // close to the lead
      else if (my + 1 > o2) v = 5;       // grab 2nd place
      else v = 1;
      if (z[c] < SAFE) v *= 1.3;         // small companies get merged sooner
      if (bank(s, c) <= 3) v *= 0.8;
      v += Math.random() * 2;
      if (p.cash - spent - pr < reserve && v < 9) continue;
      if (v > bs && v >= 3) { bs = v; best = c; }
    }
    if (best < 0) break;
    cart.push(best);
  }
  return cart;
}
function aiWantsEnd(s) {
  if (!canEnd(s)) return false;
  const sim = clone(s); finish(sim, '');
  const me = sim.players[s.cur].cash;
  return sim.players.every((q) => q.cash <= me);
}
// One computer action for whatever the current phase is.
function aiAct(s) {
  switch (s.phase) {
    case 'play': playTile(s, aiPickTile(s)); break;
    case 'found': foundChain(s, aiFound(s, s.cur)); break;
    case 'survivor': chooseSurvivor(s, aiSurvivor(s)); break;
    case 'dispose': { const d = aiDispose(s); dispose(s, d.sell, d.trade); break; }
    case 'buy': { const cart = aiBuy(s); buyAndEnd(s, cart, aiWantsEnd(s)); break; }
    case 'bonus': ackBonus(s); break;
  }
}

const TT = { COLS, ROWS, N, EMPTY, LOOSE, CHAINS, NC, SHARES, SAFE, END_SIZE, MAX_BUY, HAND, START_CASH,
  label, nbrs, sizes, sizeOf, priceAt, price, bank, activeChains, netWorth, analyze, playable, newGame, startTurn,
  playTile, foundChain, chooseSurvivor, ackBonus, disposeInfo, dispose, survivorSizeAfter, canBuy, canEnd, buyAndEnd, finish, decider,
  aiAct, money, cn, clone };
if (typeof module !== 'undefined') module.exports = TT;
else window.TT = TT;
})();
