// Build-your-own cartoon avatars for family accounts, shared by every James Games game that has
// sign-in (Pinochle, Tile Tycoon, Yaniv) and the Family Stats page.
// An avatar is a small object of numbers, e.g. { skin: 2, hair: 3, hc: 1, eyes: 0, ... }, saved on the
// account (pinochle_players.avatar) and drawn here as an SVG. Each number picks one option from the
// lists below, so nothing a player types ever ends up inside the picture.
import { account, supabaseClient as sb, setAvatar } from './account.js';

// ---------------------------------------------------------------- the options
const BG = ['#74c0fc', '#ffa8a8', '#b2f2bb', '#ffe066', '#d0bfff', '#ffc078', '#63e6be', '#f783ac', '#a5d8ff', '#ced4da'];
const SKIN = ['#ffe0c7', '#f9c9a0', '#e8a878', '#c68642', '#8d5524', '#5c3a1e', '#a9e34b', '#74c0fc'];
const HAIR_COLOR = ['#2b1d0e', '#6f4518', '#b5651d', '#e8c26b', '#f4e7b5', '#c92a2a', '#868e96', '#f06595', '#4dabf7', '#82c91e'];
const SHIRT = ['#e03131', '#1c7ed6', '#2f9e44', '#f59f00', '#7048e8', '#f06595', '#212529', '#ffffff', '#0ca678', '#fd7e14'];
const HAT_COLOR = '#e03131';

// One entry per part: the label kids see and how many choices there are.
const PARTS = {
  bg:    { n: BG.length }, skin: { n: SKIN.length }, hc: { n: HAIR_COLOR.length }, shirt: { n: SHIRT.length },
  hair:  { n: 9 }, eyes: { n: 6 }, mouth: { n: 5 }, hat: { n: 8 }, extra: { n: 5 },
};
const DEFAULT = { bg: 0, skin: 1, hc: 1, shirt: 1, hair: 1, eyes: 1, mouth: 0, hat: 0, extra: 0 };

export function normalize(a) {
  const out = {};
  for (const [k, p] of Object.entries(PARTS)) {
    const v = Number(a?.[k]);
    out[k] = Number.isInteger(v) && v >= 0 && v < p.n ? v : DEFAULT[k];
  }
  return out;
}
export function randomAvatar() {
  const a = {};
  for (const [k, p] of Object.entries(PARTS)) a[k] = Math.floor(Math.random() * p.n);
  if (Math.random() < 0.5) a.hat = 0;   // most people don't wear a hat
  if (Math.random() < 0.5) a.extra = 0;
  return a;
}

// ---------------------------------------------------------------- drawing
const INK = '#2b2b2b';
function hairBack(style, c) {
  switch (style) {
    case 3: return `<path d="M17 56 Q15 14 50 14 Q85 14 83 56 L86 96 Q50 104 14 96 Z" fill="${c}"/>`;          // long
    case 4: return `<g fill="${c}"><circle cx="50" cy="30" r="24"/><circle cx="28" cy="40" r="17"/><circle cx="72" cy="40" r="17"/><circle cx="24" cy="58" r="12"/><circle cx="76" cy="58" r="12"/></g>`; // curly
    case 5: return `<path d="M76 36 Q98 44 90 78 Q84 64 74 52 Z" fill="${c}"/>`;                                   // ponytail
    case 8: return `<path d="M20 56 Q16 20 50 18 Q84 20 80 56 L78 74 L22 74 Z" fill="${c}"/>`;                     // bob
    default: return '';
  }
}
function hairFront(style, c) {
  const top = `<path d="M21 54 Q19 20 50 20 Q81 20 79 54 Q74 36 52 34 Q30 33 21 54 Z" fill="${c}"/>`;
  switch (style) {
    case 1: return top;                                                                                             // short
    case 2: return `<path d="M21 52 L22 30 L30 34 L33 16 L42 28 L50 10 L58 28 L67 16 L70 34 L78 30 L79 52 Q72 36 50 35 Q28 36 21 52 Z" fill="${c}"/>`; // spiky
    case 3: case 8: return `<path d="M22 56 Q18 18 50 18 Q82 18 78 56 Q70 34 56 38 Q52 30 46 38 Q30 34 22 56 Z" fill="${c}"/>`; // fringe for long / bob
    case 4: return `<g fill="${c}"><circle cx="36" cy="28" r="11"/><circle cx="50" cy="24" r="12"/><circle cx="64" cy="28" r="11"/></g>`;
    case 5: return top + `<circle cx="78" cy="38" r="5" fill="#f06595"/>`;
    case 6: return `<rect x="43" y="8" width="14" height="34" rx="7" fill="${c}"/>`;                              // mohawk
    case 7: return top + `<circle cx="50" cy="15" r="11" fill="${c}"/>`;                                             // bun
    default: return '';                                                                                             // 0: no hair
  }
}
function eyes(style) {
  const pair = (f) => f(39) + f(61);
  switch (style) {
    case 0: return pair((x) => `<circle cx="${x}" cy="54" r="4" fill="${INK}"/>`);
    case 1: return pair((x) => `<circle cx="${x}" cy="53" r="7" fill="#fff" stroke="${INK}" stroke-width="1.5"/><circle cx="${x + 1}" cy="54" r="3.6" fill="${INK}"/><circle cx="${x + 2.3}" cy="52.4" r="1.2" fill="#fff"/>`);
    case 2: return pair((x) => `<path d="M${x - 5} 56 Q${x} 49 ${x + 5} 56" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`);
    case 3: return `<circle cx="39" cy="54" r="4" fill="${INK}"/><path d="M56 55 Q61 51 66 55" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
    case 4: return `<g fill="#1b1b1b"><rect x="28" y="47" width="20" height="13" rx="5"/><rect x="52" y="47" width="20" height="13" rx="5"/><rect x="46" y="50" width="8" height="3"/></g><path d="M31 50 L36 50" stroke="#fff" stroke-width="2" opacity=".6"/>`;
    case 5: return pair((x) => `<path d="M${x} 59 L${x - 6} 52 Q${x - 6} 47 ${x - 3} 47 Q${x} 47 ${x} 50 Q${x} 47 ${x + 3} 47 Q${x + 6} 47 ${x + 6} 52 Z" fill="#e03131"/>`);
    default: return '';
  }
}
function mouth(style) {
  switch (style) {
    case 0: return `<path d="M41 67 Q50 76 59 67" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
    case 1: return `<path d="M37 65 Q50 84 63 65 Z" fill="#8b1a1a"/><path d="M39 66 L61 66 L60 69 L40 69 Z" fill="#fff"/>`;
    case 2: return `<ellipse cx="50" cy="70" rx="5" ry="6" fill="#8b1a1a"/>`;
    case 3: return `<path d="M40 66 Q50 76 60 66 Z" fill="#8b1a1a"/><path d="M45 70 Q50 82 55 70 Z" fill="#f783ac"/>`;
    case 4: return `<path d="M42 70 Q52 72 59 65" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`;
    default: return '';
  }
}
function extra(style, hc) {
  switch (style) {
    case 1: return `<g fill="#b5651d" opacity=".7"><circle cx="32" cy="63" r="1.4"/><circle cx="36" cy="66" r="1.4"/><circle cx="30" cy="67" r="1.4"/><circle cx="68" cy="63" r="1.4"/><circle cx="64" cy="66" r="1.4"/><circle cx="70" cy="67" r="1.4"/></g>`;
    case 2: return `<g fill="#ff6b6b" opacity=".45"><ellipse cx="31" cy="65" rx="6" ry="4"/><ellipse cx="69" cy="65" rx="6" ry="4"/></g>`;
    case 3: return `<g fill="none" stroke="${INK}" stroke-width="2.2"><circle cx="39" cy="54" r="9"/><circle cx="61" cy="54" r="9"/><path d="M48 53 L52 53"/></g>`;
    case 4: return `<path d="M36 66 Q43 59 50 64 Q57 59 64 66 Q57 64 50 67 Q43 64 36 66 Z" fill="${hc}"/>`;
    default: return '';
  }
}
function hat(style, hc) {
  switch (style) {
    case 1: return `<path d="M20 44 Q22 13 50 13 Q78 13 80 44 Z" fill="${HAT_COLOR}"/><path d="M50 38 Q82 35 95 46 Q80 48 50 46 Z" fill="#a61e1e"/><circle cx="50" cy="14" r="3" fill="#a61e1e"/>`;
    case 2: return `<path d="M22 40 L24 12 L37 26 L50 6 L63 26 L76 12 L78 40 Z" fill="#fcc419" stroke="#e67700" stroke-width="2" stroke-linejoin="round"/><circle cx="50" cy="30" r="4" fill="#e03131"/><circle cx="34" cy="33" r="3" fill="#1c7ed6"/><circle cx="66" cy="33" r="3" fill="#2f9e44"/>`;
    case 3: return `<path d="M33 34 L50 -2 L67 34 Z" fill="#7048e8"/><path d="M39 22 L61 22 M44 12 L56 12" stroke="#ffe066" stroke-width="4"/><circle cx="50" cy="0" r="5" fill="#ffe066"/>`;
    case 4: return `<path d="M19 47 Q19 11 50 11 Q81 11 81 47 Z" fill="#1c7ed6"/><rect x="17" y="40" width="66" height="10" rx="5" fill="#1864ab"/><circle cx="50" cy="9" r="7" fill="#fff"/>`;
    case 5: return `<path d="M24 38 L56 -6 L78 38 Z" fill="#5f3dc4"/><ellipse cx="50" cy="39" rx="34" ry="6" fill="#4527a0"/><path d="M50 14 l2 5 5 .5 -4 3.5 1.2 5 -4.2 -2.7 -4.2 2.7 1.2 -5 -4 -3.5 5 -.5 Z" fill="#ffe066"/>`;
    case 6: return `<path d="M18 56 Q16 10 50 10 Q84 10 82 56" fill="none" stroke="#343a40" stroke-width="6"/><rect x="11" y="46" width="13" height="22" rx="6" fill="#e03131"/><rect x="76" y="46" width="13" height="22" rx="6" fill="#e03131"/>`;
    case 7: return `<g fill="${hc}" stroke="${INK}" stroke-width="1"><path d="M22 40 L24 12 L42 26 Z"/><path d="M78 40 L76 12 L58 26 Z"/></g><g fill="#f783ac"><path d="M26 34 L27 19 L37 27 Z"/><path d="M74 34 L73 19 L63 27 Z"/></g>`;
    default: return '';
  }
}

export function avatarSVG(raw, { size } = {}) {
  // the clip id only depends on the avatar, so the same avatar always gives the same HTML
  const a = normalize(raw), skin = SKIN[a.skin], hc = HAIR_COLOR[a.hc], id = 'jgav-' + Object.values(a).join('-');
  const dim = size ? `width="${size}" height="${size}"` : 'width="100%" height="100%"';
  return `<svg viewBox="0 0 100 100" ${dim} xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:block">
    <defs><clipPath id="${id}"><circle cx="50" cy="50" r="50"/></clipPath></defs>
    <g clip-path="url(#${id})">
      <rect width="100" height="100" fill="${BG[a.bg]}"/>
      ${hairBack(a.hair, hc)}
      <path d="M14 104 Q16 80 50 80 Q84 80 86 104 Z" fill="${SHIRT[a.shirt]}"/>
      <rect x="43" y="74" width="14" height="10" fill="${skin}"/>
      <circle cx="22" cy="57" r="6" fill="${skin}"/><circle cx="78" cy="57" r="6" fill="${skin}"/>
      <ellipse cx="50" cy="55" rx="28" ry="29" fill="${skin}"/>
      ${hairFront(a.hair, hc)}${a.extra <= 2 ? extra(a.extra, hc) : ''}${eyes(a.eyes)}${mouth(a.mouth)}${a.extra > 2 ? extra(a.extra, hc) : ''}${hat(a.hat, hc)}
    </g></svg>`;
}

// ---------------------------------------------------------------- who has which avatar
// Avatars of other people are looked up by account id and remembered on this device, so they also
// show offline. Games call wantAvatars(ids) when they see account ids and avatarHTML() when drawing.
const CACHE_KEY = 'jamesGames.avatars';
const cache = new Map();
try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'))) cache.set(k, v); } catch { /* */ }
const asked = new Set();
const listeners = new Set();
function saveCache() { try { localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries([...cache].slice(-200)))); } catch { /* */ } }
function changed() { saveCache(); for (const f of listeners) { try { f(); } catch (e) { console.warn(e); } } }
if (account.user?.avatar) cache.set(account.user.id, account.user.avatar);

export function onAvatars(f) { listeners.add(f); }
export function avatarOf(userId) {
  if (!userId) return null;
  if (account.user?.id === userId && account.user.avatar) return account.user.avatar;
  return cache.get(userId) || null;
}
export function rememberAvatar(userId, a) {
  if (!userId) return;
  if (a) cache.set(userId, normalize(a)); else cache.delete(userId);
  changed();
}

let pending = new Set(), batch = 0;
export function wantAvatars(ids) {
  for (const id of ids || []) if (id && /^[0-9a-f-]{36}$/i.test(id) && !asked.has(id)) { asked.add(id); pending.add(id); }
  if (!pending.size || batch || !sb) return;
  batch = setTimeout(async () => {
    const list = [...pending]; pending = new Set(); batch = 0;
    try {
      const { data, error } = await sb.from('pinochle_players').select('id, avatar').in('id', list);
      if (error) throw error;
      let any = false;
      for (const r of data || []) {
        const now = r.avatar ? normalize(r.avatar) : null, before = cache.get(r.id) || null;
        if (JSON.stringify(now) !== JSON.stringify(before)) { if (now) cache.set(r.id, now); else cache.delete(r.id); any = true; }
      }
      if (any) changed();
    } catch { for (const id of list) asked.delete(id); } // offline, or avatars not set up yet: try again later
  }, 50);
}

// The avatar as HTML for a round spot `size` wide (any CSS length), or `fallback` if they have none.
export function avatarHTML(userId, fallback = '', size = '1.25em') {
  const a = avatarOf(userId);
  if (!a) return fallback;
  return `<span class="jg-av" style="display:inline-block;vertical-align:middle;width:${size};height:${size};border-radius:50%;overflow:hidden;flex:none;line-height:0">${avatarSVG(a)}</span>`;
}

// ---------------------------------------------------------------- the avatar maker
const TABS = [
  { id: 'skin',  icon: '🙂', label: 'Face',  kind: 'color', colors: SKIN },
  { id: 'hair',  icon: '💇', label: 'Hair',  kind: 'shape', also: { id: 'hc', colors: HAIR_COLOR } },
  { id: 'eyes',  icon: '👀', label: 'Eyes',  kind: 'shape' },
  { id: 'mouth', icon: '👄', label: 'Mouth', kind: 'shape' },
  { id: 'hat',   icon: '🎩', label: 'Hat',   kind: 'shape' },
  { id: 'extra', icon: '✨', label: 'Extra', kind: 'shape' },
  { id: 'shirt', icon: '👕', label: 'Shirt', kind: 'color', colors: SHIRT, also: { id: 'bg', colors: BG, label: '🎨 Background' } },
];
const CSS = `
.jgam{position:fixed;inset:0;z-index:10000;background:rgba(10,16,32,.72);display:flex;align-items:center;justify-content:center;padding:12px;
  font:18px/1.3 ui-rounded,"SF Pro Rounded",system-ui,-apple-system,sans-serif;color:#1b2a4a;-webkit-user-select:none;user-select:none}
.jgam .box{background:#fff;border-radius:28px;width:min(760px,100%);max-height:100%;overflow:auto;padding:18px;box-shadow:0 20px 60px rgba(0,0,0,.5)}
.jgam h2{margin:0 0 10px;text-align:center;font-size:28px}
.jgam .top{display:flex;gap:18px;align-items:center;justify-content:center;flex-wrap:wrap}
.jgam .big{width:150px;height:150px;border-radius:50%;box-shadow:0 6px 0 rgba(0,0,0,.15)}
.jgam .tabs{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:14px 0 10px}
.jgam button{font:inherit;cursor:pointer;border:0;border-radius:16px;min-height:56px;background:#eef1f7;color:#1b2a4a;font-weight:800}
.jgam .tab{padding:0 12px;min-width:64px;font-size:16px;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.1}
.jgam .tab b{font-size:26px}
.jgam .tab.on{background:#1b2a4a;color:#fff}
.jgam .opts{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:10px}
.jgam .opt{min-height:76px;padding:6px;border:4px solid transparent}
.jgam .opt.on{border-color:#ffb703;background:#fff3bf}
.jgam .sw{min-height:60px;border:4px solid rgba(0,0,0,.08)}
.jgam .sw.on{border-color:#1b2a4a;box-shadow:0 0 0 3px #ffb703}
.jgam .sub{margin:14px 0 6px;font-weight:800;color:#4a5878}
.jgam .row{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px}
.jgam .act{padding:0 22px;font-size:20px;min-height:64px}
.jgam .go{background:#2bb673;color:#fff}
.jgam .msg{text-align:center;color:#c92a2a;font-weight:700;margin-top:10px}
`;

// Opens the avatar maker for the signed-in player. Resolves with the saved avatar, or null if cancelled.
export function openAvatarBuilder() {
  if (!account.user) return Promise.resolve(null);
  if (!document.getElementById('jgam-css')) {
    const st = document.createElement('style'); st.id = 'jgam-css'; st.textContent = CSS; document.head.append(st);
  }
  let a = normalize(account.user.avatar || randomAvatar()), tab = account.user.avatar ? 'hair' : 'skin', msg = '', busy = false;
  const el = document.createElement('div');
  el.className = 'jgam';
  document.body.append(el);
  return new Promise((done) => {
    const close = (v) => { el.remove(); done(v); };
    const draw = () => {
      const t = TABS.find((x) => x.id === tab);
      const shapes = (part) => Array.from({ length: PARTS[part].n }, (_, i) =>
        `<button class="opt ${a[part] === i ? 'on' : ''}" data-set="${part}" data-v="${i}" aria-label="${part} ${i + 1}">${avatarSVG({ ...a, [part]: i }, { size: 60 })}</button>`).join('');
      const swatches = (part, colors) => colors.map((c, i) =>
        `<button class="sw ${a[part] === i ? 'on' : ''}" style="background:${c}" data-set="${part}" data-v="${i}" aria-label="${part} color ${i + 1}"></button>`).join('');
      let body = t.kind === 'color' ? `<div class="opts">${swatches(t.id, t.colors)}</div>` : `<div class="opts">${shapes(t.id)}</div>`;
      if (t.also) body += `<div class="sub">${t.also.label || '🎨 Color'}</div><div class="opts">${swatches(t.also.id, t.also.colors)}</div>`;
      el.innerHTML = `<div class="box" role="dialog" aria-label="Make your avatar">
        <h2>🎨 Make your avatar</h2>
        <div class="top"><div class="big">${avatarSVG(a)}</div>
          <button class="act" data-do="random">🎲 Surprise me</button></div>
        <div class="tabs">${TABS.map((x) => `<button class="tab ${x.id === tab ? 'on' : ''}" data-tab="${x.id}"><b>${x.icon}</b>${x.label}</button>`).join('')}</div>
        ${body}
        ${msg ? `<div class="msg">${msg}</div>` : ''}
        <div class="row"><button class="act" data-do="cancel">↩️ Cancel</button><button class="act go" data-do="save" ${busy ? 'disabled' : ''}>${busy ? '⏳ Saving…' : '✅ Save'}</button></div>
      </div>`;
    };
    el.addEventListener('click', async (e) => {
      if (e.target === el) return close(null);
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tab) tab = b.dataset.tab;
      else if (b.dataset.set) a = normalize({ ...a, [b.dataset.set]: Number(b.dataset.v) });
      else if (b.dataset.do === 'random') a = normalize(randomAvatar());
      else if (b.dataset.do === 'cancel') return close(null);
      else if (b.dataset.do === 'save' && !busy) {
        busy = true; msg = ''; draw();
        try {
          await setAvatar(a);
          rememberAvatar(account.user.id, a);
          return close(a);
        } catch (err) { msg = String(err.message || err).replace(/[<>&]/g, ''); busy = false; }
      }
      draw();
    });
    draw();
  });
}
