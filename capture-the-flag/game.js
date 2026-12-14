// Capture the Flag: screen, controls, computer turns and online play. The rules live in engine.js (window.CTF).
// Ways to play: against the computer, two people passing one iPad, online with a room code (the host's
// browser runs the game and the others connect over PeerJS, like Yaniv), and Team Battle for 4 on two boards.
import { NetHost, NetClient, createPeer, randomCode, hostPeerId } from './net.js';
// Camera and microphone: Pinochle's peer-to-peer Media class, the same as Yaniv, Casino and the others.
import { Media } from '../pinochle/js/media.js';

const C = window.CTF;
const KEY = 'captureFlag.v1', NAME_KEY = 'captureFlag.name', OPTS_KEY = 'captureFlag.opts';
const $ = (id) => document.getElementById(id);
const BOTS = ['Robo', 'Bolt', 'Pixel', 'Gizmo'];
const TEAM = ['Red', 'Blue'], TEAM_DOT = ['🔴', '🔵'];
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }

const opts = Object.assign({ players: 2, vs: 'bot', size: 'classic', level: 'smart' }, loadJSON(OPTS_KEY) || {});
if (opts.vs !== 'bot' && opts.vs !== 'online') opts.vs = 'bot';
delete opts.teamSize;
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '' };

// The game on this device.
//   role 'local': everything runs here (against computers, or people passing the iPad)
//   role 'host': runs here and is sent to the other devices; role 'client': the host's copy, with secrets hidden
let G = null;
let ui = 'menu';         // pop-up on top: 'menu' | 'online' | 'lobby' | 'help' | 'over' | 'confirmNew' | 'confirmQuit' | null
let uiBack = null;
const NET = { mode: 'off', peer: null, net: null, code: '', lobby: null, mySeat: 0, busy: false, msg: '', media: null, people: [], av: {} };
const online = () => NET.mode !== 'off';

// ------------------------------------------------------------------ helpers about the current game
const st = () => (G && G.role !== 'client' ? G.st : null);
function view() {
  if (!G) return null;
  if (G.role === 'client') return G.view;
  return C.viewFor(G.st, G.me);
}
const nameOf = (v, s) => (v.seats[s] ? v.seats[s].name : '?');
const colorOf = (v, s) => (C.teamOf(v, s) === 0 ? 'red' : 'blue');
const teamName = (t) => TEAM_DOT[t] + ' ' + TEAM[t];
function E(r) { const P = C.PIECES[r]; return P ? P.e : '❔'; }
function PN(r) { const P = C.PIECES[r]; return P ? P.e + ' ' + P.n : 'piece'; }

function save() {
  if (!G || G.role !== 'local') return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ st: G.st, me: G.me, local: G.local, draft: G.draft }));
  } catch (e) { /* storage full or private mode */ }
}
function saved() { const s = loadJSON(KEY); return s && s.st && s.st.phase !== 'over' && !s.pass && C.SIZES[s.st.size] ? s : null; }

let toastT = 0;
function toast(msg, ms = 2200) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}

// ------------------------------------------------------------------ starting games
function clearTimers() { if (G && G.timers) G.timers.forEach((t) => clearTimeout(t)); }

function newGame(seats, mode, size, extra = {}) {
  clearTimers();
  const s = C.newMatch({ mode, size, seats });
  G = Object.assign({ role: 'local', st: s, me: 0, local: [0], draft: {}, sel: null, pick: null, timers: [0, 0], shown: new Set() }, extra);
  for (const seat of G.local) G.draft[seat] = draftFrom(C.smartLayout(s.size));
  ui = null;
  changed();
}

function startOffline() {
  localStorage.setItem(OPTS_KEY, JSON.stringify(opts));
  const lvl = opts.level;
  if (opts.players === 4) {
    newGame([{ name: 'You', kind: 'human' }, { name: BOTS[1], kind: 'bot', level: lvl }, { name: BOTS[2], kind: 'bot', level: lvl }, { name: BOTS[0] + ' (partner)', kind: 'bot', level: lvl }], 'team', opts.size);
  } else {
    newGame([{ name: 'You', kind: 'human' }, { name: BOTS[0], kind: 'bot', level: lvl }], 'duel', opts.size);
  }
}

function resume(s) {
  clearTimers();
  G = { role: 'local', st: s.st, me: s.me, local: s.local, draft: s.draft || {}, sel: null, pick: null, timers: [0, 0], shown: new Set() };
  markShown();
  ui = null;
  changed();
}

// Don't replay old battle pop-ups after loading.
function markShown() { const v = view(); if (v) v.boards.forEach((B, b) => B.battle && G.shown.add(G.me + ':' + b + ':' + B.battle.n)); }

// Setup arrangement being edited: [{ id, r }] in layout order.
let draftN = 0;
function draftFrom(layout) { return layout.map((r) => ({ id: 'd' + (draftN++), r })); }

// ------------------------------------------------------------------ doing things
function doAct(seat, a) {
  if (!G) return;
  if (G.role === 'client') { NET.net.send({ t: 'act', a }); return; }
  let err = null;
  if (a.type === 'setup') err = C.placeArmy(G.st, seat, a.layout);
  else if (a.type === 'resign') C.resign(G.st, seat);
  else err = C.act(G.st, seat, a);
  if (err) { if (G.local.includes(seat)) toast(err); return err; }
  changed();
  return null;
}

function changed() {
  if (!G) return;
  save();
  if (G.role === 'host') broadcast();
  render();
  schedule();
}

// Computer players (on this device, or on the host for online games).
function schedule() {
  if (!G || G.role === 'client') return;
  const s = G.st;
  if (s.phase === 'setup') {
    const k = s.seats.findIndex((p) => p.kind === 'bot' && !p.ready);
    if (k >= 0) setTimeout(() => { if (G && G.st === s && !s.seats[k].ready) doAct(k, { type: 'setup', layout: C.smartLayout(s.size) }); }, 50);
    return;
  }
  if (s.phase !== 'play') return;
  s.boards.forEach((B, b) => {
    const seat = C.seatAt(b, B.turn);
    const p = s.seats[seat];
    if (p.kind !== 'bot' || B.stuck || G.timers[b]) return;
    const otherBot = s.seats[C.seatAt(b, 1 - B.turn)].kind === 'bot';
    // A board with only computers keeps pace with the other board, so it doesn't race ahead.
    if (s.mode === 'team' && otherBot) {
      const O = s.boards[1 - b];
      if (!O.stuck && B.ply > O.ply + 2) return;
    }
    const mine = b === C.boardOf(s, G.me);
    let delay = mine ? 900 + Math.random() * 700 : 1700 + Math.random() * 900;
    if (mine && B.battle) delay += 1200;
    G.timers[b] = setTimeout(() => {
      G.timers[b] = 0;
      if (!G || G.st !== s || s.phase !== 'play' || s.boards[b].turn !== B.turn) { schedule(); return; }
      const a = C.chooseAction(C.viewFor(s, seat), seat, p.level || 'smart');
      if (a) doAct(seat, a); else schedule();
    }, delay);
  });
}

// ------------------------------------------------------------------ drawing a board
function sizeBoard() {
  const main = $('main');
  const W = main.clientWidth - 20, H = main.clientHeight - 20;
  const port = W < H * 1.1;
  main.classList.toggle('port', port);
  let px = port ? Math.min(W, H * 0.7) : Math.min(H, W - 360);
  return Math.max(260, Math.floor(px));
}

// Shows board b of view v from `side`'s end (that side at the bottom).
function drawBoard(el, v, b, side, o = {}) {
  const S = C.SIZES[v.size], w = S.w, h = S.h, px = o.px, cs = px / w;
  el.style.width = el.style.height = px + 'px';
  el.style.setProperty('--cs', cs + 'px');
  if (el._key !== v.size + side) {
    el._key = v.size + side;
    el.innerHTML = `<div class="cells" style="grid-template-columns:repeat(${w},1fr);grid-template-rows:repeat(${h},1fr)"></div><div class="pieces"></div>`;
    el._pcs = new Map();
    const cells = el.firstChild;
    for (let d = 0; d < w * h; d++) {
      const i = side === 1 ? w * h - 1 - d : d;
      const c = document.createElement('div');
      c.dataset.i = i;
      cells.append(c);
    }
    if (o.onTap) cells.addEventListener('click', (e) => { const c = e.target.closest('.cell'); if (c) el._tap(Number(c.dataset.i)); });
  }
  el._tap = o.onTap || (() => {});
  const B = v.boards[b];
  const marks = o.marks || new Map();
  for (const c of el.firstChild.children) {
    const i = Number(c.dataset.i), r = Math.floor(i / w), cc = i % w;
    let cls = 'cell' + ((r + cc) % 2 ? ' dk' : '');
    if (C.isLake(v.size, i)) cls += ' lake';
    if (B.last && !o.noLast && (B.last.from === i)) cls += ' lastf';
    if (marks.has(i)) cls += ' ' + marks.get(i);
    c.className = cls;
  }
  // pieces
  const list = o.pieces || B.cells.map((p, i) => (p ? { key: p.id, p, i } : null)).filter(Boolean);
  const keep = new Set();
  const layer = el.lastChild;
  for (const { key, p, i } of list) {
    keep.add(key);
    let pe = el._pcs.get(key);
    const r = Math.floor(i / w), c = i % w;
    const dr = side === 1 ? h - 1 - r : r, dc = side === 1 ? w - 1 - c : c;
    const hid = p.r == null;
    const mineTeam = o.viewer != null && o.viewer >= 0 && C.teamOf(v, p.o) === C.teamOf(v, o.viewer);
    const sig = (hid ? 'h' : p.r) + '|' + colorOf(v, p.o) + '|' + (mineTeam && p.seen ? 'e' : '');
    if (!pe) {
      pe = document.createElement('div');
      if (o.pop !== false && el._pcs.size) pe.classList.add('pop');
      layer.append(pe); el._pcs.set(key, pe);
    }
    if (pe._sig !== sig) {
      pe._sig = sig;
      pe.innerHTML = hid ? '<span class="e">?</span>' : `<span class="e">${E(p.r)}</span>` + (typeof p.r === 'number' ? `<span class="n">${p.r}</span>` : '') + (mineTeam && p.seen ? '<span class="eye">👁</span>' : '');
    }
    pe.className = 'pc ' + colorOf(v, p.o) + (hid ? ' hid' : '') + (o.sel === key ? ' sel' : '') + (o.pick === key ? ' pick' : '') + (pe.classList.contains('pop') && !pe._done ? ' pop' : '');
    pe._done = true;
    pe.style.transform = `translate(${dc * cs}px,${dr * cs}px)`;
  }
  for (const [key, pe] of el._pcs) {
    if (keep.has(key)) continue;
    el._pcs.delete(key);
    pe.classList.add('gone');
    setTimeout(() => pe.remove(), 320);
  }
}

function pieceTile(r, color, extra = '') {
  const hid = r == null;
  return `<div class="pc ${color}${hid ? ' hid' : ''}" ${extra}>` + (hid ? '<span class="e">?</span>' : `<span class="e">${E(r)}</span>` + (typeof r === 'number' ? `<span class="n">${r}</span>` : '')) + '</div>';
}

// ------------------------------------------------------------------ main render
function render() { renderMain(); renderMedia(); }
function renderMain() {
  renderModal();
  const v = view();
  const board = $('board');
  if (!G || !v) { $('status').textContent = ''; $('side').innerHTML = ''; board.style.visibility = 'hidden'; return; }
  board.style.visibility = 'visible';
  $('roomTag').textContent = NET.code && G.role !== 'local' ? '🌐 ' + NET.code : '';
  const me = G.me, b = C.boardOf(v, me), side = C.sideOf(me), B = v.boards[b];
  const px = sizeBoard();
  const myReady = v.seats[me].ready;

  // status line
  const stt = $('status');
  let txt = '', mine = false;
  const res = v.reserves[me] || [];
  if (v.phase === 'setup') txt = myReady ? 'Waiting for the others to hide their armies…' : 'Hide your army! 🫣';
  else if (v.phase === 'over') txt = overText(v);
  else if (B.turn === side) {
    mine = true;
    const left = C.flagTurnsLeft(v, me);
    txt = left === 1 ? 'Put down your 🚩 flag now!' : left ? `Your turn! Put your 🚩 down within ${left} turns` : 'Your turn!';
  }
  else if (B.stuck) txt = "Nobody can move here. Wait for your partner!";
  else { const o = C.seatAt(b, B.turn); txt = (v.seats[o].kind === 'bot' ? '🤖 ' : '') + nameOf(v, o) + (v.seats[o].kind === 'bot' ? ' is thinking…' : "'s turn"); }
  stt.textContent = txt; stt.classList.toggle('mine', mine);

  // board
  const marks = new Map();
  let pieces = null, sel = null, pick = null;
  if (v.phase === 'setup' && !myReady && G.draft[me]) {
    const S = C.SIZES[v.size];
    pieces = G.draft[me].map((d, k) => ({ key: d.id, p: { r: d.r, o: me }, i: C.cellFor(v.size, side, Math.floor(k / S.w), k % S.w) }));
    B.cells.forEach((p, i) => { if (p && p.o !== me) pieces.push({ key: p.id, p, i }); });
    for (const x of pieces) if (x.p.o === me) marks.set(x.i, 'zone');
    pick = G.pick != null ? G.draft[me][G.pick].id : null;
  } else if (v.phase === 'play' && B.turn === side) {
    if (G.sel && G.sel.cell != null) {
      const p = B.cells[G.sel.cell];
      if (p && p.o === me) { sel = p.id; for (const m of C.pieceMoves(v, b, G.sel.cell)) marks.set(m.to, m.atk ? 'hit' : 'dot'); }
    } else if (G.sel && G.sel.pid != null) {
      for (const i of C.dropSquares(v, me, groupOf(res, G.sel.pid) === 'F')) marks.set(i, 'drop');
    }
  }
  if (B.last && v.phase === 'play' && B.last.to != null) marks.set(B.last.to, (marks.get(B.last.to) || '') + ' lastf');
  drawBoard(board, v, b, side, { px, marks, pieces, sel, pick, viewer: me, onTap: tapCell });

  renderSide(v, px);
  showBattle(v);
}

function overText(v) {
  if (v.winner === -1) return "It's a draw!";
  const myTeam = C.teamOf(v, G.me);
  return v.winner === myTeam ? 'You win! 🎉' : teamName(v.winner) + ' wins!';
}

function renderSide(v, px) {
  const me = G.me, b = C.boardOf(v, me), side = C.sideOf(me), B = v.boards[b];
  const enemy = C.seatAt(b, 1 - side);
  let h = '';
  if (v.phase === 'setup' && !v.seats[me].ready) {
    h += `<div class="box"><h3>🫣 Hide your army</h3>
      <p class="tip">Tap two of your pieces to swap them. Hide your 🚩 flag and guard it with 💣 bombs!</p>
      <div class="btns" style="margin-top:10px"><button class="btn small" id="mixBtn">🎲 Mix up</button><button class="btn small" id="smartBtn">🧠 Smart</button></div>
      <div class="btns" style="margin-top:10px"><button class="btn green" id="readyBtn">✅ Ready!</button></div></div>`;
    h += `<div class="box"><h3>${v.size === 'quick' ? '⚡ 8×8 army: fewer pieces (⬇️)' : '🏰 10×10 army'}</h3>${armyTable(v.size === 'quick' ? 'q' : 'c')}</div>`;
  } else if (v.phase === 'setup') {
    h += `<div class="box"><h3>Getting ready</h3>` + v.seats.map((p, s) => `<div class="plr"><span class="dot ${colorOf(v, s)}"></span>${esc(p.name)} <small>${p.ready ? '✅ ready' : '…hiding'}</small></div>`).join('') + '</div>';
  }
  if (v.mode === 'team') {
    const f = v.flags || [0, 0];
    h += `<div class="box"><div class="flags"><span class="t red">🔴 ${'🚩'.repeat(f[0]) || '—'}</span><span class="t blue">🔵 ${'🚩'.repeat(f[1]) || '—'}</span></div>
      <p class="tip" style="text-align:center">Get all 4 flags to win! You're on ${teamName(C.teamOf(v, me))} with ${esc(nameOf(v, C.partnerOf(me)))}.</p></div>`;
  }
  // players on my board (online Team Battle lists everyone, so all the cameras have a spot)
  const shown = v.mode === 'team' && G.role !== 'local' ? [enemy, me, ...[0, 1, 2, 3].filter((s) => s !== enemy && s !== me)] : [enemy, me];
  const players = '<div class="box">' + shown.map((s) => `<div class="plr${v.phase === 'play' && v.boards[C.boardOf(v, s)].turn === C.sideOf(s) ? ' turn' : ''}"><span class="dot ${colorOf(v, s)}"></span>${G.role !== 'local' ? `<span class="pav" data-vid="${s}">${v.seats[s].kind === 'bot' ? '🤖' : '🙂'}</span>` : (v.seats[s].kind === 'bot' ? '🤖 ' : '')}${esc(nameOf(v, s))}${s === me ? ' <small>(you)</small>' : ''}${v.seats[s].away ? ' <small>📴 away</small>' : ''}${mediaTags(personAt(s))}</div>`).join('') + '</div>';
  // online, the players (and their cameras) go at the top so they're always in view
  h = G.role !== 'local' ? players + h : h + players;
  if (v.mode === 'team' && v.phase !== 'setup') {
    const res = v.reserves[me] || [];
    const myTurn = v.phase === 'play' && B.turn === side;
    h += `<div class="box"><h3>🎁 Your extra pieces${res.length ? '' : ''}</h3>`;
    if (!res.length) h += '<p class="tip">When your partner knocks out an enemy, you get it here. Tap it, then tap a glowing square to drop it.</p>';
    else {
      const groups = groupRes(res);
      h += '<div class="tray">' + groups.map((g) => pieceTile(g.r, colorOf(v, me), `data-pid="${g.id}" style="${G.sel && G.sel.pid != null && groupOf(res, G.sel.pid) === g.r ? 'box-shadow:0 0 0 4px var(--gold),0 0 14px var(--gold)' : ''}"`).replace('</div>', (g.n > 1 ? `<span class="cnt">${g.n}</span>` : '') + '</div>')).join('') + '</div>';
      if (myTurn) h += '<p class="tip">Tap a piece, then a glowing square in your home rows. That is your turn. The other team won\'t know what you dropped!</p>';
      const left = C.flagTurnsLeft(v, me);
      if (res.some((p) => p.r === 'F')) h += `<p class="tip" style="color:var(--gold);font-weight:800">${left === 1 ? '🚩 You must put your flag down this turn!' : left ? `🚩 You have no flag on your board: put this one down within ${left} turns.` : '🚩 This spare flag is safe in your hand while your own flag is on the board.'}</p>`;
    }
    h += '</div>';
    // partner's board
    const pt = C.partnerOf(me), pb = C.boardOf(v, pt), PB = v.boards[pb], pside = C.sideOf(pt);
    const pen = C.seatAt(pb, 1 - pside);
    const who = PB.turn === pside ? nameOf(v, pt) : nameOf(v, pen);
    h += `<div class="box"><div class="minihead"><span>🤝 ${esc(nameOf(v, pt))} vs ${esc(nameOf(v, pen))}</span><span class="soft">${v.phase === 'play' ? (PB.stuck ? 'stuck' : esc(who) + "'s turn") : ''}</span></div>
      <div class="board mini" id="miniBoard"></div>`;
    const er = v.reserves[pt] || [], ee = v.reserves[pen] || [];
    if (er.length || ee.length) h += `<div style="display:flex;gap:10px;margin-top:8px;font-size:14px;flex-wrap:wrap"><div>${esc(nameOf(v, pt))}: <div class="tray small">${groupRes(er).map((g) => pieceTile(g.r, colorOf(v, pt))).join('')}</div></div><div>${esc(nameOf(v, pen))}: ${ee.length ? `🤫 ${ee.length} secret piece${ee.length > 1 ? 's' : ''}` : '—'}</div></div>`;
    h += '</div>';
  }
  // enemy pieces left
  if (v.phase !== 'setup') {
    const cnt = (v.counts && v.counts[enemy]) || {};
    const army = C.SIZES[v.size].army;
    const secret = (v.surprise && v.surprise[enemy]) || 0, hand = (v.reserves[enemy] || []).length;
    h += `<div class="box"><h3>${TEAM_DOT[C.teamOf(v, enemy)]} Enemy pieces left</h3><div class="left">` +
      C.ORDER.filter((r) => army[r] || cnt[r]).map((r) => `<div class="${cnt[r] ? '' : 'zero'}"><span class="e">${E(r)}</span>${typeof r === 'number' ? r : ''}<span class="soft">×${cnt[r] || 0}</span></div>`).join('') + '</div>' +
      (v.mode === 'team' ? `<p class="tip">🤫 Secret dropped pieces on the board: <b>${secret}</b> · waiting in their hand: <b>${hand}</b></p>` : '') + '</div>';
  }
  if (v.mode === 'team' && v.events.length) {
    h += '<div class="box"><h3>📣 What happened</h3><div class="log">' + v.events.slice(-8).reverse().map((e) => `<div>${evText(v, e)}</div>`).join('') + '</div></div>';
  }
  const sideEl = $('side');
  const scroll = sideEl.scrollTop;
  sideEl.innerHTML = h;
  sideEl.scrollTop = scroll;
  if ($('mixBtn')) {
    $('mixBtn').onclick = () => { G.draft[me] = draftFrom(C.randomLayout(v.size)); G.pick = null; save(); render(); };
    $('smartBtn').onclick = () => { G.draft[me] = draftFrom(C.smartLayout(v.size)); G.pick = null; save(); render(); };
    $('readyBtn').onclick = () => { const layout = G.draft[me].map((d) => d.r); G.pick = null; $('main').scrollTop = 0; doAct(me, { type: 'setup', layout }); };
  }
  for (const el of sideEl.querySelectorAll('.tray .pc[data-pid]')) el.onclick = () => tapReserve(Number(el.dataset.pid));
  const mini = $('miniBoard');
  if (mini) {
    const pt = C.partnerOf(me);
    const mpx = Math.min(sideEl.clientWidth - 24, 320);
    drawBoard(mini, v, C.boardOf(v, pt), C.sideOf(pt), { px: Math.max(160, mpx), viewer: me, pop: false });
  }
}

// Both armies side by side, with the pieces the 8×8 board has fewer of marked.
function armyTable(highlight) {
  const A = C.SIZES.classic.army, Q = C.SIZES.quick.army;
  const rows = C.ORDER.map((r) => {
    const fewer = Q[r] < A[r];
    return `<tr${fewer ? ' class="fewer"' : ''}><td><span class="e">${E(r)}</span> ${C.PIECES[r].n}${typeof r === 'number' ? ' ' + r : ''}</td><td>${A[r]}</td><td>${Q[r]}${fewer ? ' ⬇️' : ''}</td></tr>`;
  }).join('');
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  return `<table class="army ${highlight || ''}"><tr><th>Piece</th><th>🏰 10×10</th><th>⚡ 8×8</th></tr>${rows}<tr><th>Total</th><th>${sum(A)}</th><th>${sum(Q)}</th></tr></table>`;
}

function groupRes(res) {
  const m = new Map();
  for (const p of res) { if (!m.has(p.r)) m.set(p.r, { r: p.r, id: p.id, n: 0 }); m.get(p.r).n++; }
  return C.ORDER.filter((r) => m.has(r)).map((r) => m.get(r));
}
function groupOf(res, pid) { const p = res.find((x) => x.id === pid); return p ? p.r : null; }

function evText(v, e) {
  const nm = (s) => `<b>${esc(nameOf(v, s))}</b>`;
  const own = (s) => (s === G.me ? '<b>Your</b>' : `<b>${esc(nameOf(v, s))}</b>'s`);
  if (e.k === 'drop') return `${nm(e.seat)} dropped ${e.r == null ? 'a secret piece 🤫' : e.r === 'F' ? 'the 🚩 flag' : PN(e.r)}`;
  if (e.k === 'pass') return `${nm(e.seat)} can't move`;
  if (e.k === 'battle') {
    let t;
    if (e.res === 'win') t = `${own(e.a.o)} ${E(e.a.r)} beat ${own(e.d.o).replace('<b>Your</b>', '<b>your</b>')} ${E(e.d.r)}`;
    else if (e.res === 'lose') t = `${own(e.d.o)} ${E(e.d.r)} stopped ${own(e.a.o).replace('<b>Your</b>', '<b>your</b>')} ${E(e.a.r)}`;
    else t = `${E(e.a.r)} and ${E(e.d.r)} knocked each other out`;
    const g = (e.give || []).filter((x) => x != null);
    if (g.length) t += ' → ' + g.map((s) => (s === G.me ? '<b>you</b>' : nm(s))).join(' & ') + ' 🎁';
    return t;
  }
  return '';
}

// ------------------------------------------------------------------ taps
function tapCell(i) {
  const v = view();
  if (!v) return;
  const me = G.me, b = C.boardOf(v, me), side = C.sideOf(me), B = v.boards[b];
  if (v.phase === 'setup') {
    if (v.seats[me].ready || !G.draft[me]) return;
    const S = C.SIZES[v.size];
    let k = -1;
    for (let kk = 0; kk < S.rows * S.w; kk++) if (C.cellFor(v.size, side, Math.floor(kk / S.w), kk % S.w) === i) k = kk;
    if (k < 0) { G.pick = null; render(); return; }
    if (G.pick == null) G.pick = k;
    else if (G.pick === k) G.pick = null;
    else { const d = G.draft[me]; [d[G.pick], d[k]] = [d[k], d[G.pick]]; G.pick = null; save(); }
    render();
    return;
  }
  if (v.phase !== 'play') return;
  if (B.turn !== side) { const p = B.cells[i]; if (p && p.o === me) toast('Wait for your turn!', 1200); return; }
  const p = B.cells[i];
  const res = v.reserves[me] || [];
  const flag = res.find((x) => x.r === 'F');
  const must = C.flagTurnsLeft(v, me) === 1;
  if (G.sel && G.sel.pid != null) {
    if (C.dropSquares(v, me, groupOf(res, G.sel.pid) === 'F').includes(i)) { const pid = G.sel.pid; G.sel = null; doAct(me, { type: 'drop', pid, to: i }); return; }
  }
  if (G.sel && G.sel.cell != null) {
    const m = C.pieceMoves(v, b, G.sel.cell).find((x) => x.to === i);
    if (m) { const from = G.sel.cell; G.sel = null; doAct(me, { type: 'move', from, to: i }); return; }
  }
  if (must) { G.sel = { pid: flag.id }; toast('Time to put your 🚩 flag down! Tap a glowing square.'); render(); return; }
  if (p && p.o === me) {
    if (p.r === 'B' || p.r === 'F') { G.sel = null; toast(p.r === 'B' ? "💣 Bombs can't move." : "🚩 The flag can't move.", 1400); render(); return; }
    if (!C.pieceMoves(v, b, i).length) { G.sel = null; toast("That one is stuck.", 1200); render(); return; }
    G.sel = G.sel && G.sel.cell === i ? null : { cell: i };
  } else G.sel = null;
  render();
}

function tapReserve(pid) {
  const v = view();
  if (!v || v.phase !== 'play') return;
  const B = v.boards[C.boardOf(v, G.me)];
  if (B.turn !== C.sideOf(G.me)) { toast('Wait for your turn!', 1200); return; }
  const res = v.reserves[G.me];
  const flag = res.find((x) => x.r === 'F');
  if (flag && pid !== flag.id && C.flagTurnsLeft(v, G.me) === 1) { pid = flag.id; toast('Time to put your 🚩 flag down!'); }
  if (!C.dropSquares(v, G.me, groupOf(res, pid) === 'F').length) { toast('Your home rows are full.'); return; }
  G.sel = G.sel && G.sel.pid === pid ? null : { pid };
  render();
}

// ------------------------------------------------------------------ battle pop-up
let battleT = 0;
function showBattle(v) {
  const b = C.boardOf(v, G.me), B = v.boards[b];
  const bt = B.battle;
  if (!bt) return;
  const key = G.me + ':' + b + ':' + bt.n;
  if (G.shown.has(key)) return;
  G.shown.add(key);
  const el = $('battle');
  const ca = colorOf(v, bt.a.o), cd = colorOf(v, bt.d.o);
  let msg, sub = '';
  const A = C.PIECES[bt.a.r], D = C.PIECES[bt.d.r];
  if (bt.d.r === 'F') msg = '🚩 Flag captured!';
  else if (bt.d.r === 'B' && bt.res === 'win') msg = `${A.e} ${A.n} clears the bomb!`;
  else if (bt.d.r === 'B') msg = `💥 Boom! Bye-bye ${A.n}!`;
  else if (bt.a.r === 1 && bt.d.r === 10) msg = '🐭 The Mouse beats the Dragon!';
  else if (bt.res === 'win') msg = `${A.e} ${A.n} wins!`;
  else if (bt.res === 'lose') msg = `${D.e} ${D.n} wins!`;
  else msg = 'Same number: both out!';
  const g = (bt.give || []).filter((x) => x != null);
  if (g.length) sub = '🎁 ' + g.map((s) => (s === G.me ? 'You get' : nameOf(v, s) + ' gets')).join(', ') + ' the knocked-out piece' + (g.length > 1 ? 's' : '') + '!';
  else if (bt.d.r === 'F' && v.mode === 'team') sub = 'The flag goes to the partner!';
  el.innerHTML = `<div class="card"><div class="vs">${pieceTile(bt.a.r, ca, bt.res !== 'win' ? 'data-l' : '')}<span class="x">⚔️</span>${pieceTile(bt.d.r, cd, bt.res !== 'lose' ? 'data-l' : '')}</div><div class="msg">${esc(msg)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>`;
  for (const p of el.querySelectorAll('[data-l]')) p.classList.add('lost');
  el.classList.add('show');
  clearTimeout(battleT);
  battleT = setTimeout(() => el.classList.remove('show'), 2000);
}

// ------------------------------------------------------------------ pop-ups
function renderModal() {
  const ov = $('overlay'), m = $('modal');
  if (ui === 'over' && !(G && view() && view().phase === 'over')) ui = null;
  if (!ui && G && view() && view().phase === 'over' && !G.overSeen) { G.overSeen = true; ui = 'over'; }
  ov.classList.toggle('show', !!ui);
  ov.classList.toggle('solid', ui === 'menu' && !G);
  if (!ui) { m.innerHTML = ''; return; }
  const f = MODALS[ui];
  m.innerHTML = f ? f() : '';
  m.style.maxWidth = ui === 'help' ? '860px' : '';
  bindModal();
}

const chip = (key, val, label, cur) => `<button class="chip${cur === val ? ' on' : ''}" data-k="${key}" data-v="${val}">${label}</button>`;

const MODALS = {
  menu() {
    const sv = saved();
    const team = opts.players === 4;
    let h = `<h2 style="font-size:36px">🚩 Capture the Flag</h2><p class="soft">Hide your army, find the enemy flag!</p>`;
    if (G && G.role !== 'local' && view() && view().phase !== 'over') h += `<button class="big green" data-a="close">▶️ Back to the game</button>`;
    else if (sv) h += `<button class="big green" data-a="resume">▶️ Keep playing<small>${sv.st.mode === 'team' ? 'Team Battle' : 'vs Computer'}</small></button>`;
    h += `<div class="opt"><span class="ol">Players</span>${chip('players', 2, '👤 1 vs 1', opts.players)}${chip('players', 4, '👥 Team Battle (4)', opts.players)}</div>`;
    h += `<div class="opt"><span class="ol">Play with</span>${chip('vs', 'bot', '🤖 Computer', opts.vs)}${chip('vs', 'online', '🌐 Online', opts.vs)}</div>`;
    h += `<div class="opt"><span class="ol">Board</span>${chip('size', 'classic', '🏰 Classic 10×10', opts.size)}${chip('size', 'quick', '⚡ Quick 8×8', opts.size)}</div>`;
    h += `<div class="opt"><span class="ol">Computer</span>${chip('level', 'easy', '🟢 Easy', opts.level)}${chip('level', 'smart', '🔴 Smart', opts.level)}</div>`;
    if (opts.size === 'quick') h += `<details class="armybox" open><summary>⚡ 8×8 uses a smaller army (⬇️ = fewer)</summary>${armyTable('q')}</details>`;
    else h += `<details class="armybox"><summary>🏰 10×10 army: 40 pieces each (compare with 8×8)</summary>${armyTable('c')}</details>`;
    if (team) h += `<p class="tip" style="text-align:left">👥 Team Battle: two boards, two teams. What you knock out goes to your partner to drop on their board. Hold all 4 flags to win!${opts.vs === 'bot' ? ' You and a 🤖 partner vs two 🤖.' : ''}</p>`;
    if (opts.vs === 'online') {
      h += `<div class="opt"><span class="ol">Your name</span><input class="txt" id="nameIn" maxlength="14" placeholder="Name" value="${esc(form.name)}"></div>
        <div class="menugrid"><button class="big go" data-a="host">🏠 Host a game<small>Get a code to share</small></button>
        <div style="display:flex;flex-direction:column;gap:8px"><input class="txt codein" id="codeIn" maxlength="5" placeholder="CODE" value="${esc(form.code)}"><button class="btn" data-a="join">🚪 Join</button></div></div>`;
      if (NET.msg) h += `<p style="color:#ffa8a8;font-weight:700">${esc(NET.msg)}</p>`;
      if (NET.busy) h += `<p>⏳ Connecting…</p>`;
    } else h += `<button class="big go" data-a="start" style="margin-top:12px">▶️ Start${sv ? ' a new game' : ''}</button>`;
    h += `<div class="row"><button class="btn small gray" data-a="help">❓ How to play</button><a class="btn small gray" href="../" style="display:grid;place-items:center;text-decoration:none;color:#fff">🏠 All games</a></div>`;
    return h;
  },
  lobby() {
    const L = NET.lobby;
    if (!L) return '<p>⏳ Connecting…</p>';
    const host = NET.mode === 'host';
    let h = `<h2>🌐 ${L.mode === 'team' ? 'Team Battle' : '1 vs 1'} online</h2><p>Room code:</p><div class="code">${esc(NET.code)}</div>
      <p class="soft">Others open Capture the Flag, choose 🌐 Online and type this code.</p>`;
    const seatBox = (s) => {
      const p = L.seats[s], col = C.teamOf(L, s) === 0 ? 'red' : 'blue';
      let inner = `<b>${p.kind === 'open' ? '…open seat' : `<span class="pav" data-vid="${s}">${p.kind === 'bot' ? '🤖' : '🙂'}</span> ` + esc(p.name)}${s === NET.mySeat ? ' (you)' : ''}${mediaTags(personAt(s))}</b>`;
      if (L.mode === 'team') inner += `<small>Board ${s < 2 ? 'A' : 'B'} · ${TEAM[C.teamOf(L, s)]} team</small>`;
      const btns = [];
      if (p.kind !== 'human' || s === NET.mySeat) {
        if (p.kind !== 'human') btns.push(`<button data-a="sit" data-s="${s}">🪑 Sit here</button>`);
        if (host && p.kind === 'open') btns.push(`<button data-a="bot" data-s="${s}">🤖 Computer</button>`);
        if (host && p.kind === 'bot') btns.push(`<button data-a="open" data-s="${s}">❌ Remove</button>`);
      }
      return `<div class="seatc ${col}">${inner}${btns.join('')}</div>`;
    };
    if (L.mode === 'team') h += `<p class="tip">Partners play on different boards: Red team = seats 1 &amp; 4, Blue team = seats 2 &amp; 3.</p>`;
    h += '<div class="seats">' + L.seats.map((_, s) => seatBox(s)).join('') + '</div>';
    h += `<p class="soft">${L.size === 'quick' ? '⚡ Quick 8×8' : '🏰 Classic 10×10'} · computer: ${L.level === 'easy' ? '🟢 Easy' : '🔴 Smart'}</p>`;
    if (NET.media) h += `<div class="row"><button class="btn ${NET.media.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button><button class="btn ${NET.media.cam ? 'go' : 'gray'} small" data-a="cam">${NET.media.cam ? '📷 Camera is on' : '📷 Turn on camera'}</button></div>`;
    const full = L.seats.every((p) => p.kind !== 'open');
    if (host) h += `<div class="row"><button class="btn go" data-a="go" ${full ? '' : 'disabled'}>▶️ Start</button><button class="btn gray" data-a="leave">🚪 Close room</button></div>${full ? '' : '<p class="soft">Fill every seat with a person or a 🤖 computer.</p>'}`;
    else h += `<p>⏳ Waiting for the host to start…</p><div class="row"><button class="btn gray" data-a="leave">🚪 Leave</button></div>`;
    return h;
  },
  over() {
    const v = view();
    const myTeam = C.teamOf(v, G.me);
    const won = v.winner === myTeam;
    let why = '';
    if (v.why === 'flag') why = 'The 🚩 flag was captured!';
    else if (v.why === 'flags') why = 'They hold all four 🚩 flags!';
    else if (v.why === 'stuck') why = v.mode === 'team' ? 'Nobody could move any more.' : 'The other side had nothing left that could move.';
    else if (v.why === 'resign') why = 'The other side gave up.';
    let h = `<div class="banner">${v.winner === -1 ? '🤝' : won ? '🏆' : '😮'} ${esc(overText(v))}</div><p>${why}</p><p class="soft">All the hidden pieces are showing now.</p>`;
    if (G.role === 'client') h += `<p>⏳ The host can start a new game.</p><div class="row"><button class="btn" data-a="close">👀 Look at the board</button><button class="btn gray" data-a="leave">🚪 Leave</button></div>`;
    else h += `<div class="row"><button class="btn go" data-a="again">🔁 Play again</button><button class="btn" data-a="close">👀 Look at the board</button><button class="btn gray" data-a="${G.role === 'host' ? 'leave' : 'menu'}">☰ Menu</button></div>`;
    return h;
  },
  confirmNew() {
    return `<h2>Leave this game?</h2><p>${G && G.role === 'local' ? 'It is saved, so you can keep playing later.' : 'You will leave the online game.'}</p>
      <div class="row"><button class="btn go" data-a="menuGo">☰ Go to menu</button><button class="btn gray" data-a="close">↩️ Back to the game</button></div>`;
  },
  confirmQuit() {
    return `<h2>Give up?</h2><p>The other ${G && view() && view().mode === 'team' ? 'team' : 'side'} wins this game.</p>
      <div class="row"><button class="btn red" data-a="resign">🏳️ Give up</button><button class="btn gray" data-a="close">↩️ Keep playing</button></div>`;
  },
  gameMenu() {
    const host = G && G.role === 'host';
    const playing = G && view() && view().phase !== 'over';
    let h = '<h2>☰ Menu</h2><div style="display:flex;flex-direction:column;gap:10px">';
    h += '<button class="btn" data-a="close">↩️ Back to the game</button>';
    h += '<button class="btn gray" data-a="help">❓ How to play</button>';
    if (host && G.st.seats.some((p) => p.away)) h += '<button class="btn gray" data-a="takeover">🤖 Computer plays for away players</button>';
    if (playing) h += '<button class="btn red" data-a="quit">🏳️ Give up</button>';
    h += `<button class="btn go" data-a="${G && G.role !== 'local' ? 'leave' : 'menuAsk'}">${G && G.role !== 'local' ? '🚪 Leave online game' : '☰ Main menu'}</button>`;
    return h + '</div>';
  },
  help() {
    const army = (r) => `<div>${pieceTile(r, 'red')}<span>${C.PIECES[r].n}${typeof r === 'number' ? ' · ' + r : ''}</span></div>`;
    return `<div class="help"><h2>❓ How to play</h2>
      <p><b>Goal:</b> find and capture the other side's 🚩 flag!</p>
      <h3>1. Hide your army</h3><p>Your pieces start in your back rows. The other side can only see <b>?</b> on your pieces. Tap two of your pieces to swap them, or use 🎲 Mix up / 🧠 Smart. Tip: put 💣 bombs next to your flag.</p>
      <h3>2. Move</h3><p>On your turn, tap one of your animals, then a glowing dot. Animals move one square forwards, backwards or sideways, never diagonally and never into the 🌊 lakes. The 🐇 Rabbit can run as far as it likes in a straight line. 💣 Bombs and the 🚩 flag never move.</p>
      <h3>3. Battle!</h3><p>Move onto an enemy piece (yellow box) to attack. Both pieces are shown. <b>The bigger number wins.</b> The same number? Both are out.</p>
      <p>⭐ The 🐭 Mouse beats the 🐉 Dragon, but only when the Mouse attacks.<br>⭐ 💣 Bombs knock out any attacker, except the 🦡 Badger, who clears them.<br>⭐ Once a piece is shown, the other side remembers it. 👁 marks your pieces they've seen.</p>
      <h3>Pieces</h3><div class="ptable">${C.ORDER.map(army).join('')}</div>
      <h3>Board sizes</h3><p>🏰 Classic 10×10 gives each side 40 pieces. ⚡ Quick 8×8 has fewer of some pieces (⬇️):</p>${armyTable('q')}
      <h3>👥 Team Battle (4 players)</h3><p>Two boards side by side. Your partner plays on the other board, against the other team. Every enemy piece you knock out goes to your <b>partner</b> 🎁, and theirs come to you. On your turn you can move, <b>or</b> drop one of your extra pieces (even 💣 bombs) onto an empty square in your home rows. Dropped pieces are secret, just like your army at the start: the other team sees only <b>?</b></p>
      <p>A captured 🚩 flag goes to the partner too. If they still have their own flag on their board, they can keep it safe in their hand. If they don't, they get 3 turns: they can wait on the first two, but on the third turn it must go down. <b>The first team to hold all four flags wins!</b></p>
      <div class="row"><button class="btn go" data-a="helpBack">👍 Got it!</button></div></div>`;
  },
};

function bindModal() {
  const m = $('modal');
  for (const b of m.querySelectorAll('[data-k]')) b.onclick = () => {
    const k = b.dataset.k; let val = b.dataset.v;
    if (k === 'players') val = Number(val);
    opts[k] = val; NET.msg = '';
    localStorage.setItem(OPTS_KEY, JSON.stringify(opts));
    render();
  };
  const ni = $('nameIn'); if (ni) ni.oninput = () => { form.name = ni.value; localStorage.setItem(NAME_KEY, ni.value); };
  const ci = $('codeIn'); if (ci) ci.oninput = () => { form.code = ci.value.toUpperCase(); };
  for (const b of m.querySelectorAll('[data-a]')) b.onclick = () => action(b.dataset.a, b.dataset);
}

function action(a, d) {
  switch (a) {
    case 'start': startOffline(); break;
    case 'resume': resume(saved()); break;
    case 'close': ui = null; render(); break;
    case 'help': uiBack = ui; ui = 'help'; render(); break;
    case 'helpBack': ui = uiBack && uiBack !== 'help' ? uiBack : null; uiBack = null; render(); break;
    case 'menu': ui = 'menu'; render(); break;
    case 'menuAsk': ui = G && view() && view().phase !== 'over' ? 'confirmNew' : 'menu'; render(); break;
    case 'menuGo': clearTimers(); save(); G = null; ui = 'menu'; render(); break;
    case 'quit': ui = 'confirmQuit'; render(); break;
    case 'resign': ui = null; G.overSeen = false; doAct(G.me, { type: 'resign' }); break;
    case 'again':
      if (G.role === 'host') { backToLobby(); break; }
      { const s = G.st; newGame(s.seats.map((p) => ({ name: p.name, kind: p.kind, level: p.level })), s.mode, s.size, { local: G.local, me: G.local[0] }); }
      break;
    case 'takeover': for (const p of G.st.seats) if (p.away) { p.kind = 'bot'; p.away = false; p.name += ' 🤖'; } ui = null; changed(); break;
    case 'host': hostGame(); break;
    case 'join': joinGame(); break;
    case 'leave': leaveOnline(); break;
    case 'sit': sit(Number(d.s)); break;
    case 'bot': case 'open': setSeatKind(Number(d.s), a); break;
    case 'go': hostStart(); break;
    case 'mic': case 'cam': toggleMedia(a); break;
  }
}

$('helpBtn').onclick = () => { uiBack = ui; ui = 'help'; render(); };
$('micBtn').onclick = () => toggleMedia('mic');
$('camBtn').onclick = () => toggleMedia('cam');
$('menuBtn').onclick = () => { ui = G ? 'gameMenu' : 'menu'; render(); };
window.addEventListener('resize', () => render());

// ------------------------------------------------------------------ online play
function myName() { return (form.name || '').trim().slice(0, 14) || 'Player'; }

async function hostGame() {
  if (NET.busy) return;
  NET.busy = true; NET.msg = ''; render();
  try {
    const code = randomCode();
    const peer = await createPeer(hostPeerId(code));
    NET.mode = 'host'; NET.peer = peer; NET.code = code; NET.mySeat = 0;
    const team = opts.players === 4;
    NET.lobby = { mode: team ? 'team' : 'duel', size: opts.size, level: opts.level, seats: Array.from({ length: team ? 4 : 2 }, (_, i) => (i === 0 ? { name: myName(), kind: 'human' } : { name: '', kind: 'open' })) };
    NET.net = new NetHost(peer, code, { onJoin: hostOnJoin, onMessage: hostOnMessage, onLeave: hostOnLeave });
    setupMedia(peer);
    clearTimers(); G = null;
    ui = 'lobby';
  } catch (e) { NET.msg = e.message || String(e); }
  NET.busy = false; render();
}

function hostOnJoin(conn, msg) {
  const name = String(msg.name || 'Player').slice(0, 14);
  if (G && G.role === 'host' && G.st.phase !== 'over') {
    const k = G.st.seats.findIndex((p) => p.away && p.name === name);
    if (k < 0) return { error: 'That game has already started.' };
    G.st.seats[k].away = false;
    setTimeout(() => { toast(name + ' is back!'); changed(); }, 50);
    return { seat: k };
  }
  const L = NET.lobby;
  const k = L.seats.findIndex((p) => p.kind === 'open');
  if (k < 0) return { error: 'That game is full.' };
  L.seats[k] = { name, kind: 'human' };
  setTimeout(() => { toast(name + ' joined!'); broadcast(); render(); }, 50);
  return { seat: k };
}
function hostOnMessage(seat, msg, conn) {
  if (msg.t === 'act' && G && G.role === 'host') doAct(seat, msg.a);
  else if (msg.t === 'media') { NET.av[conn.peer] = { cam: !!msg.cam, mic: !!msg.mic }; broadcast(); render(); }
  else if (msg.t === 'sit' && !G) {
    const L = NET.lobby, to = Number(msg.seat);
    if (!L.seats[to] || L.seats[to].kind === 'human') return;
    const conn = [...NET.net.conns].find(([, s]) => s === seat);
    L.seats[to] = L.seats[seat]; L.seats[seat] = { name: '', kind: 'open' };
    if (conn) NET.net.setSeat(conn[0], to);
    broadcast(); render();
  }
}
function hostOnLeave(seat) {
  if (G && G.role === 'host') {
    const p = G.st.seats[seat];
    if (p && p.kind === 'human') { p.away = true; toast(p.name + ' left. ☰ Menu lets a computer take over.', 3500); changed(); }
  } else if (NET.lobby && NET.lobby.seats[seat]) {
    toast(NET.lobby.seats[seat].name + ' left.');
    NET.lobby.seats[seat] = { name: '', kind: 'open' };
    broadcast(); render();
  }
}
function broadcast() {
  if (NET.mode !== 'host' || !NET.net) return;
  const people = hostPeople();
  if (G) NET.net.broadcast((seat) => ({ t: 'state', seat, v: C.viewFor(G.st, seat), code: NET.code, people }));
  else NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: NET.lobby, code: NET.code, people }));
}
function sit(to) {
  if (NET.mode === 'client') { NET.net.send({ t: 'sit', seat: to }); return; }
  const L = NET.lobby;
  if (L.seats[to].kind === 'human') return;
  L.seats[to] = L.seats[NET.mySeat]; L.seats[NET.mySeat] = { name: '', kind: 'open' }; NET.mySeat = to;
  broadcast(); render();
}
function setSeatKind(s, kind) {
  const L = NET.lobby;
  L.seats[s] = kind === 'bot' ? { name: BOTS[s], kind: 'bot', level: L.level } : { name: '', kind: 'open' };
  broadcast(); render();
}
function hostStart() {
  const L = NET.lobby;
  if (!L.seats.every((p) => p.kind !== 'open')) return;
  clearTimers();
  const s = C.newMatch({ mode: L.mode, size: L.size, seats: L.seats.map((p) => ({ name: p.name, kind: p.kind, level: L.level })) });
  G = { role: 'host', st: s, me: NET.mySeat, local: [NET.mySeat], draft: { [NET.mySeat]: draftFrom(C.smartLayout(s.size)) }, sel: null, pick: null, timers: [0, 0], shown: new Set() };
  ui = null;
  changed();
}
function backToLobby() {
  clearTimers();
  // Keep everyone in their seats; people who left become open seats.
  NET.lobby.seats = G.st.seats.map((p, i) => (p.away ? { name: '', kind: 'open' } : { name: p.name.replace(/ 🤖$/, ''), kind: p.kind, level: p.level }));
  G = null; ui = 'lobby';
  broadcast(); render();
}

async function joinGame() {
  if (NET.busy) return;
  const code = (form.code || '').trim().toUpperCase();
  if (code.length < 4) { NET.msg = 'Type the room code first.'; render(); return; }
  NET.busy = true; NET.msg = ''; render();
  try {
    const peer = await createPeer();
    const client = new NetClient(peer, code, { name: myName(), token: '', onMessage: clientOnMessage, onClose: () => { if (NET.mode === 'client') { toast('The host closed the game.', 3500); endOnline(); } } });
    NET.mode = 'client'; NET.peer = peer; NET.net = client; NET.code = code;
    setupMedia(peer);
    await client.connect();
    clearTimers(); G = null; NET.lobby = null; ui = 'lobby';
  } catch (e) { NET.msg = e.message || String(e); NET.mode = 'off'; stopMedia(); try { NET.peer && NET.peer.destroy(); } catch (x) { /* */ } }
  NET.busy = false; render();
}
function clientOnMessage(msg) {
  if (msg.people) NET.people = msg.people;
  if (msg.t === 'error') { if (msg.fatal) { NET.msg = msg.error; endOnline(); } else toast(msg.error); return; }
  if (msg.t === 'welcome') { NET.mySeat = msg.seat; return; }
  if (msg.t === 'lobby') { NET.mySeat = msg.seat; NET.lobby = msg.lobby; if (G) { G = null; } ui = 'lobby'; render(); return; }
  if (msg.t === 'state') {
    NET.mySeat = msg.seat;
    if (!G || G.role !== 'client' || G.view.boards.length !== msg.v.boards.length) {
      G = { role: 'client', view: msg.v, me: msg.seat, local: [msg.seat], draft: { [msg.seat]: draftFrom(C.smartLayout(msg.v.size)) }, sel: null, pick: null, timers: [0, 0], shown: new Set() };
      if (msg.v.phase === 'play') markShown();
      if (ui === 'lobby') ui = null;
    } else {
      if (G.view.phase === 'over' && msg.v.phase !== 'over') { G.overSeen = false; G.draft[msg.seat] = draftFrom(C.smartLayout(msg.v.size)); }
      G.view = msg.v; G.me = msg.seat;
    }
    if (ui === 'lobby') ui = null;
    render();
  }
}
function leaveOnline() {
  if (NET.mode === 'client') NET.net.close();
  else if (NET.mode === 'host') NET.net.close();
  endOnline();
}
function endOnline() {
  clearTimers();
  stopMedia();
  NET.mode = 'off'; NET.net = null; NET.peer = null; NET.code = ''; NET.lobby = null; NET.people = []; NET.av = {};
  G = null; ui = 'menu'; render();
}

// ------------------------------------------------------------------ camera and microphone
function setupMedia(peer) {
  NET.media = new Media(() => render());
  NET.media.attach(peer);
}
function stopMedia() { if (NET.media) { NET.media.stopAll(); NET.media = null; } }
// Who sits where, with the PeerJS id to call them on (only the host knows; it sends this to everyone).
function hostPeople() {
  const seats = G && G.st ? G.st.seats : NET.lobby ? NET.lobby.seats : [];
  return seats.map((p, s) => {
    if (!p || p.kind !== 'human' || p.away) return null;
    let peerId = null;
    if (s === NET.mySeat) peerId = NET.peer && NET.peer.id;
    else for (const [c, k] of NET.net ? NET.net.conns : []) if (k === s && c.open) peerId = c.peer;
    if (!peerId) return null;
    const f = s === NET.mySeat ? { cam: !!NET.media?.cam, mic: !!NET.media?.mic } : NET.av[peerId] || {};
    return { peerId, cam: !!f.cam, mic: !!f.mic };
  });
}
const people = () => (NET.mode === 'host' ? hostPeople() : NET.mode === 'client' ? NET.people || [] : []);
const personAt = (s) => (online() ? people()[s] : null);
const mediaTags = (x) => (x?.mic ? ' 🎤' : '') + (x?.cam ? ' 📷' : '');
function reportMedia() {
  const cam = !!NET.media?.cam, mic = !!NET.media?.mic;
  if (NET.mode === 'client') NET.net?.send({ t: 'media', cam, mic });
  else if (NET.mode === 'host') broadcast();
  render();
}
// Taps are done one after another, so tapping 🎤 and 📷 quickly can't undo each other.
let mediaQueue = Promise.resolve();
function toggleMedia(kind) {
  mediaQueue = mediaQueue.then(async () => {
    const m = NET.media; if (!m) return;
    try { await m.set({ cam: m.cam, mic: m.mic, [kind]: !m[kind] }); } catch (e) { toast(e.message, 4000); }
    if (NET.media === m) reportMedia();
  });
  return mediaQueue;
}
// Puts each person's camera picture where their face goes (any element with data-vid="<seat>"),
// and plays everyone's sound through hidden <audio> elements.
const vids = new Map(); // seat -> <video>
function renderMedia() {
  const m = NET.media, list = online() && m ? people().map((x, k) => (x ? { ...x, k } : null)).filter(Boolean) : [];
  if (m) m.setTargets(list.map((x) => x.peerId));
  for (const x of list) {
    const mine = x.k === NET.mySeat;
    const stream = mine ? (m.cam ? m.local : null) : (x.cam ? m.remote.get(x.peerId) : null);
    const spot = stream && stream.getVideoTracks().length ? document.querySelector(`[data-vid="${x.k}"]`) : null;
    let v = vids.get(x.k);
    if (!spot) { if (v) { v.parentElement?.classList.remove('has-video'); v.srcObject = null; v.remove(); vids.delete(x.k); } continue; }
    if (!v) { v = document.createElement('video'); v.autoplay = true; v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.className = 'cam'; vids.set(x.k, v); }
    v.classList.toggle('mirror', mine);
    if (v.srcObject !== stream) v.srcObject = stream;
    if (v.parentElement !== spot) { v.parentElement?.classList.remove('has-video'); spot.append(v); spot.classList.add('has-video'); }
    v.play().catch(() => {});
  }
  for (const [k, v] of vids) if (!list.some((x) => x.k === k)) { v.parentElement?.classList.remove('has-video'); v.srcObject = null; v.remove(); vids.delete(k); }
  const box = $('audio');
  const want = new Map(m ? [...m.remote].filter(([id, st]) => st.getAudioTracks().length && list.some((x) => x.peerId === id && x.mic)) : []);
  for (const el of [...box.children]) { if (!want.has(el.dataset.peer) || el.srcObject !== want.get(el.dataset.peer)) el.remove(); else want.delete(el.dataset.peer); }
  for (const [id, stream] of want) {
    const a = document.createElement('audio');
    a.autoplay = true; a.setAttribute('playsinline', ''); a.dataset.peer = id; a.srcObject = stream;
    box.append(a); a.play().catch(() => {});
  }
  const show = online() && !!m;
  $('micBtn').style.display = show ? '' : 'none';
  $('camBtn').style.display = show ? '' : 'none';
  $('micBtn').textContent = m?.mic ? '🎤' : '🔇';
  $('camBtn').textContent = m?.cam ? '📷' : '🚫';
  $('micBtn').classList.toggle('on', !!m?.mic);
  $('camBtn').classList.toggle('on', !!m?.cam);
}
// iPads only play sound after a tap, so try again on every tap.
document.addEventListener('pointerdown', () => { for (const a of document.querySelectorAll('#audio audio, video.cam')) if (a.paused) a.play().catch(() => {}); });

// ------------------------------------------------------------------ go
{
  const sv = saved();
  if (sv) resume(sv);
  else render();
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('../sw.js', { scope: '../' }).catch(() => {});
