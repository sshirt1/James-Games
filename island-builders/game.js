// Island Builders: the screen. Rules live in engine.js (window.IB).
(function () {
'use strict';
const { RES, RES_EMOJI, RES_NAME, COST, CARDS } = IB;
const SAVE_KEY = 'islandBuilders.v1';
const SETUP_KEY = 'islandBuilders.setup';
const $ = (id) => document.getElementById(id);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TILE = {
  wood: { fill: '#2f9e44', icon: '🌲' }, brick: { fill: '#c8643b', icon: '🧱' }, wheat: { fill: '#f2c94c', icon: '🌾' },
  wool: { fill: '#94d82d', icon: '🐑' }, stone: { fill: '#9aa5b1', icon: '⛰️' }, desert: { fill: '#e9d8a6', icon: '🌵' },
};
const BOT_NAMES = ['Robo Rita', 'Captain Bolt', 'Ziggy', 'Professor Pip'];
const U = 100; // board units per hex size

let S = null;          // the game state
let ui = 'menu';       // pop-up: 'menu' | 'setup' | 'help' | 'confirmNew' | 'cover' | 'discard' | 'steal' | 'trade' | 'card' | 'over' | 'gameMenu' | null
let mode = null;       // build mode in the main phase: 'road' | 'house' | 'castle'
let pick = null;       // a chosen spot waiting for a second tap: { kind, id }
let viewer = null;     // whose cards are shown
let cover = null;      // the person the iPad should be passed to
let botTimer = null;
let hot = null;        // number just rolled (to flash the tiles)
let flash = null;      // cards just gained by the viewer
let rolling = false;
const T = {};          // pop-up scratch (trade picks, discard picks, ...)

// ── save and load ──
function save() { try { if (S) localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* full */ } }
function loadSave() { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); return s && s.v === 1 && s.phase !== 'over' ? s : null; } catch (e) { return null; } }
function setupOpts() {
  let o = null;
  try { o = JSON.parse(localStorage.getItem(SETUP_KEY)); } catch (e) { /* */ }
  if (!o || !Array.isArray(o.seats)) {
    o = { n: 4, target: 10, friendly: true, seats: [
      { name: 'You', kind: 'human', level: 'smart' }, { name: BOT_NAMES[0], kind: 'bot', level: 'easy' },
      { name: BOT_NAMES[1], kind: 'bot', level: 'easy' }, { name: BOT_NAMES[2], kind: 'bot', level: 'easy' }] };
  }
  return o;
}
let OPTS = setupOpts();
const saveOpts = () => { try { localStorage.setItem(SETUP_KEY, JSON.stringify(OPTS)); } catch (e) { /* */ } };

const humans = () => (S ? S.players.map((p, i) => i).filter((i) => S.players[i].kind === 'human') : []);
const isHuman = (p) => S.players[p].kind === 'human';
const face = (p) => (isHuman(p) ? '😀' : '🤖');
const nm = (p) => esc(S.players[p].name);

function toast(msg, ms) {
  const t = $('toast'); t.innerHTML = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms || 2200);
}

// ════════════ the board (SVG) ════════════
function boardSVG() {
  const G = IB.geo(), sv = $('board');
  const V = (i) => [G.verts[i].x * U, G.verts[i].y * U];
  const me = S.turn, human = isHuman(me) && !cover && ui == null;
  let h = '';
  // sea and beach
  h += `<defs><radialGradient id="sea" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="#4dabf7"/><stop offset="1" stop-color="#1864ab"/></radialGradient></defs>`;
  h += `<rect x="-560" y="-520" width="1120" height="1040" rx="60" fill="url(#sea)"/>`;
  for (let k = 0; k < 7; k++) h += `<text x="${-470 + ((k * 157) % 900)}" y="${-440 + ((k * 263) % 880)}" font-size="30" class="emo" opacity=".35">〰️</text>`;
  const poly = (hx, sc) => { const pts = []; for (let i = 0; i < 6; i++) { const a = (Math.PI / 180) * (60 * i - 90); pts.push(((hx.x + Math.cos(a) * sc) * U).toFixed(1) + ',' + ((hx.y + Math.sin(a) * sc) * U).toFixed(1)); } return pts.join(' '); };
  G.hexes.forEach((hx) => { h += `<polygon class="beach" points="${poly(hx, 1.16)}"/>`; });
  // harbors (piers + a boat sign)
  for (const hb of S.harbors) {
    const e = G.edges[hb.edge], hx = G.hexes[e.hexes[0]];
    const [ax, ay] = V(e.a), [bx, by] = V(e.b), mx = (ax + bx) / 2, my = (ay + by) / 2;
    let dx = mx - hx.x * U, dy = my - hx.y * U; const L = Math.hypot(dx, dy); dx /= L; dy /= L;
    const cx = mx + dx * 52, cy = my + dy * 52;
    h += `<line class="pier" x1="${ax}" y1="${ay}" x2="${ax + (cx - ax) * 0.55}" y2="${ay + (cy - ay) * 0.55}"/>`;
    h += `<line class="pier" x1="${bx}" y1="${by}" x2="${bx + (cx - bx) * 0.55}" y2="${by + (cy - by) * 0.55}"/>`;
    h += `<circle class="harb" cx="${cx}" cy="${cy}" r="31"/>`;
    if (hb.type === 'any') h += `<text class="htx" x="${cx}" y="${cy - 5}" font-size="23">3:1</text><text class="htx" x="${cx}" y="${cy + 17}" font-size="16">⛵</text>`;
    else h += `<text class="emo" x="${cx}" y="${cy - 8}" font-size="26">${RES_EMOJI[hb.type]}</text><text class="htx" x="${cx}" y="${cy + 18}" font-size="17">2:1</text>`;
  }
  // tiles
  G.hexes.forEach((hx, i) => {
    const t = S.tiles[i], x = hx.x * U, y = hx.y * U, tl = TILE[t.res];
    h += `<polygon class="hex${hot && t.num === hot ? ' hot' : ''}" points="${poly(hx, 0.985)}" fill="${tl.fill}"/>`;
    const rob = S.robber === i;
    if (!rob) {
      if (t.res === 'wood') h += `<text class="emo" x="${x - 26}" y="${y - 40}" font-size="40">🌲</text><text class="emo" x="${x + 24}" y="${y - 46}" font-size="46">🌲</text>`;
      else if (t.res === 'wool') h += `<text class="emo" x="${x - 22}" y="${y - 42}" font-size="38">🐑</text><text class="emo" x="${x + 26}" y="${y - 38}" font-size="30">🐑</text>`;
      else h += `<text class="emo" x="${x}" y="${y - 42}" font-size="50">${tl.icon}</text>`;
    }
    if (t.num) {
      const red = t.num === 6 || t.num === 8, p = IB.pips(t.num);
      h += `<circle class="tok" cx="${x}" cy="${y + 26}" r="34"/><text class="tnum${red ? ' red' : ''}" x="${x}" y="${y + 20}">${t.num}</text>`;
      for (let k = 0; k < p; k++) h += `<circle class="pip${red ? ' red' : ''}" cx="${x + (k - (p - 1) / 2) * 9}" cy="${y + 45}" r="3.4"/>`;
    }
    if (rob) h += `<polygon class="dim" points="${poly(hx, 0.985)}"/><circle cx="${x}" cy="${y - 40}" r="34" fill="rgba(0,0,0,.45)"/><text class="emo" x="${x}" y="${y - 38}" font-size="52">🦝</text>`;
  });
  // roads
  const roadLine = (e, color, cls) => {
    const ed = G.edges[e], [ax, ay] = V(ed.a), [bx, by] = V(ed.b);
    const x1 = ax + (bx - ax) * 0.17, y1 = ay + (by - ay) * 0.17, x2 = ax + (bx - ax) * 0.83, y2 = ay + (by - ay) * 0.83;
    return `<g class="${cls || ''}"><line class="road" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1d1d1d" stroke-width="19"/><line class="road" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="12"/></g>`;
  };
  for (const [e, p] of Object.entries(S.roads)) h += roadLine(e, S.players[p].color);
  // buildings
  const bld = (v, color, castle, cls) => {
    const [x, y] = V(v);
    const d = castle ? 'M-24,14 L24,14 L24,-10 L17,-10 L17,-3 L10,-3 L10,-28 L4,-28 L4,-22 L-4,-22 L-4,-28 L-10,-28 L-10,-3 L-17,-3 L-17,-10 L-24,-10 Z'
      : 'M-18,12 L18,12 L18,-6 L0,-22 L-18,-6 Z';
    return `<path class="bld ${cls || ''}" transform="translate(${x},${y}) scale(1.3)" d="${d}" fill="${color}"/>`;
  };
  for (const [v, b] of Object.entries(S.houses)) h += bld(v, S.players[b.p].color, b.castle);
  // places to tap
  if (human) {
    const col = S.players[me].color;
    const t = targets();
    if (t.kind === 'hex') {
      for (const i of t.ids) h += `<polygon class="hexTgt" data-hex="${i}" points="${poly(G.hexes[i], 0.92)}"/>`;
    } else if (t.kind === 'edge') {
      for (const e of t.ids) {
        if (pick && pick.id === e) { h += roadLine(e, col, 'ghost'); continue; }
        const ed = G.edges[e], [ax, ay] = V(ed.a), [bx, by] = V(ed.b);
        h += `<circle class="tgt" data-edge="${e}" cx="${(ax + bx) / 2}" cy="${(ay + by) / 2}" r="21"/>`;
      }
    } else if (t.kind === 'vert') {
      for (const v of t.ids) {
        if (pick && pick.id === v) { h += bld(v, col, t.castle, 'ghost'); continue; }
        const [x, y] = V(v);
        h += `<circle class="tgt" data-vert="${v}" cx="${x}" cy="${y}" r="${t.castle ? 30 : 24}"${t.castle ? ' fill-opacity=".25"' : ''}/>`;
      }
    }
    if (pick) {
      // a big ✅ right where they tapped
      let x, y;
      if (pick.kind === 'edge') { const ed = G.edges[pick.id]; [x, y] = V(ed.a); const [bx, by] = V(ed.b); x = (x + bx) / 2; y = (y + by) / 2; } else [x, y] = V(pick.id);
      h += `<g data-ok="1" style="cursor:pointer"><circle cx="${x}" cy="${y - 62}" r="34" fill="#2b8a3e" stroke="#fff" stroke-width="5"/><text x="${x}" y="${y - 60}" font-size="44" font-weight="900" fill="#fff" text-anchor="middle" dominant-baseline="central" data-ok="1">✓</text></g>`;
    }
  }
  sv.setAttribute('viewBox', '-530 -490 1060 980');
  sv.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  sv.innerHTML = h;
}
// what the person whose turn it is can tap on the board right now
function targets() {
  const p = S.turn;
  switch (S.phase) {
    case 'setupHouse': return { kind: 'vert', ids: IB.houseSpots(S, p) };
    case 'setupRoad': return { kind: 'edge', ids: IB.roadSpots(S, p) };
    case 'robber': return { kind: 'hex', ids: IB.robberSpots(S) };
    case 'roads': return { kind: 'edge', ids: IB.roadSpots(S, p) };
    case 'main':
      if (mode === 'road') return { kind: 'edge', ids: IB.roadSpots(S, p) };
      if (mode === 'house') return { kind: 'vert', ids: IB.houseSpots(S, p) };
      if (mode === 'castle') return { kind: 'vert', ids: IB.castleSpots(S, p), castle: true };
  }
  return { kind: null, ids: [] };
}
$('board').addEventListener('click', (ev) => {
  if (!S || ui || cover || !isHuman(S.turn)) return;
  const el = ev.target.closest('[data-hex],[data-edge],[data-vert],[data-ok]');
  if (!el) { if (pick) { pick = null; render(); } return; }
  if (el.dataset.ok) return confirmPick();
  if (el.dataset.hex != null) return act({ type: 'robber', hex: Number(el.dataset.hex) });
  const kind = el.dataset.edge != null ? 'edge' : 'vert', id = Number(el.dataset.edge != null ? el.dataset.edge : el.dataset.vert);
  if (pick && pick.kind === kind && pick.id === id) return confirmPick();
  pick = { kind, id }; render();
});
function confirmPick() {
  if (!pick) return;
  const id = pick.id; pick = null;
  const ph = S.phase;
  if (ph === 'setupHouse') return act({ type: 'setupHouse', v: id });
  if (ph === 'setupRoad') return act({ type: 'setupRoad', e: id });
  if (ph === 'roads') return act({ type: 'road', e: id });
  if (mode === 'road') return act({ type: 'road', e: id }, true);
  if (mode === 'house') return act({ type: 'house', v: id }, true);
  if (mode === 'castle') return act({ type: 'castle', v: id }, true);
}

// ════════════ doing things ════════════
function act(a, endMode) {
  const before = S.players.map((p) => ({ ...p.hand }));
  const r = IB.apply(S, a);
  if (!r.ok) { toast('🙈 ' + esc(r.err)); render(); return false; }
  if (endMode) mode = null;
  if (mode && !targets().ids.length) mode = null;
  afterChange(before, a);
  return true;
}
function afterChange(before, a) {
  if (a && a.type === 'roll') {
    const n = S.dice[0] + S.dice[1];
    hot = n === 7 ? null : n; rolling = true;
    setTimeout(() => { hot = null; render(); }, 2400);
    setTimeout(() => { rolling = false; }, 600);
  }
  // show what the viewer gained
  const v = viewerNow();
  if (v != null && before) {
    const g = {};
    for (const r of RES) if (S.players[v].hand[r] > before[v][r]) g[r] = S.players[v].hand[r] - before[v][r];
    flash = Object.keys(g).length ? g : null;
    if (flash && a && (a.type === 'roll' || a.type === 'setupHouse')) toast(`${nm(v)} got ${IB.fmt(g)}`);
    if (S.stolen && a && (a.type === 'robber' || a.type === 'steal')) {
      const st = S.stolen;
      if (st.from === v) toast(`🦝 ${nm(st.to)} took your ${RES_EMOJI[st.r]}!`, 2800);
      else if (st.to === v) toast(`🦝 You took ${RES_EMOJI[st.r]} from ${nm(st.from)}!`, 2800);
    }
  }
  S.stolen = null;
  if (a && a.type === 'buyCard' && isHuman(S.turn)) { const c = CARDS[S.bought]; toast(`🎁 You got ${c.emoji} ${c.name}!`, 2800); }
  save();
  next();
}
function viewerNow() {
  if (!S) return null;
  const hs = humans();
  if (S.phase !== 'over' && isHuman(S.turn)) return S.turn;
  if (hs.length === 1) return hs[0];
  return viewer;
}
// decide what happens next: a computer move, a pop-up for a person, or wait for a tap
function next() {
  clearTimeout(botTimer);
  if (!S) return render();
  if (S.phase === 'over') { ui = 'over'; mode = null; return render(); }
  if (S.phase === 'discard') {
    const ps = Object.keys(S.discard).map(Number);
    const bot = ps.find((p) => !isHuman(p));
    if (bot != null) { IB.apply(S, { type: 'discard', p: bot, cards: IB.botDiscard(S, bot) }); save(); return next(); }
    const p = ps[0];
    if (handOver(p)) return;
    T.discard = IB.zero(); T.dp = p; ui = 'discard'; return render();
  }
  const p = S.turn;
  if (!isHuman(p)) {
    mode = null; pick = null;
    render();
    const slow = S.phase === 'setupHouse' || S.phase === 'setupRoad' ? 650 : S.phase === 'roll' ? 900 : 850;
    botTimer = setTimeout(botStep, slow);
    return;
  }
  if (handOver(p)) return;
  if (S.phase === 'steal' && ui !== 'steal') ui = 'steal';
  if (S.phase !== 'main') mode = null;
  render();
}
// with more than one person, show a "pass the iPad" screen so cards stay secret
function handOver(p) {
  if (humans().length > 1 && viewer !== p) { cover = p; ui = 'cover'; render(); return true; }
  viewer = p;
  return false;
}
function botStep() {
  if (!S || ui === 'menu' || ui === 'help' || ui === 'gameMenu' || ui === 'confirmNew' || ui === 'setup') { botTimer = setTimeout(botStep, 600); return; }
  if (S.phase === 'over' || isHuman(S.turn) || S.phase === 'discard') return next();
  const a = IB.botMove(S);
  const before = S.players.map((pl) => ({ ...pl.hand }));
  const r = IB.apply(S, a);
  if (!r.ok) { IB.apply(S, S.phase === 'main' ? { type: 'end' } : S.phase === 'roll' ? { type: 'roll' } : a); }
  afterChange(before, a);
}

// ════════════ the side panel ════════════
function statusText() {
  if (!S) return '';
  const p = S.turn, me = isHuman(p), who = me ? (humans().length > 1 ? nm(p) + ': ' : '') : nm(p) + ' ';
  switch (S.phase) {
    case 'setupHouse': return me ? `🏠 ${who}tap a spot for a house` : `🏠 ${who}is picking a spot…`;
    case 'setupRoad': return me ? `🛤️ ${who}tap a road next to it` : `🛤️ ${who}is building a road…`;
    case 'roll': return me ? `🎲 ${who}roll the dice!` : `🎲 ${who}is rolling…`;
    case 'discard': return '🦝 Too many cards! Give half back.';
    case 'robber': return me ? `🦝 ${who}tap a tile for the raccoon` : `🦝 ${who}is moving the raccoon…`;
    case 'steal': return me ? `🦝 ${who}take a card from someone` : `🦝 ${who}is taking a card…`;
    case 'roads': return me ? `🛤️ ${who}tap a free road (${S.freeRoads} left)` : `🛤️ ${who}is building free roads…`;
    case 'main':
      if (!me) return `🔨 ${who}is building…`;
      if (mode) return { road: '🛤️ Tap where the road goes', house: '🏠 Tap where the house goes', castle: '🏰 Tap a house to make it a castle' }[mode];
      return `🔨 ${who}build, trade, then ✅ Done`;
    case 'over': return `🏆 ${nm(S.winner)} wins!`;
  }
  return '';
}
function costHTML(c) { return Object.entries(c).map(([r, n]) => RES_EMOJI[r].repeat(n)).join(''); }
function sideHTML() {
  const p = S.turn, me = isHuman(p) && !cover, pl = S.players[p], v = viewerNow();
  let h = '<div class="box"><div class="plrs">';
  S.players.forEach((o, i) => {
    const vp = i === v || S.phase === 'over' ? IB.points(S, i) : IB.shownPoints(S, i);
    h += `<div class="plr${i === p ? ' turn' : ''}"><div class="face" style="background:${o.color}">${face(i)}</div><div class="pn">${esc(o.name)}</div>
      <div class="st"><span class="vp">⭐${vp}</span><span title="cards">🃏${IB.count(o.hand)}</span>${o.cards.length ? `<span title="surprise cards">🎁${o.cards.length}</span>` : ''}
      ${S.longest === i ? '<span class="badge">🛤️+2</span>' : ''}${S.army === i ? '<span class="badge">🛡️+2</span>' : ''}</div></div>`;
  });
  h += `</div><div class="soft" style="text-align:center;font-size:14px;margin-top:4px">First to ${S.target} ⭐ wins</div></div>`;

  // what's happening
  h += '<div class="box">';
  h += '<div class="srow">';
  if (S.dice) h += `<div class="dice"><div class="die${rolling ? ' roll' : ''}">${S.dice[0]}</div><div class="die${rolling ? ' roll' : ''}">${S.dice[1]}</div></div>`;
  h += `<div class="prompt">${statusText()}</div></div>`;
  if (me) {
    if (S.phase === 'roll') h += `<div class="acts" style="margin-top:6px"><button class="act go wide" data-a="roll"><span class="e">🎲</span>Roll</button></div>`;
    if (S.phase === 'roads') h += `<div class="acts" style="margin-top:6px"><button class="act gray wide" data-a="skipRoads" style="background:#4f6d80;box-shadow:0 5px 0 #2f4554">Skip</button></div>`;
    if (pick) h += `<div class="acts" style="margin-top:6px"><button class="act green" data-a="ok" style="grid-column:span 2"><span class="e">✅</span>Build here</button><button class="act" data-a="unpick"><span class="e">✖️</span>No</button></div>`;
  }
  h += '</div>';

  // building and trading
  if (me && S.phase === 'main') {
    const can = (k) => IB.has(pl.hand, COST[k]);
    const dis = {
      road: !can('road') || !pl.left.road || !IB.roadSpots(S, p).length,
      house: !can('house') || !pl.left.house || !IB.houseSpots(S, p).length,
      castle: !can('castle') || !pl.left.castle || !IB.castleSpots(S, p).length,
      card: !can('card') || !S.deck.length,
    };
    h += '<div class="box"><div class="acts">';
    h += `<button class="act${mode === 'road' ? ' on' : ''}" data-a="mode" data-m="road" ${dis.road ? 'disabled' : ''}><span class="e">🛤️</span>Road<small>${costHTML(COST.road)}</small></button>`;
    h += `<button class="act${mode === 'house' ? ' on' : ''}" data-a="mode" data-m="house" ${dis.house ? 'disabled' : ''}><span class="e">🏠</span>House<small>${costHTML(COST.house)}</small></button>`;
    h += `<button class="act${mode === 'castle' ? ' on' : ''}" data-a="mode" data-m="castle" ${dis.castle ? 'disabled' : ''}><span class="e">🏰</span>Castle<small>${costHTML(COST.castle)}</small></button>`;
    h += `<button class="act" data-a="buy" ${dis.card ? 'disabled' : ''}><span class="e">🎁</span>Surprise<small>${costHTML(COST.card)}</small></button>`;
    h += `<button class="act" data-a="trade" ${IB.count(pl.hand) ? '' : 'disabled'}><span class="e">🔄</span>Trade</button>`;
    h += `<button class="act green" data-a="end"><span class="e">✅</span>Done</button>`;
    h += '</div></div>';
  }
  // cards in hand
  if (v != null) {
    const hand = S.players[v].hand;
    h += `<div class="box"><h3><span>${humans().length > 1 ? nm(v) + '’s' : 'Your'} cards (${IB.count(hand)})</span></h3><div class="hand">`;
    for (const r of RES) h += `<div class="card${hand[r] ? '' : ' zero'}${flash && flash[r] ? ' plus' : ''}"><span class="e">${RES_EMOJI[r]}</span><b>${hand[r]}</b></div>`;
    h += '</div>';
    const cards = S.players[v].cards;
    if (cards.length) {
      h += '<div class="lbl">🎁 Surprise cards</div><div class="devs">';
      const groups = {};
      for (const c of cards) { const k = c.t + (c.r < S.round || c.t === 'star' ? '' : '.new'); groups[k] = (groups[k] || 0) + 1; }
      for (const [k, n] of Object.entries(groups)) {
        const [t, nw] = k.split('.'), C = CARDS[t];
        const can = me && v === p && !nw && t !== 'star' && !S.playedCard && (S.phase === 'main' || (S.phase === 'roll' && t === 'ranger'));
        h += `<button class="dev${nw ? ' new' : ''}" data-a="card" data-c="${t}" ${can || t === 'star' || nw ? '' : 'disabled'}><span class="e">${C.emoji}</span>${C.name}${n > 1 ? ' ×' + n : ''}${nw ? ' (new)' : ''}</button>`;
      }
      h += '</div>';
    }
    h += '</div>';
  }

  // the story so far
  h += '<div class="box"><h3>📜 What happened</h3><div class="log">' + S.log.slice(-6).reverse().map((l) => `<div>${esc(l)}</div>`).join('') + '</div></div>';
  return h;
}
$('side').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-a]');
  if (!b || b.disabled || !S || cover) return;
  const a = b.dataset.a;
  if (a === 'roll') return act({ type: 'roll' });
  if (a === 'skipRoads') return act({ type: 'skipRoads' });
  if (a === 'ok') return confirmPick();
  if (a === 'unpick') { pick = null; return render(); }
  if (a === 'mode') { mode = mode === b.dataset.m ? null : b.dataset.m; pick = null; return render(); }
  if (a === 'buy') { mode = null; return act({ type: 'buyCard' }); }
  if (a === 'end') { mode = null; pick = null; return act({ type: 'end' }); }
  if (a === 'trade') { mode = null; pick = null; Object.assign(T, { bg: null, give: IB.zero(), get: IB.zero(), answers: null }); ui = 'trade'; return render(); }
  if (a === 'card') { T.card = b.dataset.c; T.picks = []; ui = 'card'; return render(); }
});

// ════════════ pop-ups ════════════
function resPicker(attr, opts) {
  return '<div class="pickrow">' + RES.map((r) => {
    const o = opts(r);
    return `<button class="pk${o.on ? ' on' : ''}" data-${attr}="${r}" ${o.dis ? 'disabled' : ''}><span class="e">${RES_EMOJI[r]}</span>${o.label != null ? o.label : ''}${o.small ? `<small>${o.small}</small>` : ''}</button>`;
  }).join('') + '</div>';
}
function modalHTML() {
  switch (ui) {
    case 'menu': {
      const saved = S && S.phase !== 'over' ? S : loadSave();
      let h = `<div style="font-size:72px">🏝️</div><h2 class="title">Island Builders</h2><p class="soft">Build roads, houses and castles. Trade and grow your island!</p><div class="menugrid">`;
      if (saved) h += `<button class="big green" data-m="continue">▶️ Keep playing<small>Round ${saved.round || 1} · ${saved.players.map((p) => esc(p.name)).join(', ')}</small></button>`;
      h += `<button class="big go" data-m="newgame"${saved ? '' : ' style="grid-column:span 2"'}>🆕 New game<small>2–4 players</small></button></div>`;
      h += `<div class="row"><button class="btn small gray" data-m="help">❓ How to play</button><a class="btn small gray" href="../">🏠 All games</a></div>`;
      return h;
    }
    case 'setup': {
      let h = '<h2>🆕 New island</h2>';
      h += `<div class="opt"><span class="ol">👥 Players</span>${[2, 3, 4].map((n) => `<button class="chip${OPTS.n === n ? ' on' : ''}" data-n="${n}">${n}</button>`).join('')}</div>`;
      for (let i = 0; i < OPTS.n; i++) {
        const s = OPTS.seats[i];
        h += `<div class="seat"><div class="face" style="background:${IB.COLORS[i]}">${s.kind === 'human' ? '😀' : '🤖'}</div>
          <input class="txt" data-name="${i}" value="${esc(s.name)}" maxlength="14" aria-label="Name">
          <button class="chip${s.kind === 'human' ? ' on' : ''}" data-kind="${i}" data-k="human">😀 Person</button>
          <button class="chip${s.kind === 'bot' ? ' on' : ''}" data-kind="${i}" data-k="bot">🤖 Computer</button>
          ${s.kind === 'bot' ? `<button class="chip${s.level === 'easy' ? ' on' : ''}" data-lvl="${i}" data-l="easy">🐣 Easy</button><button class="chip${s.level === 'smart' ? ' on' : ''}" data-lvl="${i}" data-l="smart">🦉 Smart</button>` : ''}</div>`;
      }
      h += `<div class="opt"><span class="ol">⭐ Points to win</span>${[8, 10, 12].map((n) => `<button class="chip${OPTS.target === n ? ' on' : ''}" data-t="${n}">${n}${n === 8 ? ' (quick)' : ''}</button>`).join('')}</div>`;
      h += `<div class="opt"><span class="ol">🦝 Friendly raccoon</span><button class="chip${OPTS.friendly ? ' on' : ''}" data-f="1">On</button><button class="chip${OPTS.friendly ? '' : ' on'}" data-f="0">Off</button>
        <span class="soft" style="font-size:15px">On: the raccoon leaves players with 2 ⭐ or less alone.</span></div>`;
      h += `<div class="row"><button class="btn gray" data-m="menu">⬅️ Back</button><button class="btn go" data-m="start">🏝️ Start!</button></div>`;
      return h;
    }
    case 'confirmNew': return `<h2>Start a new island?</h2><p>The game you’re playing now will be lost.</p><div class="row"><button class="btn gray" data-m="menu">⬅️ No, go back</button><button class="btn red" data-m="setupForce">🆕 Yes, new game</button></div>`;
    case 'gameMenu': return `<h2>☰ Menu</h2><p class="soft">Your game is saved. You can keep playing later.</p><div class="menugrid">
      <button class="big green" data-m="close">▶️ Keep playing</button><button class="big" data-m="menu">🏝️ Start screen</button></div>
      <div class="row"><button class="btn small gray" data-m="help">❓ How to play</button><a class="btn small gray" href="../">🏠 All games</a></div>`;
    case 'cover': return `<div class="cover">📱</div><h2>Pass to ${nm(cover)}!</h2><p class="soft">${S.phase === 'discard' ? 'Too many cards: time to give some back.' : 'It’s your turn.'}</p>
      <div class="row"><button class="btn go" data-m="uncover" style="background:${S.players[cover].color}">😀 I’m ${nm(cover)}. Go!</button></div>`;
    case 'discard': {
      const p = T.dp, need = S.discard[p], hand = S.players[p].hand, got = IB.count(T.discard);
      let h = `<h2>🦝 Give back ${need} cards</h2><p>${nm(p)}, you have more than 7 cards. Tap the cards to give back.</p>`;
      h += resPicker('dc', (r) => ({ dis: hand[r] - T.discard[r] <= 0 || got >= need, label: hand[r] - T.discard[r] }));
      h += `<div class="lbl">Giving back: ${got} / ${need}</div>` + resPicker('du', (r) => ({ dis: !T.discard[r], label: T.discard[r] }));
      h += `<div class="row"><button class="btn green" data-m="discardOk" ${got === need ? '' : 'disabled'}>✅ Give back</button></div>`;
      return h;
    }
    case 'steal': {
      const vs = IB.victims(S, S.robber);
      return `<h2>🦝 Take a card from…</h2><div class="answers">${vs.map((v) => `<button class="btn" data-steal="${v}" style="background:${S.players[v].color}">${face(v)} ${nm(v)} · 🃏${IB.count(S.players[v].hand)}</button>`).join('')}</div>`;
    }
    case 'card': {
      const C = CARDS[T.card];
      let h = `<div style="font-size:64px">${C.emoji}</div><h2>${C.name}</h2><p>${C.text}</p>`;
      const pl = S.players[S.turn], playable = pl.cards.some((c) => c.t === T.card && c.r < S.round) && !S.playedCard && T.card !== 'star' && isHuman(S.turn) && viewerNow() === S.turn;
      if (!playable) {
        const why = T.card === 'star' ? 'It already counts for you. Shh, it’s a secret!' : pl.cards.some((c) => c.t === T.card && c.r < S.round) ? 'You can only play one surprise card each turn.' : 'New cards can be played from your next turn.';
        return h + `<p class="soft">${why}</p><div class="row"><button class="btn" data-m="close">👍 OK</button></div>`;
      }
      if (T.card === 'plenty') {
        h += `<p class="lbl">Pick 2 cards (${T.picks.length}/2)</p>` + resPicker('pp', (r) => ({ dis: T.picks.length >= 2 || S.bank[r] - T.picks.filter((x) => x === r).length <= 0, label: T.picks.filter((x) => x === r).length || '' }));
        if (T.picks.length) h += `<p>${T.picks.map((r) => RES_EMOJI[r]).join(' ')} <button class="link chip" data-m="ppClear">↩️</button></p>`;
      }
      if (T.card === 'grab') h += '<p class="lbl">Pick one kind</p>' + resPicker('gp', (r) => ({ on: T.picks[0] === r }));
      const ready = T.card === 'plenty' ? T.picks.length === 2 : T.card === 'grab' ? T.picks.length === 1 : true;
      h += `<div class="row"><button class="btn gray" data-m="close">⬅️ Not now</button><button class="btn go" data-m="playCard" ${ready ? '' : 'disabled'}>${C.emoji} Play it!</button></div>`;
      return h;
    }
    case 'trade': return tradeHTML();
    case 'over': {
      const w = S.winner;
      const rows = S.players.map((o, i) => {
        const b = Object.values(S.houses).filter((x) => x.p === i);
        return { i, pts: IB.points(S, i), houses: b.filter((x) => !x.castle).length, castles: b.filter((x) => x.castle).length, stars: o.cards.filter((c) => c.t === 'star').length };
      }).sort((a, b) => b.pts - a.pts);
      let h = `<div style="font-size:72px">🏆</div><h2>${nm(w)} wins!</h2><table class="score"><tr><th></th><th>⭐</th><th>🏠</th><th>🏰</th><th>🛤️</th><th>🛡️</th><th>🌟</th></tr>`;
      for (const r of rows) h += `<tr><td style="text-align:left;font-weight:800">${face(r.i)} ${nm(r.i)}</td><td><b>${r.pts}</b></td><td>${r.houses}</td><td>${r.castles}</td><td>${S.longest === r.i ? '+2' : ''}</td><td>${S.army === r.i ? '+2' : ''}</td><td>${r.stars || ''}</td></tr>`;
      h += `</table><div class="row"><button class="btn gray" data-m="close">🗺️ See island</button><button class="btn go" data-m="again">🔁 Play again</button><button class="btn" data-m="setupForce">🆕 New players</button></div>`;
      return h;
    }
    case 'help': return helpHTML();
  }
  return '';
}
function tradeHTML() {
  const p = S.turn, pl = S.players[p];
  let h = '<h2>🔄 Trade</h2>';
  // with the bank
  h += '<div class="tsec"><h3>🏦 With the bank</h3><div class="lbl">Give</div>';
  h += resPicker('bg', (r) => { const n = IB.rate(S, p, r); return { on: T.bg === r, dis: pl.hand[r] < n, label: n + '×', small: n < 4 ? '⛵' : '' }; });
  h += '<div class="lbl">Get 1</div>' + resPicker('bget', (r) => ({ dis: !T.bg || r === T.bg || S.bank[r] < 1 }));
  h += '</div>';
  // with players
  const others = S.players.map((_, i) => i).filter((i) => i !== p);
  h += '<div class="tsec"><h3>🤝 With players</h3><div class="lbl">I give</div>';
  h += resPicker('tg', (r) => ({ dis: pl.hand[r] - T.give[r] <= 0, label: T.give[r] || '', on: T.give[r] > 0 }));
  h += '<div class="lbl">I want</div>' + resPicker('tw', (r) => ({ label: T.get[r] || '', on: T.get[r] > 0 }));
  const ready = IB.count(T.give) && IB.count(T.get);
  h += `<div class="row"><button class="btn small gray" data-m="tClear">↩️ Clear</button><button class="btn go" data-m="ask" ${ready ? '' : 'disabled'}>🙋 Ask everyone</button></div>`;
  if (T.answers) {
    h += '<div class="answers">';
    for (const o of others) {
      const ans = T.answers[o], who = `${face(o)} ${nm(o)}`;
      if (ans === 'human') h += `<button class="btn" data-ask="${o}" style="background:${S.players[o].color}">🙋 Ask ${nm(o)}</button>`;
      else if (ans === 'yes') h += `<button class="btn green" data-deal="${o}">✅ ${who} says yes! Trade</button>`;
      else if (ans === 'cant') h += `<div class="soft">${who} doesn’t have those cards.</div>`;
      else h += `<div class="soft">❌ ${who} says no thanks.</div>`;
    }
    h += '</div>';
  }
  h += '</div>';
  if (T.asking != null) {
    const o = T.asking;
    h = `<h2>🤝 ${nm(o)}, want to trade?</h2><p>${nm(p)} gives you <b style="font-size:26px">${IB.fmt(T.give)}</b></p><p>You give <b style="font-size:26px">${IB.fmt(T.get)}</b></p>
      <div class="row"><button class="btn red" data-m="askNo">❌ No</button><button class="btn green" data-m="askYes">✅ Yes!</button></div>`;
    return h;
  }
  h += '<div class="row"><button class="btn" data-m="close">✅ Done trading</button></div>';
  return h;
}
function helpHTML() {
  return `<div class="help"><h2 style="text-align:center">❓ How to play</h2>
  <p>🏝️ Build on the island. Every <b>house</b> is worth 1 ⭐ and every <b>castle</b> is worth 2 ⭐. The first to <b>${S ? S.target : 10} ⭐</b> wins!</p>
  <h3>1. Start</h3><p>Everyone puts down 2 houses, each with a road. Your second house gives you your first cards.</p>
  <h3>2. Roll 🎲</h3><p>Each tile has a number. When the dice show that number, every house touching the tile gets its card (castles get 2).</p>
  <p>🌲 Forest → Wood · 🧱 Clay hills → Brick · 🌾 Farm → Wheat · 🐑 Meadow → Wool · ⛰️ Mountain → Stone. 🌵 The desert gives nothing.</p>
  <p>Big numbers in <b style="color:#ff8fab">red</b> (6 and 8) come up the most. More dots = more often.</p>
  <h3>3. Build 🔨</h3><div class="costs">
    <b>🛤️ Road</b><span>${costHTML(COST.road)}</span>
    <b>🏠 House</b><span>${costHTML(COST.house)} · on your road, never right next to another house</span>
    <b>🏰 Castle</b><span>${costHTML(COST.castle)} · turns a house into a castle</span>
    <b>🎁 Surprise</b><span>${costHTML(COST.card)}</span></div>
  <h3>🎁 Surprise cards</h3><p>${Object.values(CARDS).map((c) => `${c.emoji} <b>${c.name}</b>: ${c.text}`).join('<br>')}</p>
  <h3>🔄 Trade</h3><p>Trade 4 of the same card to the bank for 1 you want. Houses on a harbor ⛵ trade cheaper: 3:1, or 2:1 for that card. You can also trade with the other players.</p>
  <h3>🦝 The raccoon</h3><p>Roll a 7 and the raccoon wakes up! Anyone with more than 7 cards gives half back. Then move the raccoon to a tile: it stops that tile giving cards, and you take a card from someone who lives there.</p>
  <h3>⭐ Bonus points</h3><p>🛤️ <b>Longest Road</b> (5 or more in a row): +2 ⭐. 🛡️ <b>Biggest Ranger Team</b> (3 or more Rangers played): +2 ⭐.</p>
  <div class="row"><button class="btn" data-m="helpBack">👍 Got it</button></div></div>`;
}
let prevUI = null;

$('modal').addEventListener('input', (ev) => {
  const i = ev.target.dataset.name;
  if (i != null) { OPTS.seats[i].name = ev.target.value; saveOpts(); }
});
$('modal').addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.m) return menuAction(d.m);
  if (d.n) { OPTS.n = Number(d.n); saveOpts(); return render(); }
  if (d.kind) {
    const s = OPTS.seats[d.kind]; s.kind = d.k;
    if (d.k === 'bot' && (!s.name || s.name === 'You' || /^Player/.test(s.name))) s.name = BOT_NAMES[d.kind];
    if (d.k === 'human' && BOT_NAMES.includes(s.name)) s.name = 'Player ' + (Number(d.kind) + 1);
    saveOpts(); return render();
  }
  if (d.lvl) { OPTS.seats[d.lvl].level = d.l; saveOpts(); return render(); }
  if (d.t) { OPTS.target = Number(d.t); saveOpts(); return render(); }
  if (d.f) { OPTS.friendly = d.f === '1'; saveOpts(); return render(); }
  if (d.dc) { T.discard[d.dc]++; return render(); }
  if (d.du) { T.discard[d.du]--; return render(); }
  if (d.steal) { ui = null; return act({ type: 'steal', target: Number(d.steal) }); }
  if (d.pp) { T.picks.push(d.pp); return render(); }
  if (d.gp) { T.picks = [d.gp]; return render(); }
  if (d.bg) { T.bg = T.bg === d.bg ? null : d.bg; return render(); }
  if (d.bget) {
    const before = S.players.map((pl) => ({ ...pl.hand }));
    const r = IB.apply(S, { type: 'bank', give: T.bg, get: d.bget });
    if (!r.ok) toast('🙈 ' + esc(r.err)); else { toast(`🏦 Traded for ${RES_EMOJI[d.bget]}!`); flash = { [d.bget]: 1 }; save(); }
    T.bg = null; void before; return render();
  }
  if (d.tg) { T.give[d.tg]++; T.answers = null; return render(); }
  if (d.tw) { T.get[d.tw]++; T.answers = null; return render(); }
  if (d.ask) { T.asking = Number(d.ask); return render(); }
  if (d.deal) return doDeal(Number(d.deal));
});
function doDeal(o) {
  const r = IB.apply(S, { type: 'trade', to: o, give: T.give, get: T.get });
  if (!r.ok) { toast('🙈 ' + esc(r.err)); return render(); }
  toast(`🤝 Traded with ${nm(o)}!`);
  flash = { ...T.get };
  save();
  Object.assign(T, { give: IB.zero(), get: IB.zero(), answers: null, asking: null });
  render();
}
function menuAction(m) {
  switch (m) {
    case 'continue': if (!S) S = loadSave(); ui = null; viewer = null; cover = null; return next();
    case 'newgame': ui = S && S.phase !== 'over' || loadSave() ? 'confirmNew' : 'setup'; return render();
    case 'setupForce': ui = 'setup'; return render();
    case 'menu': clearTimeout(botTimer); ui = 'menu'; return render();
    case 'help': prevUI = ui; ui = 'help'; return render();
    case 'close': ui = null; T.asking = null; return S && S.phase === 'over' ? render() : next();
    case 'start': return startGame(OPTS.seats.slice(0, OPTS.n));
    case 'again': return startGame(S.players.map((p) => ({ name: p.name, kind: p.kind, level: p.level })));
    case 'uncover': viewer = cover; cover = null; ui = null; return next();
    case 'discardOk': {
      const r = IB.apply(S, { type: 'discard', p: T.dp, cards: T.discard });
      if (!r.ok) { toast('🙈 ' + esc(r.err)); return render(); }
      ui = null; save(); return next();
    }
    case 'helpBack': ui = prevUI === 'help' ? null : prevUI; prevUI = null; return ui ? render() : next();
    case 'ppClear': T.picks = []; return render();
    case 'playCard': {
      ui = null;
      const a = { type: 'play', card: T.card };
      if (T.card === 'plenty') { a.res = T.picks[0]; a.res2 = T.picks[1]; }
      if (T.card === 'grab') a.res = T.picks[0];
      return act(a);
    }
    case 'tClear': Object.assign(T, { give: IB.zero(), get: IB.zero(), answers: null }); return render();
    case 'ask': {
      const p = S.turn;
      T.answers = {};
      S.players.forEach((o, i) => {
        if (i === p) return;
        if (!IB.has(o.hand, T.get)) T.answers[i] = 'cant';
        else if (isHuman(i)) T.answers[i] = 'human';
        else T.answers[i] = IB.botAccepts(S, i, p, T.give, T.get) ? 'yes' : 'no';
      });
      return render();
    }
    case 'askYes': { const o = T.asking; T.asking = null; return doDeal(o); }
    case 'askNo': T.answers[T.asking] = 'no'; T.asking = null; return render();
  }
}
function startGame(seats) {
  clearTimeout(botTimer);
  const players = seats.map((s, i) => ({ name: (s.name || '').trim() || (s.kind === 'bot' ? BOT_NAMES[i] : 'Player ' + (i + 1)), kind: s.kind, level: s.level, color: IB.COLORS[i] }));
  // nicer when the people go first
  S = IB.newGame({ players, target: OPTS.target, friendly: OPTS.friendly });
  mode = null; pick = null; viewer = null; cover = null; flash = null; ui = null;
  save(); next();
}

$('menuBtn').onclick = () => { if (!S) { ui = 'menu'; } else ui = ui === 'gameMenu' ? null : 'gameMenu'; render(); };
$('helpBtn').onclick = () => { prevUI = ui; ui = 'help'; render(); };

// ════════════ drawing everything ════════════
function layout() {
  const m = $('main'), port = innerWidth < innerHeight * 1.05 || innerWidth < 760;
  m.classList.toggle('port', port);
}
function render() {
  layout();
  const ov = $('overlay');
  if (S) {
    boardSVG();
    $('side').innerHTML = sideHTML();
    const st = $('status'); st.innerHTML = statusText(); st.classList.toggle('mine', isHuman(S.turn) && S.phase !== 'over');
  } else { $('board').innerHTML = ''; $('side').innerHTML = ''; $('status').textContent = ''; }
  flash = null;
  if (ui) {
    $('modal').innerHTML = modalHTML();
    ov.classList.add('show');
    ov.classList.toggle('solid', ui === 'menu' || ui === 'cover' || ui === 'discard' && humans().length > 1 || ui === 'setup' || ui === 'confirmNew' && !S);
  } else ov.classList.remove('show');
}
addEventListener('resize', () => render());

// start: show the start screen, with the saved game ready to continue
S = loadSave();
ui = 'menu';
render();
})();
