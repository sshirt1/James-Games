// Tile Tycoon screen, controls and online play. The rules live in engine.js (window.TT).
// Online games work like Pinochle's: the host's browser runs the game, the others connect
// to it over PeerJS, and sign-in uses the same family accounts (Pinochle's account code).
import { NetHost, NetClient, createPeer, randomCode, hostPeerId } from './net.js';
import { Media } from '../pinochle/js/media.js';
import { account, signIn, signOut } from '../pinochle/js/account.js';

const KEY = 'tileTycoon.v1', ONLINE_KEY = 'tileTycoon.online.v1', SETUP_KEY = 'tileTycoon.setup';
const FAST_KEY = 'tileTycoon.fast', NAME_KEY = 'tileTycoon.name', TOKEN_KEY = 'tileTycoon.token';
const $ = (id) => document.getElementById(id);
const { CHAINS, money, cn, label } = TT;
const BOT_NAMES = ['Robo Rita', 'Bolt', 'Pixel', 'Gizmo', 'Sprocket'];
const MAX_PLAYERS = 6;

let S = null;               // the game (on a client: the host's copy, with other hands left out)
let selTile = null, cart = [], revealed = -1, disp = null, timer = 0;
let ui = null;              // extra screen: 'setup' | 'help' | 'confirmNew' | 'confirmEnd' | 'confirmLeave' | null
let setupTab = 'local';     // 'local' | 'online'
let fast = localStorage.getItem(FAST_KEY) === '1';
let setupCfg = loadJSON(SETUP_KEY) || [{ name: 'Player 1', ai: false }, { name: 'Robo Rita', ai: true }, { name: 'Bolt', ai: true }, { name: 'Pixel', ai: true }];
const form = { name: localStorage.getItem(NAME_KEY) || '', code: '', pin: '', signName: '', showSignIn: false };
if (!localStorage.getItem(TOKEN_KEY)) localStorage.setItem(TOKEN_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36));
const myToken = localStorage.getItem(TOKEN_KEY);

// Online state. mode: 'local' (this device only), 'host' or 'client'.
const NET = { mode: 'local', seat: 0, code: '', peer: null, net: null, media: null, lobby: null, msg: '', busy: false, lost: false };
const online = () => NET.mode !== 'local';

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function save() {
  try {
    if (!S) return;
    if (NET.mode === 'local') localStorage.setItem(KEY, JSON.stringify(S));
    else if (NET.mode === 'host') localStorage.setItem(ONLINE_KEY, JSON.stringify(S));
  } catch (e) { /* storage full or private mode */ }
}
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const myName = () => (account.user?.name || form.name || '').trim().slice(0, 16);
const textOn = (hex) => (hex === '#e0a800' || hex === '#15aabf' || hex === '#f08c00' ? '#14213d' : '#fff');
const tierTxt = (c) => ['$', '$$', '$$$'][CHAINS[c].tier];

// Who plays which seat?
const computerPlays = (k) => !!(S.players[k].ai || S.players[k].away);
const humans = () => (S ? S.players.map((p, k) => (p.ai ? -1 : k)).filter((k) => k >= 0) : []);
const isHuman = (k) => k != null && S.players[k] && !S.players[k].ai;
const pIcon = (p) => (p.ai ? '🤖' : p.away ? '💤' : '🙂');
// Is it this device's job to answer for seat k right now?
function canAct(k) {
  if (k == null || !S.players[k]) return false;
  if (online()) return k === NET.seat && !computerPlays(k);
  return !S.players[k].ai;
}
// Who has to tap OK on a merger announcement? null = it moves on by itself.
function bonusAcker() {
  if (online()) return computerPlays(S.cur) ? null : S.cur;
  return humans().length ? 'any' : null;
}

// Whose tiles are shown? Online: always your own. One person on this device: theirs.
// Several people sharing a device: only the person whose turn it is, after they tap "I'm ready".
function handOwner() {
  if (online()) return S.players[NET.seat] ? NET.seat : null;
  const h = humans();
  if (h.length === 1) return h[0];
  if (h.length > 1 && isHuman(S.cur) && revealed === S.cur && ['play', 'found', 'survivor', 'buy'].includes(S.phase)) return S.cur;
  return null;
}
const needCover = () => !online() && humans().length > 1 && isHuman(S.cur) && revealed !== S.cur && ['play', 'buy'].includes(S.phase);

/* ───────── game loop (on this device, or on the host) ───────── */
function pump() {
  clearTimeout(timer); save(); broadcast(); render(); turnDing();
  if (!S || S.phase === 'over' || NET.mode === 'client') return;
  const wait = fast ? 350 : 1100;
  if (S.phase === 'bonus') {
    if (bonusAcker() == null) timer = setTimeout(() => { TT.ackBonus(S); pump(); }, online() ? 4000 : wait);
    return;
  }
  const d = TT.decider(S);
  if (d != null && computerPlays(d)) timer = setTimeout(function go() {
    if (ui === 'help' && !online()) { timer = setTimeout(go, 400); return; }
    TT.aiAct(S); pump();
  }, wait);
}

// Apply one move. seat = who asked (or 'local' on a shared device). Returns an error message or null.
function applyAction(seat, a) {
  if (!S || S.phase === 'over' || !a) return 'The game is over.';
  const d = TT.decider(S), mine = seat === 'local' || seat === d;
  const n = (x) => (Number.isInteger(x) ? x : -1);
  try {
    switch (a.t) {
      case 'place':
        if (S.phase !== 'play' || !mine || !S.players[d].tiles.includes(n(a.tile)) || !TT.analyze(S, a.tile).ok) return "You can't play that tile now.";
        TT.playTile(S, a.tile); break;
      case 'found':
        if (S.phase !== 'found' || !mine || n(a.ch) < 0 || a.ch >= TT.NC || TT.activeChains(S).includes(a.ch)) return 'Pick a company that is not on the board.';
        TT.foundChain(S, a.ch); break;
      case 'surv':
        if (S.phase !== 'survivor' || !mine || !S.pending.tied.includes(a.ch)) return 'Pick one of the tied companies.';
        TT.chooseSurvivor(S, a.ch); break;
      case 'ackBonus':
        if (S.phase !== 'bonus' || (seat !== 'local' && seat !== bonusAcker())) return null;
        TT.ackBonus(S); break;
      case 'dispose':
        if (S.phase !== 'dispose' || !mine) return 'Not your turn to decide.';
        TT.dispose(S, n(a.sell), n(a.trade)); break;
      case 'buy': {
        if (S.phase !== 'buy' || !mine) return 'Not your turn to buy.';
        const c = Array.isArray(a.cart) ? a.cart.slice(0, TT.MAX_BUY).map(n).filter((x) => x >= 0 && x < TT.NC) : [];
        TT.buyAndEnd(S, c, !!a.end); break;
      }
      default: return 'Unknown move.';
    }
  } catch (e) { return "That move isn't allowed."; }
  pump();
  return null;
}
function doAction(a) {
  if (NET.mode === 'client') { NET.net.send({ t: 'act', a }); return; }
  const err = applyAction(online() ? NET.seat : 'local', a);
  if (err) toast(err);
}

/* ───────── online: host ───────── */
function lobbySeat(extra) { return { name: 'Player', ai: false, token: null, peerId: null, mic: false, away: false, ...extra }; }

async function hostGame(resume) {
  if (!resume && !myName()) { NET.msg = 'Type your name first.'; render(); return; }
  NET.busy = true; NET.msg = resume ? `Re-opening room ${resume.online.code}…` : 'Making a room…'; render();
  try {
    let peer = null, code = resume ? resume.online.code : '';
    for (let i = 0; i < (resume ? 8 : 4) && !peer; i++) {
      if (!resume) code = randomCode();
      try { peer = await createPeer(hostPeerId(code)); } catch (e) {
        if (e.type !== 'unavailable-id') throw e;
        if (resume) await new Promise((r) => setTimeout(r, 3000)); // the old page may still hold the code for a moment
      }
    }
    if (!peer) throw new Error('Could not re-open the room. Try again in a minute.');
    leaveOnline(true);
    Object.assign(NET, { mode: 'host', seat: 0, code, peer, msg: '', lost: false });
    NET.net = new NetHost(peer, code, { onJoin: hostOnJoin, onJoined: () => pump(), onMessage: hostOnMessage, onLeave: hostOnLeave });
    setupMedia(peer);
    if (resume) {
      S = resume; NET.lobby = null;
      S.players.forEach((p, k) => { if (k === 0) Object.assign(p, { peerId: peer.id, mic: false, away: false }); else if (p.remote) Object.assign(p, { away: true, peerId: null, mic: false }); });
    } else {
      S = null;
      NET.lobby = [lobbySeat({ name: myName(), token: myToken, peerId: peer.id })];
    }
    ui = null; setURL({ host: code });
    pump();
  } catch (e) {
    NET.msg = e.message || String(e);
    if (resume) { setURL({}); }
  } finally { NET.busy = false; render(); }
}

function hostOnJoin(conn, msg) {
  const name = String(msg.name || 'Player').trim().slice(0, 16) || 'Player';
  const token = typeof msg.token === 'string' ? msg.token.slice(0, 40) : null;
  const who = { name, token, peerId: conn.peer, mic: false, away: false, ai: false, remote: true };
  if (!S) { // still in the lobby
    const L = NET.lobby;
    let i = L.findIndex((x) => token && x.token === token);
    if (i < 0 && L.length < MAX_PLAYERS) { L.push(lobbySeat(who)); i = L.length - 1; }
    if (i < 0) i = L.findIndex((x) => x.ai);
    if (i < 0) return { error: 'This room is full (6 players).' };
    L[i] = lobbySeat(who);
    setTimeout(() => NET.media?.recall(conn.peer), 800);
    return { seat: i };
  }
  let k = S.players.findIndex((p) => token && p.token === token);
  if (k < 0) {
    k = S.players.findIndex((p) => p.ai);
    if (k < 0) return { error: 'This game is full. Ask the host to start a new one.' };
    S.log.push(`${name} took over for ${S.players[k].name}`);
    Object.assign(S.players[k], { name });
  } else S.log.push(`${name} is back!`);
  Object.assign(S.players[k], who);
  setTimeout(() => NET.media?.recall(conn.peer), 800);
  return { seat: k };
}

function hostOnMessage(seat, msg, conn) {
  if (msg.t === 'act') { const err = applyAction(seat, msg.a); if (err) NET.net.sendConn(conn, { t: 'error', error: err }); }
  else if (msg.t === 'mic') { const x = S ? S.players[seat] : NET.lobby[seat]; if (x) x.mic = !!msg.on; pump(); }
}

function hostOnLeave(seat) {
  if (!S) {
    if (!NET.lobby[seat]) return;
    NET.lobby.splice(seat, 1);
    for (const [c, s] of NET.net.conns) if (s > seat) NET.net.conns.set(c, s - 1);
    pump(); return;
  }
  const p = S.players[seat]; if (!p) return;
  Object.assign(p, { away: true, peerId: null, mic: false });
  S.log.push(`${p.name} left. A computer plays for them until they come back.`);
  pump();
}

function startOnline() {
  const L = NET.lobby;
  if (L.length < 2) { toast('Add a computer or wait for someone to join.'); return; }
  S = TT.newGame(L.map((x) => ({ name: x.name, ai: x.ai })));
  S.players.forEach((p, k) => { const x = L[k]; Object.assign(p, { token: x.token, peerId: x.peerId, mic: x.mic, away: false, remote: k > 0 && !x.ai }); });
  S.online = { code: NET.code };
  NET.lobby = null; selTile = null; cart = []; disp = null;
  pump();
}
// Back to the lobby with the same people, for another game.
function backToLobby() {
  NET.lobby = S.players.map((p) => lobbySeat({ name: p.name, ai: p.ai || p.away, token: p.token, peerId: p.away ? null : p.peerId, mic: p.mic }));
  S = null; ui = null; localStorage.removeItem(ONLINE_KEY);
  pump();
}

// What each player's device gets: everything except other people's tiles and join tokens.
function viewFor(seat) {
  const v = JSON.parse(JSON.stringify(S));
  v.pool = Array(S.pool.length).fill(-1);
  v.players.forEach((p, k) => { if (k !== seat) p.tiles = []; delete p.token; });
  return v;
}
function lobbyView() { return NET.lobby.map(({ name, ai, mic, peerId }) => ({ name, ai, mic, peerId })); }
function broadcast() {
  if (NET.mode !== 'host' || !NET.net) return;
  if (S) NET.net.broadcast((seat) => ({ t: 'state', seat, S: viewFor(seat), code: NET.code }));
  else if (NET.lobby) { const l = lobbyView(); NET.net.broadcast((seat) => ({ t: 'lobby', seat, lobby: l, code: NET.code })); }
  updateMediaTargets();
}

/* ───────── online: joining someone's game ───────── */
async function joinGame(code) {
  code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!myName()) { NET.msg = 'Type your name first.'; render(); return; }
  if (!/^[A-Z0-9]{5}$/.test(code)) { NET.msg = 'The room code has 5 letters and numbers.'; render(); return; }
  NET.busy = true; NET.msg = `Joining ${code}…`; render();
  try {
    leaveOnline(true);
    const peer = await createPeer();
    const client = new NetClient(peer, code, {
      name: myName(), token: myToken, userId: account.user?.id || null,
      onMessage: clientOnMessage,
      onClose: () => { if (NET.mode === 'client' && NET.net === client) { NET.lost = true; render(); } },
    });
    await client.connect();
    Object.assign(NET, { mode: 'client', code, peer, net: client, msg: '', lost: false });
    setupMedia(peer);
    setURL({ join: code });
    ui = null;
  } catch (e) {
    NET.msg = e.message || String(e);
  } finally { NET.busy = false; render(); }
}
function clientOnMessage(msg) {
  switch (msg.t) {
    case 'welcome': NET.seat = msg.seat; break;
    case 'state': NET.seat = msg.seat; NET.code = msg.code; NET.lobby = null;
      if (!S || S.phase !== msg.S.phase || S.cur !== msg.S.cur) { cart = []; }
      S = msg.S;
      if (selTile != null && !(S.players[NET.seat]?.tiles || []).includes(selTile)) selTile = null;
      updateMediaTargets(); render(); turnDing(); break;
    case 'lobby': NET.seat = msg.seat; NET.code = msg.code; NET.lobby = msg.lobby; S = null; updateMediaTargets(); render(); break;
    case 'error': toast(msg.error);
      if (msg.fatal) { leaveOnline(); NET.msg = msg.error; ui = 'setup'; setupTab = 'online'; render(); }
      break;
  }
}

// Stop being online. quiet = we're about to connect again, so leave the screen alone.
function leaveOnline(quiet) {
  clearTimeout(timer);
  try { NET.media?.stopAll(); } catch (e) { /* */ }
  try { NET.net?.close(); } catch (e) { /* */ }
  try { NET.peer?.destroy(); } catch (e) { /* */ }
  const was = NET.mode;
  Object.assign(NET, { mode: 'local', seat: 0, code: '', peer: null, net: null, media: null, lobby: null, lost: false });
  $('audio').innerHTML = '';
  if (quiet) return;
  if (was === 'host') localStorage.removeItem(ONLINE_KEY);
  setURL({});
  const saved = loadJSON(KEY);
  S = saved && saved.v === 1 && saved.phase !== 'over' ? saved : null;
  selTile = null; cart = []; disp = null;
  ui = S ? null : 'setup';
  pump();
}
function setURL(params) {
  const u = new URL(location.href); u.search = '';
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  // keep test settings for a private PeerJS server
  for (const k of ['peerHost', 'peerPort', 'peerPath', 'peerSecure']) { const v = new URLSearchParams(location.search).get(k); if (v) u.searchParams.set(k, v); }
  history.replaceState(null, '', u);
}
const shareLink = () => { const u = new URL(location.href); u.search = ''; u.searchParams.set('join', NET.code); return u.toString(); };

/* ───────── voice chat ───────── */
function setupMedia(peer) {
  NET.media = new Media(() => { renderAudio(); renderHeader(); });
  NET.media.attach(peer);
}
function updateMediaTargets() {
  if (!NET.media) return;
  const list = S ? S.players.filter((p) => !p.away && !p.ai) : (NET.lobby || []).filter((x) => !x.ai);
  NET.media.setTargets(list.map((x) => x.peerId).filter(Boolean));
}
async function toggleMic() {
  if (!NET.media) return;
  const on = !NET.media.mic;
  try { await NET.media.set({ cam: false, mic: on }); } catch (e) { toast(e.message); }
  const now = NET.media.mic;
  if (NET.mode === 'client') NET.net.send({ t: 'mic', on: now });
  else { const x = S ? S.players[0] : NET.lobby?.[0]; if (x) x.mic = now; pump(); }
  render();
}
function renderAudio() {
  const box = $('audio'); if (!NET.media) { box.innerHTML = ''; return; }
  const want = new Map(NET.media.remote);
  for (const el of [...box.children]) { if (!want.has(el.dataset.peer) || el.srcObject !== want.get(el.dataset.peer)) el.remove(); else want.delete(el.dataset.peer); }
  for (const [id, stream] of want) {
    const a = document.createElement('audio');
    a.autoplay = true; a.setAttribute('playsinline', ''); a.dataset.peer = id; a.srcObject = stream;
    box.append(a); a.play().catch(() => {});
  }
}
// iPads only play sound after a tap, so try again on every tap.
document.addEventListener('pointerdown', () => { for (const a of $('audio').children) if (a.paused) a.play().catch(() => {}); });

// A little "ding" when it becomes your turn in an online game.
let lastDing = '';
function turnDing() {
  if (!online() || !S || S.phase === 'over') return;
  const d = TT.decider(S), key = S.turn + ':' + S.phase + ':' + d;
  if (d === NET.seat && canAct(d) && (S.phase === 'play' || S.phase === 'dispose') && key !== lastDing) {
    lastDing = key;
    try {
      const ac = turnDing.ac || (turnDing.ac = new (window.AudioContext || window.webkitAudioContext)());
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = 880; g.gain.setValueAtTime(0.15, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.4);
      o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.4);
    } catch (e) { /* no sound */ }
    navigator.vibrate?.(80);
  }
}

/* ───────── drawing ───────── */
let toastTimer = 0;
function toast(t) { const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3500); }

function renderHeader() {
  $('speedBtn').textContent = fast ? '🐇' : '🐢';
  $('speedBtn').style.display = NET.mode === 'client' ? 'none' : '';
  const mic = $('micBtn');
  mic.style.display = online() ? '' : 'none';
  mic.textContent = NET.media?.mic ? '🎤' : '🔇';
  mic.classList.toggle('on', !!NET.media?.mic);
  $('roomTag').textContent = online() && NET.code ? '🌐 ' + NET.code : '';
}

function render() {
  sizeBoard(); renderHeader();
  if (!S) { $('board').innerHTML = ''; $('players').innerHTML = ''; $('companies').innerHTML = ''; $('log').innerHTML = ''; $('hand').innerHTML = ''; $('actions').innerHTML = ''; $('msg').innerHTML = ''; $('turnBox').textContent = ''; renderModal(); return; }
  const z = TT.sizes(S), owner = handOwner(), mine = owner != null ? new Set(S.players[owner].tiles) : new Set();
  const d = TT.decider(S), myPlay = canAct(d) && d === owner && S.phase === 'play' && !needCover();

  // board
  let h = '';
  for (let i = 0; i < TT.N; i++) {
    const v = S.board[i]; let cls = 'cell', style = '', txt = label(i);
    if (v === TT.LOOSE) cls += ' loose';
    else if (v >= 0) { cls += ' chain' + (z[v] >= TT.SAFE ? ' safe' : ''); style = `background:${CHAINS[v].color}`; txt = CHAINS[v].emoji; }
    else if (i === selTile && myPlay) cls += ' sel';
    else if (mine.has(i)) cls += ' mine';
    if (i === S.lastTile) cls += ' last';
    h += `<div class="${cls}" style="${style}" data-a="cell" data-v="${i}">${txt}</div>`;
  }
  $('board').innerHTML = h;

  // header
  const cp = S.players[S.cur];
  const yours = online() && S.cur === NET.seat;
  $('turnBox').textContent = S.phase === 'over' ? '🏁 Game over!' : `${yours ? '⭐ Your' : pIcon(cp) + ' ' + cp.name + "'s"} turn · 🧱 ${S.pool.length} tiles left`;

  // players
  $('players').innerHTML = S.players.map((p, k) => {
    const sh = p.shares.map((n, c) => (n ? `<span style="color:${CHAINS[c].color};filter:brightness(1.4)">${CHAINS[c].emoji}${n}</span>` : '')).join('');
    const tags = (online() && k === NET.seat ? ' <span class="you">you</span>' : '') + (p.mic && !p.away ? ' 🎤' : '') + (p.away ? ' <span class="away">away</span>' : '');
    return `<div class="pl ${k === S.cur && S.phase !== 'over' ? 'cur' : ''}"><div style="font-size:24px">${pIcon(p)}</div>
      <div style="flex:1;min-width:0"><div style="display:flex;gap:6px"><span class="nm">${esc(p.name)}${tags}</span><span class="cash">${money(p.cash)}</span></div>
      <div class="sh">${sh || '<span style="opacity:.6">no shares</span>'}</div></div></div>`;
  }).join('');

  // companies
  $('companies').innerHTML = '<tr><th>Company</th><th>Size</th><th>Price</th><th>Left</th></tr>' + CHAINS.map((c, k) =>
    `<tr class="${z[k] ? '' : 'off'}"><td><span class="dot" style="background:${c.color}"></span>${c.emoji} ${c.name} <span style="color:var(--muted);font-size:12px">${tierTxt(k)}</span></td>
     <td>${z[k] ? z[k] + (z[k] >= TT.SAFE ? ' 🔒' : '') : '—'}</td><td>${money(TT.priceAt(k, Math.max(2, z[k])))}</td><td>${TT.bank(S, k)}</td></tr>`).join('');

  $('log').innerHTML = S.log.slice(-30).reverse().map((l) => `<div>${esc(l)}</div>`).join('');

  // hand
  if (owner == null) {
    $('hand').innerHTML = humans().length > 1 ? Array(6).fill('<button class="tile hidden">?</button>').join('') : '';
  } else {
    $('hand').innerHTML = S.players[owner].tiles.slice().sort((a, b) => a - b).map((t) => {
      const a = TT.analyze(S, t), bad = !a.ok;
      const mark = a.dead ? '<small>✖</small>' : a.blocked ? '<small>⏳</small>' : '';
      return `<button class="tile ${bad ? 'bad' : ''} ${t === selTile && myPlay ? 'sel' : ''}" data-a="tile" data-v="${t}" ${myPlay && !bad ? '' : 'disabled'}>${label(t)}${mark}</button>`;
    }).join('');
  }

  // message + actions
  let msg = '', act = '';
  const last = S.log[S.log.length - 1] || '';
  if (S.phase === 'over') msg = '🏁 ' + esc(S.final.why);
  else if (myPlay) {
    msg = `Your turn, ${esc(S.players[d].name)}! Tap a tile to play 👇`;
    if (selTile != null) {
      const a = TT.analyze(S, selTile);
      const what = { single: '', grow: ' (grows a company)', found: ' (starts a company! 🎉)', merge: ' (MERGER! 🤝)' }[a.type];
      act = `<button class="btn go" data-a="place">✅ Place ${label(selTile)}${what}</button>`;
    }
  } else if (S.phase === 'buy' && canAct(d) && !needCover()) {
    const spent = cart.reduce((t, c) => t + TT.price(S, c), 0);
    msg = `🛒 Buy up to 3 shares · You have ${money(cp.cash - spent)}`;
    const act2 = TT.activeChains(S);
    if (!act2.length) msg = 'No companies to buy yet.';
    act = act2.map((c) => `<button class="co" style="background:${CHAINS[c].color};color:${textOn(CHAINS[c].color)}" data-a="buy" data-v="${c}" ${TT.canBuy(S, c, cart) ? '' : 'disabled'}>
      <b>${CHAINS[c].emoji}</b>${money(TT.price(S, c))}<span class="n">${TT.bank(S, c) - cart.filter((x) => x === c).length} left</span></button>`).join('');
    act += `<div id="cart">${cart.map((c, k) => `<button data-a="unbuy" data-v="${k}" aria-label="remove">${CHAINS[c].emoji}✖</button>`).join('')}</div>`;
    act += `<button class="btn go" data-a="done">${cart.length ? `✅ Buy (${money(spent)})` : '✅ Done'}</button>`;
    if (TT.canEnd(S)) act += `<button class="btn warn" data-a="askEnd">🏁 End game</button>`;
  } else if (canAct(d) && !needCover()) msg = esc(last);
  else if (d != null && computerPlays(d)) msg = `🤖 ${esc(S.players[d].name)} is thinking… <span style="color:var(--muted);font-weight:400">${esc(last)}</span>`;
  else if (d != null && online()) msg = `⏳ Waiting for ${esc(S.players[d].name)}… <span style="color:var(--muted);font-weight:400">${esc(last)}</span>`;
  else msg = esc(last);
  $('msg').innerHTML = msg;
  $('actions').innerHTML = act;
  renderModal();
}

function renderModal() {
  let m = '';
  const d = S && TT.decider(S);
  if (NET.lost) m = `<h2>📡 Lost the connection</h2><p>The host's game isn't answering. They may have closed the page.</p><p style="color:var(--muted)">Your seat is saved: tap Reconnect when they're back.</p><div class="row"><button class="btn gray" data-a="leave">🚪 Leave</button><button class="btn go" data-a="reconnect">🔁 Reconnect</button></div>`;
  else if (ui === 'setup' || (!S && !NET.lobby)) m = setupHTML();
  else if (ui === 'help') m = helpHTML();
  else if (ui === 'confirmNew') m = `<h2>Start a new game?</h2><p>This game will be thrown away.</p><div class="row"><button class="btn gray" data-a="close">↩️ Keep playing</button><button class="btn warn" data-a="setup">🔄 New game</button></div>`;
  else if (ui === 'confirmLeave') m = `<h2>🚪 Leave the online game?</h2><p>${NET.mode === 'host' ? 'You are the host: the game ends for everyone.' : 'A computer will play for you. You can come back with the same code.'}</p><div class="row"><button class="btn gray" data-a="close">↩️ Stay</button><button class="btn warn" data-a="leave">🚪 Leave</button></div>`;
  else if (ui === 'confirmEnd') m = `<h2>🏁 End the game?</h2><p>Everyone gets their bonuses and sells all their shares. The richest player wins!</p><div class="row"><button class="btn gray" data-a="close">↩️ Not yet</button><button class="btn warn" data-a="endNow">🏁 End it</button></div>`;
  else if (!S && NET.lobby) m = lobbyHTML();
  else if (S.phase === 'over') m = overHTML();
  else if (needCover()) m = `<h2>🙂 ${esc(S.players[S.cur].name)}'s turn!</h2><p>Pass the iPad to ${esc(S.players[S.cur].name)}.</p><p style="color:var(--muted)">(Everyone else, no peeking at the tiles! 🙈)</p><div class="row"><button class="btn go" data-a="reveal">👀 I'm ${esc(S.players[S.cur].name)}, show my tiles</button></div>`;
  else if (S.phase === 'bonus' && (online() || humans().length)) m = bonusHTML();
  else if (S.phase === 'found' && canAct(d)) {
    const act = new Set(TT.activeChains(S));
    m = `<h2>🎉 You started a new company!</h2><p>Pick which one. You get 1 free share. ($$$ companies cost more but are worth more.)</p><div class="row">` +
      CHAINS.map((c, k) => act.has(k) ? '' : `<button class="co" style="background:${c.color};color:${textOn(c.color)};min-width:120px" data-a="found" data-v="${k}"><b>${c.emoji}</b>${c.name}<span class="n">${tierTxt(k)}</span></button>`).join('') + '</div>';
  } else if (S.phase === 'survivor' && canAct(d)) {
    m = `<h2>🤝 It's a tie!</h2><p>These companies are the same size. Which one should take over the others?</p><div class="row">` +
      S.pending.tied.map((k) => `<button class="co" style="background:${CHAINS[k].color};color:${textOn(CHAINS[k].color)};min-width:130px" data-a="surv" data-v="${k}"><b>${CHAINS[k].emoji}</b>${CHAINS[k].name}</button>`).join('') + '</div>';
  } else if (S.phase === 'dispose' && canAct(d)) m = disposeHTML();
  $('modal').innerHTML = m;
  $('overlay').classList.toggle('show', !!m);
}

function bonusHTML() {
  const mg = S.merge, dch = mg.defuncts[mg.k];
  const rows = mg.bonuses.length ? mg.bonuses.map((b) => `<div class="rank"><span>${pIcon(S.players[b.k])} ${esc(S.players[b.k].name)} <small style="opacity:.7">(${b.kind})</small></span><b>+${money(b.amt)}</b></div>`).join('')
    : '<p>Nobody owned any shares, so no bonus.</p>';
  const ack = bonusAcker();
  const btn = ack == null ? '<p style="color:var(--muted)">⏳ Moving on in a moment…</p>'
    : (ack === 'any' || ack === NET.seat) ? '<div class="row"><button class="btn go" data-a="ackBonus">👍 OK</button></div>'
    : `<p style="color:var(--muted)">⏳ Waiting for ${esc(S.players[ack].name)} to tap OK…</p>`;
  return `<h2>🤝 Merger!</h2><p><b>${cn(mg.surv)}</b> (size ${TT.sizeOf(S, mg.surv)}) swallows <b>${cn(dch)}</b> (size ${mg.dsize}).</p>
    <p>💰 Bonuses for the biggest ${CHAINS[dch].emoji} shareholders:</p>${rows}
    ${mg.order.length ? `<p style="color:var(--muted)">Next, everyone with ${CHAINS[dch].emoji} shares picks: sell, trade, or keep.</p>` : ''}${btn}`;
}

function disposeHTML() {
  const info = TT.disposeInfo(S), key = S.turn + ':' + S.merge.k + ':' + S.merge.j;
  if (!disp || disp.key !== key) disp = { key, sell: info.have, trade: 0 };
  const keep = info.have - disp.sell - disp.trade, D = CHAINS[info.d], V = CHAINS[info.surv];
  const multi = !online() && humans().length > 1;
  return `<h2>${D.emoji} ${D.name} is gone!</h2>
    <p>${multi ? `<b>${esc(info.p.name)}</b>, you` : 'You'} have <b>${info.have}</b> ${D.emoji} shares. What do you want to do with them?</p>
    <div class="step"><span class="lab">💵 Sell for ${money(info.price)}</span><button data-a="dsp" data-v="sell,-1">−</button><span class="v">${disp.sell}</span><button data-a="dsp" data-v="sell,1">+</button></div>
    <div class="step"><span class="lab">🔁 Trade 2 ${D.emoji} → 1 ${V.emoji}</span><button data-a="dsp" data-v="trade,-2">−</button><span class="v">${disp.trade}</span><button data-a="dsp" data-v="trade,2">+</button></div>
    <div class="step"><span class="lab">📦 Keep</span><span class="v" style="min-width:184px">${keep}</span></div>
    <p style="color:var(--muted);font-size:15px">Selling gets ${money(disp.sell * info.price)}. Trading gets ${disp.trade / 2} ${V.emoji} share${disp.trade === 2 ? '' : 's'}.
    Kept shares only count again if ${D.name} starts up again later.${info.maxTrade < info.have - (info.have % 2) ? ` (Only ${info.maxTrade / 2} ${V.emoji} shares left to trade for.)` : ''}</p>
    <div class="row"><button class="btn go" data-a="dspDone">✅ Done</button></div>`;
}

function overHTML() {
  const ranked = S.players.map((p, k) => ({ p, k })).sort((a, b) => b.p.cash - a.p.cash);
  const top = ranked[0].p.cash;
  const bon = S.final.chains.map((c) => c.bonuses.map((b) => `${CHAINS[c.ch].emoji} ${esc(S.players[b.k].name)} +${money(b.amt)}`).join(' · ')).filter(Boolean).join('<br>');
  const again = NET.mode === 'client' ? '<p style="color:var(--muted)">⏳ The host can start another game.</p><div class="row"><button class="btn gray" data-a="close">👀 See board</button><button class="btn gray" data-a="askLeave">🚪 Leave</button></div>'
    : `<div class="row"><button class="btn gray" data-a="close">👀 See board</button><button class="btn go" data-a="${NET.mode === 'host' ? 'lobbyAgain' : 'setup'}">🔄 Play again</button>${NET.mode === 'host' ? '<button class="btn gray" data-a="askLeave">🚪 Leave</button>' : '<a class="btn gray" href="../" style="display:grid;place-items:center;text-decoration:none;color:#fff;border-radius:14px">🏠 Home</a>'}</div>`;
  return `<h2>🏆 ${ranked.filter((r) => r.p.cash === top).map((r) => esc(r.p.name)).join(' & ')} win${ranked[1] && ranked[1].p.cash === top ? '' : 's'}!</h2>
    <p style="color:var(--muted)">${esc(S.final.why)} Final bonuses were paid and all shares were sold.</p>
    ${ranked.map((r, i) => `<div class="rank ${r.p.cash === top ? 'win' : ''}"><span>${['🥇', '🥈', '🥉'][i] || '🎖️'} ${pIcon(r.p)} ${esc(r.p.name)}</span><b>${money(r.p.cash)}</b></div>`).join('')}
    ${bon ? `<p style="font-size:14px;color:var(--muted)">Final bonuses:<br>${bon}</p>` : ''}${again}`;
}

function tabsHTML() {
  return `<div class="tabs"><button class="${setupTab === 'local' ? 'on' : ''}" data-a="tab" data-v="local">📱 On this iPad</button><button class="${setupTab === 'online' ? 'on' : ''}" data-a="tab" data-v="online">🌐 Online</button></div>`;
}
function setupHTML() {
  const back = S && S.phase !== 'over' ? '<button class="btn gray" data-a="close">↩️ Back</button>' : '';
  if (setupTab === 'online') return `<div class="setup">${tabsHTML()}<h2>🌐 Play online</h2>
    <p>Everyone plays on their own iPad, phone or computer, and you can talk with 🎤.</p>
    ${accountHTML()}
    <div class="row"><button class="btn go" data-a="host" ${NET.busy ? 'disabled' : ''}>🏠 Start a room</button></div>
    <p style="margin-top:18px">…or join someone's room:</p>
    <div class="prow"><input data-f="code" value="${esc(form.code)}" placeholder="Room code" maxlength="5" autocapitalize="characters" autocomplete="off" style="text-transform:uppercase;text-align:center;letter-spacing:4px;font-weight:800">
      <button class="btn" data-a="join" ${NET.busy ? 'disabled' : ''}>🔑 Join</button></div>
    ${NET.msg ? `<p class="note">${esc(NET.msg)}</p>` : ''}
    <div class="row">${back}<button class="btn gray" data-a="help">❓ How to play</button></div></div>`;
  return `<div class="setup">${tabsHTML()}<h2>🏢 Tile Tycoon</h2><p>Who's playing? Tap 🤖/🙂 to switch between a computer and a person.</p>
    ${setupCfg.map((p, i) => `<div class="prow"><button class="kind ${p.ai ? 'ai' : 'hu'}" data-a="kind" data-v="${i}">${p.ai ? '🤖 Computer' : '🙂 Person'}</button>
      <input data-i="${i}" value="${esc(p.name)}" maxlength="14" aria-label="Name">
      ${setupCfg.length > 2 ? `<button class="x" data-a="rm" data-v="${i}" aria-label="Remove">✖</button>` : ''}</div>`).join('')}
    <div class="row">${setupCfg.length < 6 ? '<button class="btn gray" data-a="add">➕ Add player</button>' : ''}
      <button class="btn gray" data-a="help">❓ How to play</button>${back}
      <button class="btn go" data-a="start">▶️ Start!</button></div></div>`;
}
function accountHTML() {
  if (account.user) return `<div class="acct">🙂 Playing as <b>${esc(account.user.name)}</b> <button class="btn gray small" data-a="signOut">Sign out</button></div>`;
  const nameRow = `<div class="prow"><span class="lab2">Your name</span><input data-f="name" value="${esc(form.name)}" maxlength="16" placeholder="Name"></div>`;
  if (!account.enabled) return nameRow;
  if (!form.showSignIn) return nameRow + '<p style="font-size:15px;color:var(--muted)">Have a Pinochle account? <button class="link" data-a="showSignIn">🔑 Sign in with it</button></p>';
  return `<div class="acct"><p style="margin:0 0 6px">🔑 Sign in with your family games account (the same one as Pinochle)</p>
    <div class="prow"><input data-f="signName" value="${esc(form.signName)}" maxlength="20" placeholder="Name"><input data-f="pin" type="password" inputmode="numeric" value="${esc(form.pin)}" placeholder="PIN"></div>
    <div class="row" style="margin-top:6px"><button class="btn gray small" data-a="hideSignIn">Cancel</button><button class="btn small" data-a="signIn" data-v="0">Sign in</button><button class="btn gray small" data-a="signIn" data-v="1">New account</button></div></div>`;
}
function lobbyHTML() {
  const L = NET.lobby, host = NET.mode === 'host';
  const rows = L.map((x, i) => `<div class="prow lob"><span style="font-size:26px">${x.ai ? '🤖' : '🙂'}</span><span class="nm2">${esc(x.name)}${i === 0 ? ' <span class="you">host</span>' : ''}${i === NET.seat ? ' <span class="you">you</span>' : ''}${x.mic ? ' 🎤' : ''}</span>
    ${host && x.ai ? `<button class="x" data-a="lobbyRm" data-v="${i}" aria-label="Remove">✖</button>` : ''}</div>`).join('');
  return `<h2>🌐 Room code</h2><div class="code">${esc(NET.code)}</div>
    <p>Others open <b>James Games → Tile Tycoon → 🌐 Online</b> and type this code, or open the link.</p>
    <div class="row" style="margin-top:4px"><button class="btn gray small" data-a="share">📤 Share link</button>
      <button class="btn ${NET.media?.mic ? 'go' : 'gray'} small" data-a="mic">${NET.media?.mic ? '🎤 Mic is on' : '🔇 Turn on mic'}</button></div>
    <div style="margin:14px 0">${rows}</div>
    ${host ? `<div class="row">${L.length < MAX_PLAYERS ? '<button class="btn gray" data-a="lobbyAdd">➕ Add computer</button>' : ''}<button class="btn go" data-a="startOnline" ${L.length < 2 ? 'disabled' : ''}>▶️ Start!</button></div>`
      : `<p style="color:var(--muted)">⏳ Waiting for ${esc(L[0]?.name || 'the host')} to start…</p>`}
    <div class="row"><button class="btn gray small" data-a="askLeave">🚪 Leave</button></div>`;
}

function helpHTML() {
  return `<div class="help"><h2 style="text-align:center">❓ How to play</h2><ul>
  <li>🎯 <b>Goal:</b> have the most money at the end.</li>
  <li>🧱 <b>Your turn:</b> place one of your tiles on its matching spot (tile <b>5C</b> goes in column 5, row C). Then buy up to <b>3 shares</b> and you get a new tile.</li>
  <li>🎉 <b>Start a company:</b> put a tile next to a lonely grey tile. You pick the company and get a free share.</li>
  <li>📈 <b>Grow:</b> tiles touching a company join it. Bigger companies have more expensive shares.</li>
  <li>🤝 <b>Merger:</b> a tile that joins two companies makes the bigger one swallow the smaller one. The players with the <b>most</b> and <b>2nd most</b> shares of the small company get a cash bonus! Then everyone with those shares picks: 💵 sell them, 🔁 trade 2 for 1 share of the big company, or 📦 keep them.</li>
  <li>🔒 <b>Safe:</b> a company with 11 or more tiles can't be swallowed. A tile that would join two safe companies can never be played (✖), and it gets swapped for a new one.</li>
  <li>⏳ You can't start an 8th company, so that tile waits until a spot opens up.</li>
  <li>🏁 <b>The end:</b> when one company has 41+ tiles, or every company has 11+, a player can end the game on their turn. Everyone gets bonuses for every company, sells all their shares, and the richest player wins!</li>
  <li>🌐 <b>Online:</b> one person taps <b>Start a room</b> and shares the code. Everyone else taps <b>Join</b> on their own device. Tap 🔇 to turn your mic on and talk. The host keeps their page open; if someone leaves, a computer plays for them until they come back.</li>
  <li>💡 <b>Tip:</b> try to own the most shares of small companies that are about to be swallowed.</li>
  </ul><div class="row"><button class="btn go" data-a="${S || NET.lobby ? 'close' : 'setup'}">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
async function act(a, v) {
  const n = +v;
  switch (a) {
    case 'cell': if (n === selTile) return act('place'); if (handOwner() != null && S.players[handOwner()].tiles.includes(n)) return act('tile', v); return;
    case 'tile': if (S.phase !== 'play' || !TT.analyze(S, n).ok || handOwner() !== S.cur || !canAct(S.cur)) return; selTile = selTile === n ? null : n; render(); return;
    case 'place': { if (selTile == null || S.phase !== 'play' || handOwner() !== S.cur) return; const t = selTile; selTile = null; cart = []; doAction({ t: 'place', tile: t }); return; }
    case 'buy': if (TT.canBuy(S, n, cart)) cart.push(n); render(); return;
    case 'unbuy': cart.splice(n, 1); render(); return;
    case 'done': { if (S.phase !== 'buy') return; const c = cart; cart = []; doAction({ t: 'buy', cart: c, end: false }); return; }
    case 'askEnd': ui = 'confirmEnd'; render(); return;
    case 'endNow': { ui = null; const c = cart; cart = []; doAction({ t: 'buy', cart: c, end: true }); return; }
    case 'found': doAction({ t: 'found', ch: n }); return;
    case 'surv': doAction({ t: 'surv', ch: n }); return;
    case 'ackBonus': doAction({ t: 'ackBonus' }); return;
    case 'dsp': {
      const [f, dlt] = v.split(','), info = TT.disposeInfo(S), x = disp[f] + +dlt;
      if (x < 0) return;
      if (f === 'trade' && (x > info.maxTrade || x + disp.sell > info.have)) { if (x <= info.maxTrade && disp.sell >= 2) { disp.sell -= 2; disp.trade = x; } else return; }
      else if (f === 'sell' && x + disp.trade > info.have) return;
      else disp[f] = x;
      render(); return;
    }
    case 'dspDone': { const x = disp; disp = null; doAction({ t: 'dispose', sell: x.sell, trade: x.trade }); return; }
    case 'reveal': revealed = S.cur; render(); return;
    case 'help': ui = 'help'; render(); return;
    case 'close': ui = null; render(); return;
    case 'setup': if (online()) { ui = 'confirmLeave'; render(); return; } ui = 'setup'; NET.msg = ''; render(); return;
    case 'tab': setupTab = v; NET.msg = ''; render(); return;
    case 'kind': setupCfg[n].ai = !setupCfg[n].ai;
      if (setupCfg[n].ai && /^Player \d$/.test(setupCfg[n].name)) setupCfg[n].name = BOT_NAMES.find((b) => !setupCfg.some((p) => p.name === b)) || 'Bot';
      else if (!setupCfg[n].ai && BOT_NAMES.includes(setupCfg[n].name)) setupCfg[n].name = 'Player ' + (n + 1);
      render(); return;
    case 'rm': setupCfg.splice(n, 1); render(); return;
    case 'add': setupCfg.push({ name: BOT_NAMES.find((b) => !setupCfg.some((p) => p.name === b)) || 'Bot', ai: true }); render(); return;
    case 'start': {
      setupCfg.forEach((p, i) => { p.name = (p.name || '').trim() || (p.ai ? 'Bot ' + (i + 1) : 'Player ' + (i + 1)); });
      localStorage.setItem(SETUP_KEY, JSON.stringify(setupCfg));
      S = TT.newGame(setupCfg); ui = null; selTile = null; cart = []; revealed = -1; disp = null; pump(); return;
    }
    // online
    case 'host': rememberName(); hostGame(); return;
    case 'join': rememberName(); joinGame(form.code); return;
    case 'reconnect': joinGame(NET.code || new URLSearchParams(location.search).get('join')); return;
    case 'askLeave': ui = 'confirmLeave'; render(); return;
    case 'leave': ui = null; leaveOnline(); return;
    case 'mic': toggleMic(); return;
    case 'share': {
      const link = shareLink();
      try {
        if (navigator.share) await navigator.share({ title: 'Tile Tycoon', text: `Join my Tile Tycoon game! Room code ${NET.code}`, url: link });
        else { await navigator.clipboard.writeText(link); toast('Link copied! 📋'); }
      } catch (e) { /* cancelled */ }
      return;
    }
    case 'lobbyAdd': if (NET.lobby.length < MAX_PLAYERS) NET.lobby.push(lobbySeat({ name: BOT_NAMES.find((b) => !NET.lobby.some((p) => p.name === b)) || 'Bot', ai: true })); pump(); return;
    case 'lobbyRm': if (NET.lobby[n]?.ai) { NET.lobby.splice(n, 1); for (const [c, s] of NET.net.conns) if (s > n) NET.net.conns.set(c, s - 1); } pump(); return;
    case 'startOnline': startOnline(); return;
    case 'lobbyAgain': backToLobby(); return;
    case 'showSignIn': form.showSignIn = true; form.signName = form.signName || form.name; render(); return;
    case 'hideSignIn': form.showSignIn = false; render(); return;
    case 'signIn':
      NET.msg = n ? 'Making your account…' : 'Signing in…'; render();
      try { await signIn(form.signName, form.pin, !!n); form.pin = ''; form.showSignIn = false; NET.msg = `Hi ${account.user?.name}! 👋`; }
      catch (e) { NET.msg = e.message || String(e); }
      render(); return;
    case 'signOut': try { await signOut(); } catch (e) { /* */ } NET.msg = ''; render(); return;
  }
}
function rememberName() { if (form.name.trim()) localStorage.setItem(NAME_KEY, form.name.trim()); }
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (el && !el.disabled) act(el.dataset.a, el.dataset.v);
});
document.addEventListener('input', (e) => {
  const i = e.target.dataset.i, f = e.target.dataset.f;
  if (i != null) setupCfg[+i].name = e.target.value;
  if (f) form[f] = f === 'code' ? e.target.value.toUpperCase() : e.target.value;
});
$('helpBtn').onclick = () => act('help');
$('newBtn').onclick = () => { ui = online() ? 'confirmLeave' : S && S.phase !== 'over' ? 'confirmNew' : 'setup'; render(); };
$('speedBtn').onclick = () => { fast = !fast; localStorage.setItem(FAST_KEY, fast ? '1' : '0'); render(); };
$('micBtn').onclick = () => toggleMic();

function sizeBoard() {
  const wrap = $('boardWrap'), phone = innerWidth <= 900;
  const w = wrap.clientWidth - 20 - 12 - 33, hgt = phone ? 1e9 : wrap.clientHeight - 8 - 12 - 24;
  const cell = Math.max(22, Math.min(80, Math.floor(Math.min(w / 12, hgt / 9))));
  document.documentElement.style.setProperty('--cell', cell + 'px');
}
addEventListener('resize', render);
// Closing or leaving the page: hang up straight away so the others notice quickly.
addEventListener('pagehide', () => { try { NET.net?.close(); } catch (e) { /* */ } });

// Start: re-open an online room after a reload, rejoin a room from a link, or resume this device's game.
const q = new URLSearchParams(location.search);
const savedOnline = loadJSON(ONLINE_KEY), saved = loadJSON(KEY);
if (q.get('host') && savedOnline && savedOnline.online?.code === q.get('host') && savedOnline.phase !== 'over') {
  hostGame(savedOnline);
} else if (q.get('join')) {
  setupTab = 'online'; ui = 'setup'; form.code = q.get('join').toUpperCase();
  if (myName()) joinGame(form.code); else { NET.msg = 'Type your name, then tap Join.'; render(); }
} else {
  if (saved && saved.v === 1 && saved.phase !== 'over') S = saved; else ui = 'setup';
  pump();
}
window.__tt = { get S() { return S; }, set S(v) { S = v; }, pump, NET };
