// Casino card game rules: pure functions, no DOM. Player 0 is you, player 1 is the computer.
// Standard two-player Cassino with no sweep points:
//  * 4 cards each and 4 on the table, then 4 more each until the deck runs out (6 deals).
//  * Ace = 1, 2–10 face value. Jacks, queens and kings have no number: they only pair one
//    matching card.
//  * Moves: take (capture), build, or drop a card on the table (trail).
//  * You can't drop a card while you own a build, and you must keep a card that can take each
//    build you own.
//  * After the last card, whoever took cards last gets what's left on the table.
//  * Score: most cards 3, most spades 1, big casino (10♦) 2, little casino (2♠) 1, each ace 1.
(function (root) {
  'use strict';
  const SUITS = ['S', 'H', 'D', 'C'];
  const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const TARGET = 21;

  const isFace = (c) => c.r === 'J' || c.r === 'Q' || c.r === 'K';
  const val = (c) => (c.r === 'A' ? 1 : isFace(c) ? 0 : +c.r);
  const itemVal = (it) => (it.kind === 'build' ? it.value : val(it.card));
  const itemCards = (it) => (it.kind === 'build' ? it.cards : [it.card]);

  function newDeck(rng = Math.random) {
    const d = [];
    for (const s of SUITS) for (const r of RANKS) d.push({ r, s, id: r + s });
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    return d;
  }

  // Can these numbers be split into groups that each add up to T?
  function canPartition(vals, T) {
    if (!vals.length) return true;
    let sum = 0; for (const v of vals) { if (v <= 0 || v > T) return false; sum += v; }
    if (sum % T) return false;
    const a = vals.slice().sort((x, y) => y - x);
    const bins = new Array(sum / T).fill(0);
    const go = (i) => {
      if (i === a.length) return true;
      const seen = new Set();
      for (let b = 0; b < bins.length; b++) {
        if (seen.has(bins[b]) || bins[b] + a[i] > T) continue;
        seen.add(bins[b]); bins[b] += a[i];
        if (go(i + 1)) return true;
        bins[b] -= a[i];
      }
      return false;
    };
    return go(0);
  }

  // ── Checking a single move's shape (ignores the "own build" rules; see legal()) ──
  function captureOK(card, items) {
    if (!items.length) return false;
    if (isFace(card)) return items.length === 1 && items[0].kind === 'card' && items[0].card.r === card.r;
    const v = val(card), loose = [];
    for (const it of items) {
      if (it.kind === 'build') { if (it.value !== v) return false; }
      else if (isFace(it.card)) return false;
      else loose.push(val(it.card));
    }
    return canPartition(loose, v);
  }

  // Which build values does playing `card` onto `items` allow? Returns [{value, multi}].
  // The group with the played card may include loose cards and at most one single build
  // (that's "increasing" it). Every other group is a build already worth T, or loose cards adding to T.
  function buildOptions(card, items, hand) {
    const out = [];
    if (isFace(card) || !items.length) return out;
    const c = val(card);
    const loose = [], builds = [];
    for (const it of items) {
      if (it.kind === 'build') builds.push(it);
      else if (isFace(it.card)) return out;
      else loose.push(val(it.card));
    }
    let total = c; for (const v of loose) total += v; for (const b of builds) total += b.value;
    const others = hand.filter((h) => h.id !== card.id);
    for (let T = Math.max(c, 2); T <= 10; T++) {
      if (total % T) continue;
      if (!others.some((h) => val(h) === T)) continue;
      let ok = false, multi = false;
      for (const B of [null, ...builds]) {
        if (B && (B.multi || B.value + c > T)) continue;
        if (builds.some((b) => b !== B && b.value !== T)) continue;
        const need = T - c - (B ? B.value : 0);
        const n = loose.length;
        for (let m = 0; m < 1 << n && !ok; m++) {
          let s = 0; const rest = [];
          for (let i = 0; i < n; i++) if (m & (1 << i)) s += loose[i]; else rest.push(loose[i]);
          if (s !== need || !canPartition(rest, T)) continue;
          const groups = 1 + (builds.length - (B ? 1 : 0)) + rest.reduce((a, v) => a + v, 0) / T;
          if (groups === 1 && !B && m === 0) continue; // just the card by itself: that's a drop
          ok = true;
          multi = groups > 1 || builds.some((b) => b.multi);
        }
        if (ok) break;
      }
      if (ok) out.push({ value: T, multi });
    }
    return out;
  }

  // ── Game state ──
  function newGame(opts = {}) {
    const st = { scores: [0, 0], handNo: 0, dealer: opts.dealer ?? 1, winner: null, history: [] };
    startHand(st, opts.rng);
    return st;
  }

  function startHand(st, rng) {
    st.handNo++;
    st.dealer = st.handNo === 1 ? st.dealer : 1 - st.dealer;
    st.deck = newDeck(rng);
    st.hands = [[], []];
    st.table = [];
    st.piles = [[], []];
    st.lastCapturer = null;
    st.nextId = 1;
    st.turn = 1 - st.dealer;
    st.over = false;
    st.result = null;
    deal(st);
    for (let i = 0; i < 4; i++) st.table.push(cardItem(st, st.deck.pop()));
  }

  function cardItem(st, card) { return { kind: 'card', id: 't' + st.nextId++, card }; }

  function deal(st) {
    for (let i = 0; i < 4; i++) { st.hands[0].push(st.deck.pop()); st.hands[1].push(st.deck.pop()); }
  }

  function findItems(st, ids) {
    const items = ids.map((id) => st.table.find((t) => t.id === id));
    return items.some((x) => !x) ? null : items;
  }

  // Full legality check. move = {type:'capture'|'build'|'trail', card:id, items:[ids], value?}
  function legal(st, p, mv) {
    if (st.over || st.turn !== p) return { ok: false, why: 'Not your turn.' };
    const hand = st.hands[p];
    const card = hand.find((c) => c.id === mv.card);
    if (!card) return { ok: false, why: 'Pick a card from your hand.' };
    const items = findItems(st, mv.items || []);
    if (!items) return { ok: false, why: 'That card is gone.' };
    let after = null; // builds this player will own afterwards
    if (mv.type === 'trail') {
      if (st.table.some((t) => t.kind === 'build' && t.owner === p))
        return { ok: false, why: 'You have a build on the table, so you must take or build.' };
      after = [];
    } else if (mv.type === 'capture') {
      if (!captureOK(card, items)) return { ok: false, why: "Those cards don't add up to your card." };
      after = st.table.filter((t) => t.kind === 'build' && t.owner === p && !items.includes(t));
    } else if (mv.type === 'build') {
      const opt = buildOptions(card, items, hand).find((o) => o.value === mv.value);
      if (!opt) return { ok: false, why: "That's not a build you can make." };
      after = st.table.filter((t) => t.kind === 'build' && t.owner === p && !items.includes(t));
      after.push({ value: mv.value });
    } else return { ok: false, why: 'Unknown move.' };
    const rest = hand.filter((c) => c !== card);
    for (const b of after) if (!rest.some((c) => val(c) === b.value))
      return { ok: false, why: `Keep a ${b.value} in your hand to take your build of ${b.value}.` };
    return { ok: true, card, items };
  }

  function legalMoves(st, p, opts = {}) {
    const moves = [];
    const hand = st.hands[p], table = st.table, n = table.length;
    const maxCap = n > 14 ? 6 : n, maxBuild = Math.min(opts.maxBuild ?? 4, n);
    const seen = new Set();
    for (const card of hand) {
      const add = (m) => { const k = m.type + m.card + m.value + m.items.join(); if (!seen.has(k) && legal(st, p, m).ok) { seen.add(k); moves.push(m); } };
      add({ type: 'trail', card: card.id, items: [] });
      for (let m = 1; m < 1 << n; m++) {
        let bits = 0; for (let x = m; x; x &= x - 1) bits++;
        if (bits > maxCap) continue;
        const items = []; for (let i = 0; i < n; i++) if (m & (1 << i)) items.push(table[i]);
        const ids = items.map((t) => t.id);
        if (captureOK(card, items)) add({ type: 'capture', card: card.id, items: ids });
        if (bits <= maxBuild) for (const o of buildOptions(card, items, hand)) add({ type: 'build', card: card.id, items: ids, value: o.value });
      }
    }
    return moves;
  }

  // Applies a legal move. Returns a description of what happened.
  function apply(st, p, mv) {
    const L = legal(st, p, mv);
    if (!L.ok) throw new Error(L.why);
    const { card, items } = L;
    st.hands[p] = st.hands[p].filter((c) => c !== card);
    st.table = st.table.filter((t) => !items.includes(t));
    const ev = { p, type: mv.type, card, taken: [], value: mv.value };
    if (mv.type === 'trail') {
      st.table.push(cardItem(st, card));
    } else if (mv.type === 'capture') {
      ev.taken = items.flatMap(itemCards);
      st.piles[p].push(card, ...ev.taken);
      st.lastCapturer = p;
    } else {
      const opt = buildOptions(card, items, [...st.hands[p], card]).find((o) => o.value === mv.value);
      st.table.push({ kind: 'build', id: 'b' + st.nextId++, cards: [...items.flatMap(itemCards), card], value: mv.value, multi: opt.multi, owner: p });
    }
    st.turn = 1 - p;
    if (!st.hands[0].length && !st.hands[1].length) {
      if (st.deck.length) deal(st);
      else endHand(st, ev);
    }
    return ev;
  }

  function endHand(st, ev) {
    const leftover = st.table.flatMap(itemCards);
    if (st.lastCapturer !== null && leftover.length) { st.piles[st.lastCapturer].push(...leftover); ev.leftover = { p: st.lastCapturer, cards: leftover }; }
    st.table = [];
    st.over = true;
    st.result = scoreHand(st.piles);
    st.scores = st.scores.map((s, i) => s + st.result.total[i]);
    st.history.push(st.result.total.slice());
    const [a, b] = st.scores;
    if ((a >= TARGET || b >= TARGET) && a !== b) st.winner = a > b ? 0 : 1;
  }

  function scoreHand(piles) {
    const rows = [];
    const cnt = piles.map((p) => p.length);
    const sp = piles.map((p) => p.filter((c) => c.s === 'S').length);
    const has = (id) => piles.map((p) => p.some((c) => c.id === id));
    const aces = piles.map((p) => p.filter((c) => c.r === 'A').length);
    const most = (a, pts) => (a[0] > a[1] ? [pts, 0] : a[1] > a[0] ? [0, pts] : [0, 0]);
    rows.push({ key: 'cards', label: 'Most cards', detail: cnt, pts: most(cnt, 3) });
    rows.push({ key: 'spades', label: 'Most spades', detail: sp, pts: most(sp, 1) });
    const big = has('10D'), little = has('2S');
    rows.push({ key: 'big', label: 'Big Casino 10♦', detail: big.map((x) => (x ? '✔' : '')), pts: big.map((x) => (x ? 2 : 0)) });
    rows.push({ key: 'little', label: 'Little Casino 2♠', detail: little.map((x) => (x ? '✔' : '')), pts: little.map((x) => (x ? 1 : 0)) });
    rows.push({ key: 'aces', label: 'Aces', detail: aces, pts: aces });
    const total = [0, 1].map((i) => rows.reduce((s, r) => s + r.pts[i], 0));
    return { rows, total };
  }

  function nextHand(st, rng) { if (st.over && st.winner === null) startHand(st, rng); }

  const API = { SUITS, RANKS, TARGET, isFace, val, itemVal, itemCards, newDeck, canPartition, captureOK, buildOptions,
    newGame, startHand, nextHand, legal, legalMoves, apply, scoreHand };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.CasinoEngine = API;
})(typeof self !== 'undefined' ? self : this);
