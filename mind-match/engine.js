// Mind Match rules (no screen code; also runs in Node for the tests).
// Everyone at the table gets the same 54 picture cards. Each round shows a topic word, and every player
// secretly picks the 3 or 5 pictures that fit it best, in order. Then everyone's picks are shown.
//  - Teams mode: partners score 1 point for each picture they both picked (+1 more for each one in the
//    same spot when the order bonus is on).
//  - Everyone mode: you score 1 point for each picture you share with each other player (+1 for the
//    same spot with the bonus on).
//  - Duo mode: exactly 2 players on one team, no opponents. Scored like teams; you play a set number
//    of rounds and try to beat your best score.
// The game ends at a target score or after a set number of rounds, as the host chose (Duo: always rounds).
(function (root) {
  'use strict';

  const DECK_SIZE = 54;

  const TOPICS = [
    'Summer', 'Winter', 'Spring', 'Fall', 'Scary', 'Birthday', 'Grandma', 'Grandpa', 'School', 'Yummy',
    'Gross', 'Loud', 'Quiet', 'Fast', 'Slow', 'Soft', 'Spiky', 'Happy', 'Sad', 'Funny', 'Silly', 'Beach',
    'Camping', 'Christmas', 'Halloween', 'Space', 'Ocean', 'Farm', 'Zoo', 'Jungle', 'Kitchen', 'Bedtime',
    'Morning', 'Party', 'Music', 'Sports', 'Teacher', 'Doctor', 'Superhero', 'Pirate', 'Princess', 'Robot',
    'Magic', 'Dreams', 'Vacation', 'Rainy day', 'Snow day', 'Weekend', 'Breakfast', 'Dessert', 'Rich',
    'Old', 'New', 'Tiny', 'Huge', 'Heavy', 'Hot', 'Cold', 'Sweet', 'Sour', 'Smelly', 'Shiny', 'Colorful',
    'Red', 'Blue', 'Green', 'Yellow', 'Round', 'Bouncy', 'Sticky', 'Noisy', 'Dangerous', 'Cozy', 'Fancy',
    'Cute', 'Cool', 'Weird', 'Adventure', 'Family', 'Friends', 'Mom', 'Dad', 'Baby', 'Pets', 'Garden',
    'City', 'Desert', 'Mountains', 'Island', 'Travel', 'Airport', 'Restaurant', 'Picnic', 'Movie night',
    'Sleepover', 'Video games', 'Art', 'Science', 'Math', 'Reading', 'Playground', 'Circus', 'Fair',
    'Treasure', 'Royal', 'Wild', 'Strong', 'Brave', 'Lazy', 'Busy', 'Night', 'Sunshine', 'Rainbow',
    'Storm', 'Fire', 'Water', 'Sky', 'Underground', 'Inventions', 'Cleaning', 'Bath time', 'Exercise',
    'Healthy', 'Junk food', 'Chores', 'Money', 'Gift', 'Surprise', 'Lucky', 'Mystery', 'Detective', 'Spy',
    'Monster', 'Ghost', 'Alien', 'Wizard', 'Fairy tale', 'Cowboy', 'Knight', 'Chef', 'Farmer',
    'Firefighter', 'Musician', 'Athlete', 'Astronaut', 'Grown-ups', 'Kids', 'Old-fashioned', 'The future',
    'Celebration', 'Thanksgiving', "Valentine's Day", 'Easter', 'New Year', 'Road trip', 'Hospital',
    'Museum', 'Library', 'Shopping', 'Rainforest', 'Arctic', 'Wedding', 'Love', 'Teamwork', 'Relaxing',
    'Exciting', 'Boring', 'Annoying', 'Messy', 'Clean', 'Wet', 'Hairy', 'Stripy', 'Spotty', 'Crunchy',
    'Squishy', 'Delicious', 'Expensive', 'Useful', 'Pretty', 'Fun', 'Things that fly', 'Things that swim',
    'Things with wheels', 'Makes a noise', 'Fits in a pocket', 'Bigger than a car', 'At the beach',
    'In the fridge', 'I want one!', 'Best day ever', 'Worst day ever', 'Lunch box', 'Pajamas', 'Snack time',
    'Holiday', 'Outdoors', 'Indoors', 'Hard work', 'Super easy', 'Grandparents’ house', 'Mornings',
    'Bad weather', 'Good luck', 'Danger!', 'Sleepy', 'Hungry', 'Thirsty', 'Itchy', 'Brown', 'Orange',
    'Pink', 'Black and white', 'Gold', 'Nature', 'Machines', 'Water fun', 'Winter sports', 'Hot day',
  ];

  // ---------------------------------------------------------------- random numbers (seeded, so tests repeat)
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  function shuffle(a, r) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

  // ---------------------------------------------------------------- setup
  // opts: { players: [{name, ...}], mode: 'teams'|'everyone'|'duo', teams: [[seat, seat], ...] (teams mode),
  //         picks: 3|5, orderBonus: bool, end: {type: 'points'|'rounds', value}, bank: [ids], seed }
  function checkSetup(opts) {
    const n = opts.players.length;
    if (opts.mode === 'teams') {
      if (n < 4) return 'Teams need at least 4 players (2 teams of 2).';
      if (n % 2) return 'Teams need an even number of players.';
      const t = opts.teams || [];
      const seen = new Set();
      for (const pair of t) {
        if (!Array.isArray(pair) || pair.length !== 2) return 'Each team needs exactly 2 players.';
        for (const k of pair) { if (!(k >= 0 && k < n) || seen.has(k)) return 'Every player must be on one team.'; seen.add(k); }
      }
      if (seen.size !== n) return 'Every player must be on one team.';
    } else if (opts.mode === 'duo') {
      if (n !== 2) return 'Duo is for exactly 2 players.';
    } else if (n < 2) return 'You need at least 2 players.';
    if (![3, 5].includes(opts.picks)) return 'Pick 3 or 5 cards.';
    if ((opts.bank || []).length < DECK_SIZE) return 'Not enough picture cards.';
    return null;
  }

  // Teams by seat order: 0+1, 2+3, ...
  const defaultTeams = (n) => Array.from({ length: Math.floor(n / 2) }, (_, i) => [2 * i, 2 * i + 1]);

  function newGame(opts) {
    const err = checkSetup(opts);
    if (err) throw new Error(err);
    const r = rng(opts.seed ?? Math.floor(Math.random() * 2 ** 31));
    const n = opts.players.length;
    const duo = opts.mode === 'duo';
    const teams = duo ? [[0, 1]] : opts.mode === 'teams' ? opts.teams.map((p) => p.slice()) : opts.players.map((_, k) => [k]);
    const S = {
      v: 1, id: newId(), startedAt: Date.now(),
      mode: opts.mode, pickCount: opts.picks, orderBonus: !!opts.orderBonus,
      end: { type: duo || opts.end?.type === 'rounds' ? 'rounds' : 'points', value: Math.max(1, Number(opts.end?.value) || (duo ? 8 : 15)) },
      players: opts.players.map((p) => ({ ...p, stats: { matches: 0, sameSpot: 0, perfect: 0 } })),
      sides: teams,                         // who scores together (a team of 2, or one player)
      scores: teams.map(() => 0),
      deck: shuffle(opts.bank.slice(), r).slice(0, DECK_SIZE),
      topicBag: shuffle(TOPICS.slice(), r),
      round: 0, topic: '', phase: 'pick',
      picks: Array(n).fill(null).map(() => []),
      locked: Array(n).fill(false),
      last: null,                          // the last round's reveal
      history: [],                         // [{round, topic, points:[per side]}]
      winners: null,
    };
    startRound(S);
    return S;
  }

  function nextTopic(S) {
    if (!S.topicBag.length) S.topicBag = shuffle(TOPICS.slice(), rng(Date.now()));
    return S.topicBag.pop();
  }

  function startRound(S, topic) {
    S.round += 1;
    S.topic = cleanTopic(topic) || nextTopic(S);
    S.phase = 'pick';
    S.picks = S.players.map(() => []);
    S.locked = S.players.map(() => false);
  }

  const cleanTopic = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 40);

  // The host changes the word. Everyone picks again (their picks are kept, but unlocked).
  function setTopic(S, topic) {
    if (S.phase !== 'pick') return 'You can only change the word while picking.';
    const t = topic == null ? nextTopic(S) : cleanTopic(topic);
    if (!t) return 'Type a word first.';
    S.topic = t;
    S.locked = S.players.map(() => false);
    return null;
  }

  // ---------------------------------------------------------------- picking
  function checkPicks(S, ids) {
    if (!Array.isArray(ids) || ids.length !== S.pickCount) return `Pick ${S.pickCount} cards.`;
    if (new Set(ids).size !== ids.length) return 'Each card only once.';
    if (ids.some((id) => !S.deck.includes(id))) return 'That card is not in this game.';
    return null;
  }
  // A player locks in their picks (in order, best first).
  function lockIn(S, seat, ids) {
    if (S.phase !== 'pick') return 'Not picking right now.';
    if (!S.players[seat]) return 'Unknown player.';
    const err = checkPicks(S, ids);
    if (err) return err;
    S.picks[seat] = ids.slice();
    S.locked[seat] = true;
    return null;
  }
  function unlock(S, seat) {
    if (S.phase !== 'pick' || !S.players[seat]) return 'Not picking right now.';
    S.locked[seat] = false;
    return null;
  }
  // Seats that still need to lock in, leaving out the ones in skip (players who are away).
  const waitingFor = (S, skip = []) => S.players.map((_, k) => k).filter((k) => !S.locked[k] && !skip.includes(k));
  const allIn = (S, skip = []) => S.phase === 'pick' && waitingFor(S, skip).length === 0;

  // ---------------------------------------------------------------- scoring
  // How well two players' picks match.
  function compare(a, b) {
    const shared = a.filter((id) => b.includes(id));
    const same = a.filter((id, i) => b[i] === id);
    return { shared, same };
  }
  const pairPoints = (S, a, b) => { const c = compare(a, b); return c.shared.length + (S.orderBonus ? c.same.length : 0); };

  // Shows everyone's picks and scores the round. Players who never locked in pick nothing (score 0).
  function reveal(S) {
    if (S.phase !== 'pick') return 'Not picking right now.';
    const n = S.players.length;
    const picks = S.players.map((_, k) => (S.locked[k] ? S.picks[k].slice() : []));
    const playerPts = Array(n).fill(0);
    const pairs = [];   // [{a, b, shared:[ids], same:[ids], pts}]
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        const c = compare(picks[a], picks[b]);
        const pts = c.shared.length + (S.orderBonus ? c.same.length : 0);
        pairs.push({ a, b, shared: c.shared, same: c.same, pts });
      }
    }
    const sidePts = S.sides.map(() => 0);
    if (S.mode !== 'everyone') {   // teams and duo: partners score together
      S.sides.forEach(([a, b], i) => {
        const p = pairs.find((x) => x.a === Math.min(a, b) && x.b === Math.max(a, b));
        sidePts[i] = p.pts;
        for (const k of [a, b]) {
          playerPts[k] = p.pts;
          S.players[k].stats.matches += p.shared.length;
          S.players[k].stats.sameSpot += p.same.length;
          if (picks[k].length && p.shared.length === S.pickCount) S.players[k].stats.perfect += 1;
        }
      });
    } else {
      for (const p of pairs) {
        playerPts[p.a] += p.pts; playerPts[p.b] += p.pts;
        for (const k of [p.a, p.b]) { S.players[k].stats.matches += p.shared.length; S.players[k].stats.sameSpot += p.same.length; }
        if (p.shared.length === S.pickCount) { S.players[p.a].stats.perfect += 1; S.players[p.b].stats.perfect += 1; }
      }
      S.sides.forEach(([k], i) => { sidePts[i] = playerPts[k]; });
    }
    sidePts.forEach((p, i) => { S.scores[i] += p; });
    // How many people picked each card (for the reveal screen).
    const counts = {};
    for (const ps of picks) for (const id of ps) counts[id] = (counts[id] || 0) + 1;
    S.last = { round: S.round, topic: S.topic, picks, pairs, playerPts, sidePts, counts };
    S.history.push({ round: S.round, topic: S.topic, points: sidePts.slice() });
    S.phase = 'reveal';
    checkEnd(S);
    return null;
  }

  function checkEnd(S) {
    const top = Math.max(...S.scores);
    let over = false;
    if (S.end.type === 'rounds') over = S.round >= S.end.value;
    else over = top >= S.end.value;
    if (!over) return;
    S.winners = S.scores.map((s, i) => (s === top ? i : -1)).filter((i) => i >= 0);
    S.phase = 'over';
  }

  function nextRound(S, topic) {
    if (S.phase !== 'reveal') return 'The round is not over yet.';
    startRound(S, topic);
    return null;
  }

  // Place of each side (1 = best; ties share a place).
  function places(S) {
    return S.scores.map((s) => 1 + S.scores.filter((x) => x > s).length);
  }
  const sideOf = (S, seat) => S.sides.findIndex((t) => t.includes(seat));
  // The most points a team can get in one round (every picture matched, in the same spot with the bonus).
  const maxRound = (S) => S.pickCount * (S.orderBonus ? 2 : 1);

  const api = {
    DECK_SIZE, TOPICS, rng, shuffle, checkSetup, defaultTeams, newGame, setTopic, lockIn, unlock, waitingFor, allIn,
    compare, pairPoints, reveal, nextRound, places, sideOf, cleanTopic, maxRound,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MindMatchEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
