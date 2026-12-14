// Tile Tycoon screen and controls. The rules live in engine.js (window.TT).
'use strict';
const KEY = 'tileTycoon.v1', SETUP_KEY = 'tileTycoon.setup', FAST_KEY = 'tileTycoon.fast';
const $ = (id) => document.getElementById(id);
const { CHAINS, money, cn, label } = TT;
const BOT_NAMES = ['Robo Rita', 'Bolt', 'Pixel', 'Gizmo', 'Sprocket'];

let S = null;               // the saved game
let selTile = null, cart = [], revealed = -1, disp = null, timer = 0;
let ui = null;              // which extra screen is open: 'setup' | 'help' | 'confirmNew' | 'confirmEnd' | null
let fast = localStorage.getItem(FAST_KEY) === '1';
let setupCfg = loadJSON(SETUP_KEY) || [{ name: 'Player 1', ai: false }, { name: 'Robo Rita', ai: true }, { name: 'Bolt', ai: true }, { name: 'Pixel', ai: true }];

function loadJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
function save() { try { if (S) localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const humans = () => (S ? S.players.map((p, k) => (p.ai ? -1 : k)).filter((k) => k >= 0) : []);
const isHuman = (k) => k != null && S.players[k] && !S.players[k].ai;
const textOn = (hex) => (hex === '#e0a800' || hex === '#15aabf' || hex === '#f08c00' ? '#14213d' : '#fff');
const tierTxt = (c) => ['$', '$$', '$$$'][CHAINS[c].tier];

// Whose tiles are shown? With one person playing, always theirs. With several people, only
// the person whose turn it is, after they tap "I'm ready".
function handOwner() {
  const h = humans();
  if (h.length === 1) return h[0];
  if (h.length > 1 && isHuman(S.cur) && revealed === S.cur && ['play', 'found', 'survivor', 'buy'].includes(S.phase)) return S.cur;
  return null;
}
const needCover = () => humans().length > 1 && isHuman(S.cur) && revealed !== S.cur && ['play', 'buy'].includes(S.phase);

/* ───────── game loop ───────── */
function pump() {
  clearTimeout(timer); save(); render();
  if (!S || S.phase === 'over') return;
  const wait = fast ? 350 : 1100;
  const d = TT.decider(S);
  if (S.phase === 'bonus') {
    if (!humans().length) timer = setTimeout(() => { TT.ackBonus(S); pump(); }, wait);
    return;
  }
  if (!isHuman(d)) timer = setTimeout(function go() {
    if (ui === 'help') { timer = setTimeout(go, 400); return; }
    TT.aiAct(S); pump();
  }, wait);
}

/* ───────── drawing ───────── */
function render() {
  sizeBoard();
  if (!S) { $('board').innerHTML = ''; renderModal(); return; }
  const z = TT.sizes(S), owner = handOwner(), mine = owner != null ? new Set(S.players[owner].tiles) : new Set();
  const d = TT.decider(S), myPlay = isHuman(d) && d === owner && S.phase === 'play' && !needCover();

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
  $('turnBox').textContent = S.phase === 'over' ? '🏁 Game over!' : `${cp.ai ? '🤖' : '🙂'} ${cp.name}'s turn · 🧱 ${S.pool.length} tiles left`;
  $('speedBtn').textContent = fast ? '🐇' : '🐢';

  // players
  $('players').innerHTML = S.players.map((p, k) => {
    const sh = p.shares.map((n, c) => (n ? `<span style="color:${CHAINS[c].color};filter:brightness(1.4)">${CHAINS[c].emoji}${n}</span>` : '')).join('');
    return `<div class="pl ${k === S.cur && S.phase !== 'over' ? 'cur' : ''}"><div style="font-size:24px">${p.ai ? '🤖' : '🙂'}</div>
      <div style="flex:1;min-width:0"><div style="display:flex;gap:6px"><span class="nm">${esc(p.name)}</span><span class="cash">${money(p.cash)}</span></div>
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
    msg = `Your turn, ${esc(cp.name)}! Tap a tile to play 👇`;
    if (selTile != null) {
      const a = TT.analyze(S, selTile);
      const what = { single: '', grow: ' (grows a company)', found: ' (starts a company! 🎉)', merge: ' (MERGER! 🤝)' }[a.type];
      act = `<button class="btn go" data-a="place">✅ Place ${label(selTile)}${what}</button>`;
    }
  } else if (S.phase === 'buy' && isHuman(d) && !needCover()) {
    const spent = cart.reduce((t, c) => t + TT.price(S, c), 0);
    msg = `🛒 Buy up to 3 shares · You have ${money(cp.cash - spent)}`;
    const act2 = TT.activeChains(S);
    if (!act2.length) msg = 'No companies to buy yet.';
    act = act2.map((c) => `<button class="co" style="background:${CHAINS[c].color};color:${textOn(CHAINS[c].color)}" data-a="buy" data-v="${c}" ${TT.canBuy(S, c, cart) ? '' : 'disabled'}>
      <b>${CHAINS[c].emoji}</b>${money(TT.price(S, c))}<span class="n">${TT.bank(S, c) - cart.filter((x) => x === c).length} left</span></button>`).join('');
    act += `<div id="cart">${cart.map((c, k) => `<button data-a="unbuy" data-v="${k}" aria-label="remove">${CHAINS[c].emoji}✖</button>`).join('')}</div>`;
    act += `<button class="btn go" data-a="done">${cart.length ? `✅ Buy (${money(spent)})` : '✅ Done'}</button>`;
    if (TT.canEnd(S)) act += `<button class="btn warn" data-a="askEnd">🏁 End game</button>`;
  } else if (isHuman(d) && !needCover()) msg = esc(last);
  else if (!isHuman(d) && d != null) msg = `🤖 ${esc(S.players[d].name)} is thinking… <span style="color:var(--muted);font-weight:400">${esc(last)}</span>`;
  else msg = esc(last);
  $('msg').innerHTML = msg;
  $('actions').innerHTML = act;
  renderModal();
}

function renderModal() {
  let m = '';
  const d = S && TT.decider(S);
  if (ui === 'setup' || !S) m = setupHTML();
  else if (ui === 'help') m = helpHTML();
  else if (ui === 'confirmNew') m = `<h2>Start a new game?</h2><p>This game will be thrown away.</p><div class="row"><button class="btn gray" data-a="close">↩️ Keep playing</button><button class="btn warn" data-a="setup">🔄 New game</button></div>`;
  else if (ui === 'confirmEnd') m = `<h2>🏁 End the game?</h2><p>Everyone gets their bonuses and sells all their shares. The richest player wins!</p><div class="row"><button class="btn gray" data-a="close">↩️ Not yet</button><button class="btn warn" data-a="endNow">🏁 End it</button></div>`;
  else if (S.phase === 'over') m = overHTML();
  else if (needCover()) m = `<h2>🙂 ${esc(S.players[S.cur].name)}'s turn!</h2><p>Pass the iPad to ${esc(S.players[S.cur].name)}.</p><p style="color:var(--muted)">(Everyone else, no peeking at the tiles! 🙈)</p><div class="row"><button class="btn go" data-a="reveal">👀 I'm ${esc(S.players[S.cur].name)}, show my tiles</button></div>`;
  else if (S.phase === 'bonus' && humans().length) m = bonusHTML();
  else if (S.phase === 'found' && isHuman(d)) {
    const act = new Set(TT.activeChains(S));
    m = `<h2>🎉 You started a new company!</h2><p>Pick which one. You get 1 free share. ($$$ companies cost more but are worth more.)</p><div class="row">` +
      CHAINS.map((c, k) => act.has(k) ? '' : `<button class="co" style="background:${c.color};color:${textOn(c.color)};min-width:120px" data-a="found" data-v="${k}"><b>${c.emoji}</b>${c.name}<span class="n">${tierTxt(k)}</span></button>`).join('') + '</div>';
  } else if (S.phase === 'survivor' && isHuman(d)) {
    m = `<h2>🤝 It's a tie!</h2><p>These companies are the same size. Which one should take over the others?</p><div class="row">` +
      S.pending.tied.map((k) => `<button class="co" style="background:${CHAINS[k].color};color:${textOn(CHAINS[k].color)};min-width:130px" data-a="surv" data-v="${k}"><b>${CHAINS[k].emoji}</b>${CHAINS[k].name}</button>`).join('') + '</div>';
  } else if (S.phase === 'dispose' && isHuman(d)) m = disposeHTML();
  $('modal').innerHTML = m;
  $('overlay').classList.toggle('show', !!m);
}

function bonusHTML() {
  const mg = S.merge, dch = mg.defuncts[mg.k];
  const rows = mg.bonuses.length ? mg.bonuses.map((b) => `<div class="rank"><span>${S.players[b.k].ai ? '🤖' : '🙂'} ${esc(S.players[b.k].name)} <small style="opacity:.7">(${b.kind})</small></span><b>+${money(b.amt)}</b></div>`).join('')
    : '<p>Nobody owned any shares, so no bonus.</p>';
  return `<h2>🤝 Merger!</h2><p><b>${cn(mg.surv)}</b> (size ${TT.sizeOf(S, mg.surv)}) swallows <b>${cn(dch)}</b> (size ${mg.dsize}).</p>
    <p>💰 Bonuses for the biggest ${CHAINS[dch].emoji} shareholders:</p>${rows}
    ${mg.order.length ? `<p style="color:var(--muted)">Next, everyone with ${CHAINS[dch].emoji} shares picks: sell, trade, or keep.</p>` : ''}
    <div class="row"><button class="btn go" data-a="ackBonus">👍 OK</button></div>`;
}

function disposeHTML() {
  const info = TT.disposeInfo(S), key = S.merge.k + ':' + S.merge.j;
  if (!disp || disp.key !== key) disp = { key, sell: info.have, trade: 0 };
  const keep = info.have - disp.sell - disp.trade, D = CHAINS[info.d], V = CHAINS[info.surv];
  const multi = humans().length > 1;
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
  return `<h2>🏆 ${ranked.filter((r) => r.p.cash === top).map((r) => esc(r.p.name)).join(' & ')} win${ranked[1] && ranked[1].p.cash === top ? '' : 's'}!</h2>
    <p style="color:var(--muted)">${esc(S.final.why)} Final bonuses were paid and all shares were sold.</p>
    ${ranked.map((r, i) => `<div class="rank ${r.p.cash === top ? 'win' : ''}"><span>${['🥇', '🥈', '🥉'][i] || '🎖️'} ${r.p.ai ? '🤖' : '🙂'} ${esc(r.p.name)}</span><b>${money(r.p.cash)}</b></div>`).join('')}
    ${bon ? `<p style="font-size:14px;color:var(--muted)">Final bonuses:<br>${bon}</p>` : ''}
    <div class="row"><button class="btn gray" data-a="close">👀 See board</button><button class="btn go" data-a="setup">🔄 Play again</button><a class="btn gray" href="../" style="display:grid;place-items:center;text-decoration:none;color:#fff;border-radius:14px">🏠 Home</a></div>`;
}

function setupHTML() {
  return `<div class="setup"><h2>🏢 Tile Tycoon</h2><p>Who's playing? Tap 🤖/🙂 to switch between a computer and a person.</p>
    ${setupCfg.map((p, i) => `<div class="prow"><button class="kind ${p.ai ? 'ai' : 'hu'}" data-a="kind" data-v="${i}">${p.ai ? '🤖 Computer' : '🙂 Person'}</button>
      <input data-i="${i}" value="${esc(p.name)}" maxlength="14" aria-label="Name">
      ${setupCfg.length > 2 ? `<button class="x" data-a="rm" data-v="${i}" aria-label="Remove">✖</button>` : ''}</div>`).join('')}
    <div class="row">${setupCfg.length < 6 ? '<button class="btn gray" data-a="add">➕ Add player</button>' : ''}
      <button class="btn gray" data-a="help">❓ How to play</button>
      ${S && S.phase !== 'over' ? '<button class="btn gray" data-a="close">↩️ Back</button>' : ''}
      <button class="btn go" data-a="start">▶️ Start!</button></div></div>`;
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
  <li>💡 <b>Tip:</b> try to own the most shares of small companies that are about to be swallowed.</li>
  </ul><div class="row"><button class="btn go" data-a="${S ? 'close' : 'setup'}">👍 Got it</button></div></div>`;
}

/* ───────── input ───────── */
function act(a, v) {
  const n = +v;
  switch (a) {
    case 'cell': if (n === selTile) return act('place'); if (handOwner() != null && S.players[handOwner()].tiles.includes(n)) return act('tile', v); return;
    case 'tile': if (S.phase !== 'play' || !TT.analyze(S, n).ok || handOwner() !== S.cur) return; selTile = selTile === n ? null : n; render(); return;
    case 'place': if (selTile == null || S.phase !== 'play' || handOwner() !== S.cur) return; TT.playTile(S, selTile); selTile = null; cart = []; pump(); return;
    case 'buy': if (TT.canBuy(S, n, cart)) cart.push(n); render(); return;
    case 'unbuy': cart.splice(n, 1); render(); return;
    case 'done': if (S.phase !== 'buy') return; TT.buyAndEnd(S, cart, false); cart = []; pump(); return;
    case 'askEnd': ui = 'confirmEnd'; render(); return;
    case 'endNow': ui = null; TT.buyAndEnd(S, cart, true); cart = []; pump(); return;
    case 'found': TT.foundChain(S, n); pump(); return;
    case 'surv': TT.chooseSurvivor(S, n); pump(); return;
    case 'ackBonus': TT.ackBonus(S); pump(); return;
    case 'dsp': {
      const [f, dlt] = v.split(','), info = TT.disposeInfo(S), x = disp[f] + +dlt;
      if (x < 0) return;
      if (f === 'trade' && (x > info.maxTrade || x + disp.sell > info.have)) { if (x <= info.maxTrade && disp.sell >= 2) { disp.sell -= 2; disp.trade = x; } else return; }
      else if (f === 'sell' && x + disp.trade > info.have) return;
      else disp[f] = x;
      render(); return;
    }
    case 'dspDone': TT.dispose(S, disp.sell, disp.trade); disp = null; pump(); return;
    case 'reveal': revealed = S.cur; render(); return;
    case 'help': ui = 'help'; render(); return;
    case 'close': ui = null; render(); return;
    case 'setup': ui = 'setup'; render(); return;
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
  }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (el && !el.disabled) act(el.dataset.a, el.dataset.v);
});
document.addEventListener('input', (e) => { const i = e.target.dataset.i; if (i != null) setupCfg[+i].name = e.target.value; });
$('helpBtn').onclick = () => act('help');
$('newBtn').onclick = () => { ui = S && S.phase !== 'over' ? 'confirmNew' : 'setup'; render(); };
$('speedBtn').onclick = () => { fast = !fast; localStorage.setItem(FAST_KEY, fast ? '1' : '0'); render(); };

function sizeBoard() {
  const wrap = $('boardWrap'), phone = innerWidth <= 900;
  const w = wrap.clientWidth - 20 - 12 - 33, hgt = phone ? 1e9 : wrap.clientHeight - 8 - 12 - 24;
  const cell = Math.max(22, Math.min(80, Math.floor(Math.min(w / 12, hgt / 9))));
  document.documentElement.style.setProperty('--cell', cell + 'px');
}
addEventListener('resize', render);

// Resume a saved game, or show the setup screen.
const saved = loadJSON(KEY);
if (saved && saved.v === 1 && saved.phase !== 'over') S = saved;
else ui = 'setup';
pump();
window.__tt = { get S() { return S; }, set S(v) { S = v; }, pump };
