// Pocket Pet rules: how the pet's needs go down over time and what each care action does.
// The real pet lives in Supabase (supabase/pocket_pet.sql does the same sums on the server, so nobody can
// cheat by changing their clock). This file is used to draw the meters smoothly between server calls,
// for the ?demo mode, and by test/pet.test.js, which checks that it matches the SQL.
//
// The big promise: every need lasts 48 hours from full, so a pet that was looked after is fine for two whole days.
// Energy never makes it sick: a tired pet just falls asleep by itself.
// Care only ever makes things better. Nothing bad happens before a need reaches 0, and the worst thing that
// happens then is a tummy ache (sick): the pet waits for 💊, it never runs away or dies.

export const HOURS_TO_EMPTY = 48;     // a full need takes 48 hours to run out while awake
export const SLEEP_SLOW = 0.5;        // asleep, food/fun/clean go down half as fast (so a tucked-in pet lasts 4 days)
export const SLEEP_FILL_HOURS = 1;    // asleep, energy goes from 0 to full in an hour
export const NEEDS = ['food', 'fun', 'clean', 'energy'];
export const START_COINS = 20;
export const PLAY_COINS_PER_GAME = 25;
export const PLAY_COINS_PER_DAY = 60;
export const PLAY_FUN = 50;      // one game a day keeps fun topped up (a day of fun is 50)
export const PET_FUN = 5;
export const HEART_FUN = 10;
export const TREAT_FOOD = 15, TREAT_FUN = 20;
export const GIFT_MIN = 10, GIFT_MAX = 25, GIFT_ITEM_CHANCE = 0.25, GIFT_ITEM_MAX_PRICE = 40;

export const SHAPES = ['blob', 'kitty', 'bunny', 'bear', 'dino', 'octo'];
export const COLORS = ['#ff8fab', '#ffb347', '#ffd43b', '#8ce99a', '#38d9a9', '#66d9e8', '#74c0fc', '#b197fc', '#e599f7', '#ced4da'];
export const PATTERNS = ['plain', 'spots', 'stripes', 'belly'];
export const EYES = ['round', 'sparkle', 'big', 'lashes'];

// Everything in the shop. supabase/pocket_pet.sql has the same ids, kinds and prices (the test checks).
export const CATALOG = [
  { id: 'bow', kind: 'hat', emoji: '🎀', name: 'Bow', price: 15 },
  { id: 'flower', kind: 'hat', emoji: '🌸', name: 'Flower', price: 15 },
  { id: 'cap', kind: 'hat', emoji: '🧢', name: 'Cap', price: 20 },
  { id: 'party', kind: 'hat', emoji: '🥳', name: 'Party hat', price: 25 },
  { id: 'glasses', kind: 'hat', emoji: '🕶️', name: 'Cool glasses', price: 30 },
  { id: 'headphones', kind: 'hat', emoji: '🎧', name: 'Headphones', price: 35 },
  { id: 'tophat', kind: 'hat', emoji: '🎩', name: 'Top hat', price: 40 },
  { id: 'halo', kind: 'hat', emoji: '😇', name: 'Halo', price: 45 },
  { id: 'gradcap', kind: 'hat', emoji: '🎓', name: 'Smart hat', price: 50 },
  { id: 'crown', kind: 'hat', emoji: '👑', name: 'Crown', price: 60 },
  { id: 'wizard', kind: 'hat', emoji: '🧙', name: 'Wizard hat', price: 70 },
  { id: 'horn', kind: 'hat', emoji: '🦄', name: 'Unicorn horn', price: 80 },
  { id: 'garden', kind: 'room', emoji: '🌻', name: 'Garden', price: 50 },
  { id: 'beach', kind: 'room', emoji: '🏖️', name: 'Beach', price: 80 },
  { id: 'snow', kind: 'room', emoji: '⛄', name: 'Snowy hill', price: 80 },
  { id: 'candy', kind: 'room', emoji: '🍭', name: 'Candy land', price: 100 },
  { id: 'space', kind: 'room', emoji: '🚀', name: 'Outer space', price: 120 },
  { id: 'cookie', kind: 'treat', emoji: '🍪', name: 'Cookie', price: 3 },
  { id: 'melon', kind: 'treat', emoji: '🍉', name: 'Melon', price: 3 },
  { id: 'icecream', kind: 'treat', emoji: '🍦', name: 'Ice cream', price: 4 },
  { id: 'donut', kind: 'treat', emoji: '🍩', name: 'Donut', price: 4 },
  { id: 'cupcake', kind: 'treat', emoji: '🧁', name: 'Cupcake', price: 5 },
  { id: 'pizza', kind: 'treat', emoji: '🍕', name: 'Pizza', price: 5 },
];
export const item = (id) => CATALOG.find((c) => c.id === id) || null;

// Growing up goes by days you looked after it, not by time, so a pet never grows up while nobody's watching.
export const STAGES = [
  { id: 'egg', name: 'Egg', from: 0 },
  { id: 'baby', name: 'Baby', from: 1 },
  { id: 'kid', name: 'Kid', from: 3 },
  { id: 'teen', name: 'Big kid', from: 7 },
  { id: 'grown', name: 'Grown-up', from: 14 },
];
export function stageOf(pet) {
  if (!pet || !pet.hatched_at) return STAGES[0];
  let s = STAGES[1];
  for (const x of STAGES) if (x.id !== 'egg' && pet.care_days >= x.from) s = x;
  return s;
}
export function nextStage(pet) {
  const i = STAGES.indexOf(stageOf(pet));
  return STAGES[i + 1] || null;
}

const ms = (t) => (typeof t === 'number' ? t : Date.parse(t));
const iso = (t) => new Date(t).toISOString();
const clamp = (v) => Math.max(0, Math.min(100, v));

// The calendar day for the player (YYYY-MM-DD in their time zone), used for streaks and the daily gift.
export function localDay(t, tz) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms(t)));
  } catch {
    return new Date(ms(t)).toISOString().slice(0, 10);
  }
}
const dayNum = (d) => Math.round(Date.parse(d + 'T00:00:00Z') / 86400000);

// Where the needs are at time `now` (a new object; the input isn't changed).
export function settle(pet, now) {
  const p = { ...pet };
  const t = ms(now), u = ms(p.updated_at);
  if (!p.hatched_at) { if (t > u) p.updated_at = iso(t); return p; }
  if (t <= u) return p;
  const h = (t - u) / 3600000, r = 100 / HOURS_TO_EMPTY;
  // Awake, energy runs down; when it reaches 0 the pet falls asleep by itself (so being tired never makes it sick).
  const awakeH = p.sleeping ? 0 : Math.min(h, p.energy / r);
  const asleepH = h - awakeH;
  const down = awakeH * r + asleepH * r * SLEEP_SLOW;
  p.food = clamp(p.food - down);
  p.fun = clamp(p.fun - down);
  p.clean = clamp(p.clean - down);
  if (asleepH > 0) { p.energy = clamp((p.sleeping ? p.energy : 0) + (asleepH * 100) / SLEEP_FILL_HOURS); p.sleeping = true; }
  else p.energy = clamp(p.energy - awakeH * r);
  if (!p.sick && Math.min(p.food, p.fun, p.clean) <= 0) { p.sick = true; p.streak = 0; }
  p.updated_at = iso(t);
  return p;
}

// Hours until the first need runs out (and the pet would get a tummy ache), from a settled pet.
export function hoursLeft(p) {
  if (!p.hatched_at || p.sick) return 0;
  const r = 100 / HOURS_TO_EMPTY;
  const low = Math.min(p.food, p.fun, p.clean);
  if (p.sleeping) return low / (r * SLEEP_SLOW);
  const awake = p.energy / r; // then it naps, and things go down half as fast
  return low <= awake * r ? low / r : awake + (low - awake * r) / (r * SLEEP_SLOW);
}

export function mood(p) {
  if (!p.hatched_at) return 'egg';
  if (p.sick) return 'sick';
  if (p.sleeping) return 'sleeping';
  const low = Math.min(p.food, p.fun, p.clean, p.energy);
  if (low < 25) return 'sad';
  if (low < 50) return 'okay';
  return 'happy';
}

export function cleanLook(look) {
  const l = look && typeof look === 'object' ? look : {};
  const c = Number.isInteger(l.color) && l.color >= 0 && l.color < COLORS.length ? l.color : 0;
  return {
    shape: SHAPES.includes(l.shape) ? l.shape : 'blob',
    color: c,
    pattern: PATTERNS.includes(l.pattern) ? l.pattern : 'plain',
    eyes: EYES.includes(l.eyes) ? l.eyes : 'round',
  };
}
export function cleanName(n) {
  const s = String(n ?? '').replace(/\s+/g, ' ').trim().slice(0, 16);
  if (!s) throw new Error('Give your pet a name!');
  return s;
}

export function createPet(owner, name, look, now, tz) {
  return {
    owner, name: cleanName(name), look: cleanLook(look), hat: '', room: 'home', items: [], coins: START_COINS,
    food: 100, fun: 100, clean: 100, energy: 100, sleeping: false, sick: false, sick_count: 0,
    hatched_at: null, updated_at: iso(ms(now)), created_at: iso(ms(now)), tz: tz || 'UTC',
    care_days: 0, streak: 0, best_streak: 0, last_care_day: null, gift_day: null, play_day: null, play_coins: 0, hearts_got: 0,
  };
}

// A visit that looks after the pet: counts the day for growing up and for the streak.
// Missing one day doesn't break a streak (it only resets when the pet gets a tummy ache, or after 2 missed days).
function care(p, day) {
  if (p.sick || !p.hatched_at) return;
  if (!p.last_care_day) { p.care_days = 1; p.streak = 1; }
  else if (day > p.last_care_day) {
    p.care_days += 1;
    p.streak = dayNum(day) - dayNum(p.last_care_day) <= 2 && p.streak > 0 ? p.streak + 1 : 1;
  } else if (p.streak === 0) p.streak = 1;
  if (!(day < p.last_care_day)) p.last_care_day = day;
  p.best_streak = Math.max(p.best_streak, p.streak);
}

const say = (m) => { const e = new Error(m); e.friendly = true; return e; };

// Do one thing to the pet. Returns { pet, result } or throws an Error with a kid-friendly message.
// `rand` is only used by the daily gift.
export function act(pet, action, arg, now, tz, rand = Math.random) {
  const p = settle(pet, now);
  const day = localDay(now, tz);
  p.tz = tz || p.tz;
  const result = {};
  const awake = () => { if (p.sleeping) throw say('Shh! I’m sleeping. Wake me up first. 😴'); };
  const notSick = () => { if (p.sick) throw say('I have a tummy ache… 🤒 I need medicine first! 💊'); };
  const hatched = () => { if (!p.hatched_at) throw say('Hatch the egg first! 🥚'); };
  switch (action) {
    case 'hatch':
      if (p.hatched_at) throw say('Already hatched!');
      p.hatched_at = iso(ms(now)); p.updated_at = iso(ms(now));
      care(p, day); break;
    case 'feed': {
      hatched(); notSick(); awake();
      if (!arg || arg === 'meal') {
        if (p.food >= 98) throw say('I’m full! 😋');
        p.food = 100;
      } else {
        const it = item(arg);
        if (!it || it.kind !== 'treat') throw say('That isn’t a treat.');
        if (p.coins < it.price) throw say(`You need ${it.price} 🪙 for that.`);
        p.coins -= it.price;
        p.food = clamp(p.food + TREAT_FOOD);
        p.fun = clamp(p.fun + TREAT_FUN);
      }
      care(p, day); break;
    }
    case 'play': {
      hatched(); notSick(); awake();
      if (p.play_day !== day) { p.play_day = day; p.play_coins = 0; }
      const n = /^\d{1,4}$/.test(String(arg ?? '')) ? Number(arg) : 0;
      const got = Math.max(0, Math.min(n, PLAY_COINS_PER_GAME, PLAY_COINS_PER_DAY - p.play_coins));
      p.coins += got; p.play_coins += got; result.coins = got;
      p.fun = clamp(p.fun + PLAY_FUN);
      care(p, day); break;
    }
    case 'pet':
      hatched();
      if (!p.sick) p.fun = clamp(p.fun + PET_FUN);
      care(p, day); break;
    case 'clean':
      hatched(); notSick();
      p.clean = 100;
      care(p, day); break;
    case 'sleep':
      hatched(); notSick();
      if (p.sleeping) throw say('Already asleep. 💤');
      p.sleeping = true;
      care(p, day); break;
    case 'wake':
      hatched();
      if (!p.sleeping) throw say('I’m already awake!');
      p.sleeping = false;
      care(p, day); break;
    case 'medicine':
      hatched();
      if (!p.sick) throw say('I feel great! No medicine needed. 😊');
      p.sick = false; p.sick_count += 1;
      p.food = 100; p.fun = 100; p.clean = 100; p.energy = 100;
      care(p, day); break;
    case 'gift': {
      hatched();
      if (p.gift_day === day) throw say('You already opened today’s present. Come back tomorrow! 🎁');
      p.gift_day = day;
      const coins = GIFT_MIN + Math.floor(rand() * (GIFT_MAX - GIFT_MIN + 1));
      p.coins += coins; result.coins = coins;
      if (rand() < GIFT_ITEM_CHANCE) {
        const can = CATALOG.filter((c) => c.kind === 'hat' && c.price <= GIFT_ITEM_MAX_PRICE && !p.items.includes(c.id));
        if (can.length) { const c = can[Math.floor(rand() * can.length)]; p.items = [...p.items, c.id]; result.item = c.id; }
      }
      care(p, day); break;
    }
    case 'buy': {
      const it = item(arg);
      if (!it || it.kind === 'treat') throw say('That isn’t in the shop.');
      if (p.items.includes(it.id)) throw say('You already have that!');
      if (p.coins < it.price) throw say(`You need ${it.price} 🪙 for that.`);
      p.coins -= it.price; p.items = [...p.items, it.id];
      break;
    }
    case 'wear':
      if (arg && !p.items.includes(arg)) throw say('Buy it in the shop first.');
      if (arg && item(arg)?.kind !== 'hat') throw say('You can’t wear that.');
      p.hat = arg || ''; break;
    case 'room':
      if (arg && arg !== 'home' && !p.items.includes(arg)) throw say('Buy it in the shop first.');
      if (arg && arg !== 'home' && item(arg)?.kind !== 'room') throw say('That isn’t a room.');
      p.room = arg || 'home'; break;
    case 'style': {
      let l; try { l = typeof arg === 'string' ? JSON.parse(arg) : arg; } catch { l = null; }
      p.look = cleanLook(l); break;
    }
    case 'rename':
      p.name = cleanName(arg); break;
    default:
      throw say('Unknown action.');
  }
  return { pet: p, result };
}
