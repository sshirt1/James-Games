// Franchise Frenzy: the screen. The rules live in engine.js (window.FF).
(function () {
  'use strict';
  const SAVE_KEY = 'franchiseFrenzy.v1';
  const $ = (id) => document.getElementById(id);
  const { fmt, fmtTime } = FF;

  // ── Save / load ──
  function load() {
    try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); if (s && s.v === 1 && Array.isArray(s.stations)) return s; } catch (e) { /* bad save */ }
    return null;
  }
  let S = load() || FF.newGame();
  function save() { S.last = Date.now(); try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } }

  // ── Little helpers ──
  let toastTimer = 0;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.remove('hidden'); t.style.opacity = 1; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.style.opacity = 0; setTimeout(() => t.classList.add('hidden'), 300); }, 2200); }
  function sheet(html, onClose) {
    $('sheet').innerHTML = `<button class="x" data-close aria-label="Close">✕</button>` + html;
    $('overlay').classList.remove('hidden');
    $('overlay').onclick = (e) => { if (e.target === $('overlay') || e.target.closest('[data-close]')) { closeSheet(); onClose && onClose(); } };
  }
  function closeSheet() { $('overlay').classList.add('hidden'); $('sheet').innerHTML = ''; sheetKind = null; }
  let sheetKind = null; // which sheet is open, so it can refresh itself
  const info = () => FF.levelInfo(S.level);
  const stInfo = (k) => FF.stationInfo(S.level, k);

  // ── The field of money makers ──
  let tiles = [];
  function buildField() {
    const li = info();
    document.documentElement.style.setProperty('--f1', li.sport.field[0]);
    document.documentElement.style.setProperty('--f2', li.sport.field[1]);
    $('lvEmoji').textContent = li.sport.emoji;
    $('lvTeam').textContent = li.team;
    $('lvLeague').textContent = `Level ${S.level + 1} · ${li.league.emoji} ${li.league.name}`;
    $('fieldTitle').textContent = `${li.sport.emoji} ${li.team} ${li.sport.name}`;
    const grid = $('grid'); grid.innerHTML = '';
    tiles = S.stations.map((_, k) => {
      const el = document.createElement('div'); el.className = 'st'; el.dataset.k = k;
      grid.appendChild(el);
      return { el, state: '' };
    });
    renderTiles(true);
    renderTasks();
  }

  function tileHTML(k) {
    const s = stInfo(k), st = S.stations[k];
    if (st.lv <= 0) {
      const c = FF.costOf(S.level, k, 0, 1);
      return `<div class="st-top"><span class="em">${s.emoji}</span><div><b>${s.name}</b><small>🔒 Not open yet</small></div></div>
        <button class="lockbtn" data-open="${k}">🔓 Open · 🪙 <span data-f="opencost">${fmt(c)}</span></button>`;
    }
    return `<div class="st-top"><span class="em">${s.emoji}</span><div><b>${s.name}</b><small data-f="lv"></small></div><span class="coachbadge" data-f="coach"></span></div>
      <button class="tapzone" data-tap="${k}"><span class="fill" data-f="fill"></span><span class="txt"><span data-f="profit"></span><span data-f="time"></span></span></button>
      <div class="ms"><span data-f="msTxt"></span><span class="meter"><i data-f="msBar"></i></span></div>
      <div class="st-btns"><button class="up" data-buy="${k}"><span data-f="upTxt"></span><small data-f="upCost"></small></button>
        <button class="hire" data-hire="${k}" data-f="hireBtn">🧢 Coach<small>🪙 ${fmt(FF.coachCost(S.level, k))}</small></button></div>`;
  }

  function renderTiles(force) {
    const mults = FF.cardMults(S.cards), hype = Date.now() < S.hypeUntil ? 2 : 1;
    const firstLocked = S.stations.findIndex((st) => st.lv <= 0);
    tiles.forEach((t, k) => {
      const st = S.stations[k], state = st.lv > 0 ? 'open' : 'locked';
      if (force || state !== t.state) {
        t.state = state; t.el.className = 'st' + (state === 'locked' ? ' locked' + (k > firstLocked ? ' hiddenlock' : '') : '');
        t.el.innerHTML = tileHTML(k);
        t.f = {}; t.el.querySelectorAll('[data-f]').forEach((n) => { t.f[n.dataset.f] = n; });
      }
      if (state === 'locked') {
        t.el.classList.toggle('hiddenlock', k > firstLocked);
        const btn = t.el.querySelector('.lockbtn'); btn.disabled = S.coins < FF.costOf(S.level, k, 0, 1);
        return;
      }
      const s = FF.STATIONS[k], f = t.f, profit = FF.profitAt(S.level, k, st.lv, mults) * hype;
      const nm = FF.nextMilestone(st.lv), prevM = [0, ...FF.MILESTONES].filter((m) => m <= st.lv).pop();
      f.lv.textContent = `Level ${st.lv}` + (FF.milestonesHit(st.lv) ? ` · ⭐×${2 ** FF.milestonesHit(st.lv)}` : '');
      f.coach.textContent = st.coach ? '🧢' : '';
      f.profit.textContent = '🪙 ' + fmt(profit);
      const fast = st.coach && s.time < 0.35;
      const zone = f.fill.parentNode;
      zone.classList.toggle('idle', !st.coach && !st.run);
      zone.classList.toggle('fast', fast);
      f.time.textContent = !st.coach && !st.run ? '👆 TAP!' : fmtTime((1 - st.prog) * s.time * 1000);
      f.fill.style.transform = `scaleX(${fast ? 1 : st.run || st.coach ? st.prog : 0})`;
      f.msTxt.textContent = nm ? `⭐ ×2 at ${nm}` : '⭐ Max stars!';
      f.msBar.style.width = nm ? Math.min(100, (st.lv - prevM) / (nm - prevM) * 100) + '%' : '100%';
      const n = FF.buyCount(S, k), c = FF.costOf(S.level, k, st.lv, n);
      f.upTxt.textContent = `⬆️ +${n}`;
      f.upCost.textContent = '🪙 ' + fmt(c);
      t.el.querySelector('.up').disabled = S.coins < c * (1 - 1e-9);
      f.hireBtn.classList.toggle('hidden', st.coach);
      f.hireBtn.disabled = S.coins < FF.coachCost(S.level, k);
    });
  }

  // ── Tasks ──
  function taskText(task) {
    const s = task.s != null ? stInfo(task.s) : null;
    switch (task.t) {
      case 'earn': return ['🪙', `Earn ${fmt(task.n)} coins`];
      case 'open': return [s.emoji, `Open the ${s.name}`];
      case 'coach': return ['🧢', `Hire a coach for the ${s.emoji} ${s.name}`];
      case 'level': return [s.emoji, `${s.name} to level ${task.n}`];
    }
    return ['❓', ''];
  }
  let taskSig = '';
  function renderTasks() {
    const li = info();
    if (FF.finishedAll(S)) {
      $('tasks').innerHTML = `<p style="font-size:18px">🏆 You won every league! You're the champion of the world!</p><p>Keep growing your team just for fun. More levels may come soon!</p>`;
      $('winArea').innerHTML = ''; $('lvMeter').style.width = '100%'; $('lvCount').textContent = `🏆 ${S.trophies} trophies`; taskSig = 'champ'; return;
    }
    const vis = FF.visibleTasks(S), done = S.claimed.filter(Boolean).length, total = li.tasks.length;
    const sig = vis.map((i) => i + ':' + FF.taskDone(S, li.tasks[i])).join(',') + '|' + done;
    $('lvMeter').style.width = (done / total * 100) + '%';
    $('lvCount').textContent = `${done} of ${total} tasks done · 🏆 ${S.trophies}`;
    if (sig !== taskSig) {
      taskSig = sig;
      $('tasks').innerHTML = vis.map((i) => {
        const task = li.tasks[i], [ic, txt] = taskText(task), ok = FF.taskDone(S, task), r = FF.taskReward(S.level, i);
        return `<div class="task" data-task="${i}"><div class="ti">${ic}</div><div class="tt">${txt}<div class="meter"><i data-tm="${i}"></i></div></div>
          <button class="${ok ? 'go' : ''}" data-claim="${i}">${ok ? '✅ Get' : ''}<br>💎${r.gems}${r.box ? ' 🎁' : ''}</button></div>`;
      }).join('');
      $('winArea').innerHTML = FF.levelComplete(S) ? `<button class="winbtn" id="winBtn">🏆 Win the season!</button>` : '';
    }
    vis.forEach((i) => { const m = document.querySelector(`[data-tm="${i}"]`); if (m) m.style.width = FF.taskProgress(S, li.tasks[i]) * 100 + '%'; });
  }
  function claim(i) {
    const task = info().tasks[i];
    if (!FF.taskDone(S, task)) { pointAt(task); return; }
    const r = FF.claimTask(S, i); if (!r) return;
    toast(`✅ Task done! +💎${r.gems}` + (r.box ? ' and a 🎁 Locker Box!' : ''));
    save(); renderTasks(); renderTop();
  }
  // Tapping a task that isn't done yet shows where to go.
  function pointAt(task) {
    const k = task.t === 'earn' ? S.stations.findIndex((st) => st.lv > 0 && !st.coach) : task.s;
    const t = tiles[k >= 0 ? k : 0]; if (!t) return;
    t.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    t.el.classList.remove('flash'); void t.el.offsetWidth; t.el.classList.add('flash');
  }

  function winSeason() {
    const li = info(), r = FF.levelReward(S.level), wasLast = S.level + 1 >= FF.LEVEL_COUNT;
    FF.nextLevel(S); save();
    const ni = info();
    sheet(`<div style="font-size:80px">🏆</div><h2>${li.team} win the season!</h2>
      <p>You got <b>🏆 1 trophy</b>, <b>💎 ${r.gems}</b> and a <b>🏆 Trophy Box</b>!</p>
      ${wasLast ? '<p><b>You won every league!</b></p>' : `<p>Next up: <b>Level ${S.level + 1}</b><br>${ni.sport.emoji} ${ni.team} · ${ni.league.emoji} ${ni.league.name}</p>
      <p style="font-size:15px;color:#495057">Your money makers start fresh, but your 🃏 star cards stay and make every level faster.</p>`}
      <button class="btn gold" data-close>▶️ Let's go!</button>`, () => {});
    buildField(); renderTop();
  }

  // ── Top bar ──
  function renderTop() {
    const now = Date.now();
    $('coins').textContent = fmt(S.coins);
    $('gems').textContent = fmt(S.gems);
    const hypeOn = now < S.hypeUntil, hypeReady = now >= S.hypeReadyAt;
    $('hypeBtn').classList.toggle('on', hypeOn);
    $('hypeBtn').classList.toggle('ready', !hypeOn && hypeReady);
    $('hypeLbl').textContent = hypeOn ? '×2 ' + fmtTime(S.hypeUntil - now) : hypeReady ? 'Hype!' : fmtTime(S.hypeReadyAt - now);
    $('hypebar').classList.toggle('hidden', !hypeOn);
    if (hypeOn) $('hypebar').textContent = `📣 HYPE! Double money for ${fmtTime(S.hypeUntil - now)}`;
    const boxes = (S.boxes.locker || 0) + (S.boxes.big || 0), free = now >= S.freeBoxAt;
    $('boxBadge').classList.toggle('hidden', !boxes && !free);
    $('boxBadge').textContent = boxes + (free ? 1 : 0);
    $('boxBtn').classList.toggle('ready', free || boxes > 0);
    $('boxLbl').textContent = free ? 'Free!' : boxes ? 'Open!' : fmtTime(S.freeBoxAt - now);
    $('buyMode').textContent = 'Buy ' + ({ 1: '×1', 10: '×10', next: '⭐ Next', max: 'MAX' })[S.buy];
    const ar = FF.awayRate(S);
    $('awayInfo').innerHTML = ar > 0 ? `🧢 Your coaches earn <b>🪙 ${fmt(ar)}</b> a second, even when you're away (up to 12 hours).`
      : '🧢 Hire coaches and your money makers run by themselves, even when you close the game!';
  }

  // ── Boxes ──
  function boxesSheet() {
    sheetKind = 'boxes';
    const now = Date.now(), free = now >= S.freeBoxAt;
    sheet(`<h2>🎁 Boxes</h2><p>Boxes have star cards. Cards stay forever and boost your money makers in every level!</p>
      <div class="shoprow"><span class="se">⏰</span><div><b>Free box</b><small>${free ? 'Ready now!' : 'Next one in ' + fmtTime(S.freeBoxAt - now)}</small></div>
        <button class="btn green" data-free ${free ? '' : 'disabled'}>Get it</button></div>
      ${Object.entries(FF.BOXES).map(([kind, b]) => `<div class="shoprow"><span class="se">${b.emoji}</span><div><b>${b.name} ×${S.boxes[kind] || 0}</b><small>${b.cards} cards${kind === 'big' ? ', better stars' : ''}</small></div>
        <button class="btn gold" data-openbox="${kind}" ${S.boxes[kind] > 0 ? '' : 'disabled'}>Open</button></div>`).join('')}
      <p style="font-size:15px;color:#495057">Get more boxes from tasks, winning seasons, and the 🛒 Shop.</p>`);
  }
  function openBoxUI(kind) {
    const got = FF.openBox(S, kind); if (!got) return;
    save(); sheetKind = 'reveal';
    const b = FF.BOXES[kind];
    sheet(`<div style="font-size:64px">${b.emoji}</div><h2>${b.name}!</h2><div class="cards">${got.map((g, i) => {
      const c = FF.CARD[g.id];
      return `<div class="cardx reveal" style="--rc:${FF.RARITY[c.rarity].color};animation-delay:${i * 0.25}s">${g.isNew ? '<span class="tag">NEW!</span>' : g.levelUp ? `<span class="tag" style="background:#2b8a3e">LEVEL ${g.level}!</span>` : ''}
        <div class="ce">${c.emoji}</div><b>${c.name}</b><small>${FF.RARITY[c.rarity].name}</small><small>${boostText(c, g.level)}</small></div>`;
    }).join('')}</div>
      ${S.boxes[kind] > 0 ? `<button class="btn gold" data-openbox="${kind}">Open another (${S.boxes[kind]})</button>` : ''}
      <button class="btn" data-close>👍 Cool!</button>`);
    renderTop(); renderTiles();
  }
  function boostText(c, lv) {
    const x = FF.cardBoost(c, Math.max(1, lv)).toFixed(2).replace(/\.?0+$/, '');
    if (!c.station) return `Everything ×${x}`;
    const k = FF.STATIONS.findIndex((s) => s.id === c.station), s = FF.stationInfo(S.level, k);
    return `${s.emoji} ${c.station === 'snacks' ? 'Snacks' : s.name} ×${x}`;
  }

  // ── Team (card collection) ──
  function teamSheet() {
    sheetKind = 'team';
    const owned = FF.CARDS.filter((c) => S.cards[c.id]).length;
    sheet(`<h2>🃏 Your Team</h2><p>${owned} of ${FF.CARDS.length} stars. Get copies to level them up!</p><div class="cards">${FF.CARDS.map((c) => {
      const copies = S.cards[c.id] || 0, lv = FF.cardLevel(copies), next = FF.cardCopiesForNext(copies), prev = FF.CARD_LEVELS[lv - 1] || 0;
      if (!copies) return `<div class="cardx unowned" style="--rc:${FF.RARITY[c.rarity].color}"><div class="ce">❔</div><b>???</b><small>${FF.RARITY[c.rarity].name}</small><small>${boostText(c, 1).replace(/×.*/, '')}</small></div>`;
      return `<div class="cardx" style="--rc:${FF.RARITY[c.rarity].color}"><div class="ce">${c.emoji}</div><b>${c.name}</b><small>Level ${lv}</small><small>${boostText(c, lv)}</small>
        <div class="meter"><i style="width:${next ? (copies - prev) / (next - prev) * 100 : 100}%"></i></div><small>${next ? `${copies - prev}/${next - prev} cards` : 'MAX'}</small></div>`;
    }).join('')}</div>`);
  }

  // ── Shop ──
  function shopSheet() {
    sheetKind = 'shop';
    const warp = FF.awayRate(S) * FF.WARP.hours * 3600;
    sheet(`<h2>🛒 Shop</h2><p>You have <b>💎 ${fmt(S.gems)}</b>. Earn gems by finishing tasks.</p>
      ${Object.entries(FF.BOXES).map(([kind, b]) => `<div class="shoprow"><span class="se">${b.emoji}</span><div><b>${b.name}</b><small>${b.cards} star cards</small></div>
        <button class="btn gold" data-buybox="${kind}" ${S.gems >= b.price ? '' : 'disabled'}>💎 ${b.price}</button></div>`).join('')}
      <div class="shoprow"><span class="se">⏩</span><div><b>Time Warp</b><small>Get 1 hour of coach money right now${warp > 0 ? ': 🪙 ' + fmt(warp) : ' (hire a coach first)'}</small></div>
        <button class="btn" data-warp ${S.gems >= FF.WARP.gems && warp > 0 ? '' : 'disabled'}>💎 ${FF.WARP.gems}</button></div>`);
  }

  function howSheet() {
    sheet(`<h2>❓ How to play</h2>
      <div class="shoprow"><span class="se">👆</span><div><b>Tap</b><small>Tap a money maker to earn coins.</small></div></div>
      <div class="shoprow"><span class="se">⬆️</span><div><b>Upgrade</b><small>Spend coins to earn more. Every ⭐ milestone doubles the money!</small></div></div>
      <div class="shoprow"><span class="se">🧢</span><div><b>Coaches</b><small>Hire a coach and it runs by itself, even when the game is closed (up to 12 hours).</small></div></div>
      <div class="shoprow"><span class="se">📋</span><div><b>Tasks</b><small>Finish all the tasks to win the season and move up to a bigger league.</small></div></div>
      <div class="shoprow"><span class="se">🎁</span><div><b>Boxes & stars</b><small>A free box every 4 hours. Star cards stay forever and make later levels faster.</small></div></div>
      <div class="shoprow"><span class="se">📣</span><div><b>Hype</b><small>Double money for 1 hour, every 4 hours.</small></div></div>
      <p>The first levels are quick. Later ones take days, so come back often! 🏆</p>
      <button class="btn gold" data-close>👍 Got it</button>`);
  }

  // ── Taps ──
  const pops = {};
  function pop(k, amount) {
    const t = tiles[k]; if (!t || t.state !== 'open') return;
    const now = performance.now(); if (pops[k] && now - pops[k] < 500) return; pops[k] = now;
    const p = document.createElement('div'); p.className = 'pop'; p.textContent = '+🪙' + fmt(amount);
    p.style.left = (35 + Math.random() * 30) + '%'; p.style.top = '78px';
    t.el.appendChild(p); setTimeout(() => p.remove(), 900);
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button,[data-task]'); if (!b) return;
    const d = b.dataset;
    if (d.tap != null) { if (FF.tap(S, +d.tap)) renderTiles(); return; }
    if (d.buy != null) { if (FF.buy(S, +d.buy)) { renderTiles(); renderTasks(); renderTop(); } return; }
    if (d.hire != null) { if (FF.hire(S, +d.hire)) { toast('🧢 Coach hired! It runs by itself now.'); save(); renderTiles(); renderTasks(); renderTop(); } return; }
    if (d.open != null) { if (FF.buy(S, +d.open, 1)) { toast(`🎉 ${stInfo(+d.open).name} is open!`); save(); renderTiles(true); renderTasks(); renderTop(); } return; }
    if (d.claim != null) { claim(+d.claim); return; }
    if (d.task != null) { pointAt(info().tasks[+d.task]); return; }
    if (d.free != null) { if (FF.claimFreeBox(S)) { save(); openBoxUI('locker'); } return; }
    if (d.openbox) { openBoxUI(d.openbox); return; }
    if (d.buybox) { if (FF.buyBox(S, d.buybox)) { save(); openBoxUI(d.buybox); } return; }
    if (d.warp != null) { const c = FF.timeWarp(S); if (c) { save(); closeSheet(); toast(`⏩ Whoosh! +🪙 ${fmt(c)}`); renderTop(); renderTasks(); } return; }
    switch (b.id) {
      case 'winBtn': winSeason(); break;
      case 'buyMode': { const m = [1, 10, 'next', 'max']; S.buy = m[(m.indexOf(S.buy) + 1) % m.length]; renderTop(); renderTiles(); break; }
      case 'hypeBtn': if (FF.startHype(S)) { save(); toast('📣 HYPE! Double money for 1 hour!'); renderTop(); }
        else toast(Date.now() < S.hypeUntil ? '📣 Hype is on: double money!' : `📣 Hype is ready again in ${fmtTime(S.hypeReadyAt - Date.now())}`); break;
      case 'boxBtn': boxesSheet(); break;
      case 'teamBtn': teamSheet(); break;
      case 'shopBtn': shopSheet(); break;
      case 'menuBtn': save(); showStart(); break;
      case 'playBtn': startPlaying(); break;
      case 'howBtn': howSheet(); break;
      case 'resetBtn': resetGame(); break;
    }
  });

  function resetGame() {
    sheet(`<div style="font-size:64px">⚠️</div><h2>Start over?</h2><p>This wipes your team, your cards and all your levels. It can't be undone.</p>
      <button class="btn grey" data-close>No, keep my team</button><button class="btn" style="background:#e03131" id="reallyReset">Yes, start over</button>`);
    $('reallyReset').onclick = () => { S = FF.newGame(); save(); closeSheet(); toast('🔄 New team started!'); updateStartSub(); };
  }

  // ── Start screen ──
  function updateStartSub() {
    const li = info();
    $('startSub').textContent = S.level === 0 && !S.lifetime ? 'Build a team from the backyard to the World League!'
      : FF.finishedAll(S) ? `🏆 Champion of the world! ${S.trophies} trophies` : `Level ${S.level + 1}: ${li.sport.emoji} ${li.team} · 🏆 ${S.trophies}`;
    $('playBtn').textContent = S.lifetime ? '▶️ Keep playing' : '▶️ Play';
  }
  function showStart() { $('start').classList.remove('hidden'); $('app').classList.add('hidden'); updateStartSub(); }
  let counted = false, playing = false;
  function startPlaying() {
    $('start').classList.add('hidden'); $('app').classList.remove('hidden');
    if (!counted) { counted = true; window.jgUsage && window.jgUsage.start(); }
    playing = true; buildField(); renderTop();
    if (!S.lifetime) setTimeout(howSheet, 300);
  }

  // ── Away earnings ──
  function catchUp(now) {
    const gap = now - S.last;
    if (gap <= 0) { S.last = now; return; }
    if (gap < 10e3) { const r = FF.advance(S, gap, now); S.last = now; return r; }
    // Been away: coaches earn up to the cap.
    const r = FF.advance(S, Math.min(gap, FF.AWAY_CAP), Math.min(now, S.last + FF.AWAY_CAP));
    S.last = now; save();
    if (r.coins > 0 && gap > 60e3) {
      sheet(`<div style="font-size:72px">🧢</div><h2>Welcome back!</h2><p>You were away for <b>${fmtTime(gap)}</b>.</p>
        <p>Your coaches earned <b>🪙 ${fmt(r.coins)}</b>!</p>${gap > FF.AWAY_CAP ? '<p style="font-size:15px;color:#495057">(Coaches work up to 12 hours while you\'re away.)</p>' : ''}
        <button class="btn gold" data-close>💰 Collect</button>`);
    }
    return r;
  }

  // ── Game loop ──
  let lastUi = 0, lastSave = Date.now();
  function frame() {
    const now = Date.now();
    const r = catchUp(now);
    if (r && r.done.length && playing) {
      const mults = FF.cardMults(S.cards), hype = now < S.hypeUntil ? 2 : 1;
      for (const k of r.done) if (FF.STATIONS[k].time >= 1 || !S.stations[k].coach) pop(k, FF.profitAt(S.level, k, S.stations[k].lv, mults) * hype);
    }
    if (playing && !$('app').classList.contains('hidden')) {
      renderTiles();
      if (now - lastUi > 250) { lastUi = now; renderTop(); renderTasks(); }
    }
    if (now - lastSave > 5000) { lastSave = now; save(); }
    requestAnimationFrame(frame);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  window.addEventListener('pagehide', save);

  catchUp(Date.now());
  updateStartSub();
  requestAnimationFrame(frame);
})();
