// Draws the pet (and its egg) as SVG. Every pet is built from its look: a shape, a color, a pattern and eyes,
// and gets bigger (with feet, then arms) as it grows up. Mood changes the face.
import { COLORS } from './pet.js';

let uid = 0;
const SCALE = { egg: 1, baby: 0.62, kid: 0.76, teen: 0.88, grown: 1 };
const EYE = { baby: 1.25, kid: 1.12, teen: 1.02, grown: 0.95, egg: 1 };

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f)));
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, '0')).join('');
}

// The body outline for each shape (used for the fill and to clip the pattern).
function bodyPath(shape) {
  switch (shape) {
    case 'octo':
      return 'M34,128 C34,70 62,52 100,52 C138,52 166,70 166,128 L166,170 Q158,186 148,170 Q138,186 128,170 Q118,186 108,170 Q100,184 92,170 Q82,186 72,170 Q62,186 52,170 Q42,186 34,170 Z';
    case 'blob':
      return 'M100,52 C112,40 122,46 118,56 C150,62 170,92 170,126 C170,164 140,184 100,184 C60,184 30,164 30,126 C30,88 58,58 100,52 Z';
    default: // kitty, bunny, bear, dino: a round body
      return 'M100,58 C142,58 168,88 168,124 C168,162 140,184 100,184 C60,184 32,162 32,124 C32,88 58,58 100,58 Z';
  }
}

function ears(shape, c, dark, inner) {
  switch (shape) {
    case 'kitty':
      return `<path d="M46,96 L50,40 L90,64 Z" fill="${c}" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M154,96 L150,40 L110,64 Z" fill="${c}" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>
        <path d="M54,82 L56,54 L78,68 Z" fill="${inner}"/><path d="M146,82 L144,54 L122,68 Z" fill="${inner}"/>`;
    case 'bunny':
      return `<ellipse cx="76" cy="36" rx="15" ry="40" transform="rotate(-12 76 60)" fill="${c}" stroke="${dark}" stroke-width="3"/>
        <ellipse cx="124" cy="36" rx="15" ry="40" transform="rotate(12 124 60)" fill="${c}" stroke="${dark}" stroke-width="3"/>
        <ellipse cx="76" cy="38" rx="7" ry="28" transform="rotate(-12 76 60)" fill="${inner}"/>
        <ellipse cx="124" cy="38" rx="7" ry="28" transform="rotate(12 124 60)" fill="${inner}"/>`;
    case 'bear':
      return `<circle cx="52" cy="72" r="20" fill="${c}" stroke="${dark}" stroke-width="3"/><circle cx="148" cy="72" r="20" fill="${c}" stroke="${dark}" stroke-width="3"/>
        <circle cx="52" cy="72" r="10" fill="${inner}"/><circle cx="148" cy="72" r="10" fill="${inner}"/>`;
    case 'dino': {
      const sp = [[62, 70], [82, 58], [104, 54], [126, 58], [146, 70]];
      return `<path d="M160,150 Q196,150 194,118 Q184,140 162,132 Z" fill="${c}" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>`
        + sp.map(([x, y]) => `<path d="M${x - 11},${y + 8} L${x},${y - 16} L${x + 11},${y + 8} Z" fill="${inner}" stroke="${dark}" stroke-width="3" stroke-linejoin="round"/>`).join('');
    }
    case 'blob':
      return '';
    case 'octo':
      return '';
    default:
      return '';
  }
}

function pattern(kind, c, id) {
  const light = shade(c, 0.45), dark = shade(c, -0.18);
  switch (kind) {
    case 'spots':
      return `<g clip-path="url(#${id})" fill="${dark}" opacity=".55"><circle cx="58" cy="98" r="11"/><circle cx="148" cy="112" r="9"/><circle cx="64" cy="160" r="8"/><circle cx="142" cy="160" r="12"/><circle cx="118" cy="72" r="7"/></g>`;
    case 'stripes':
      return `<g clip-path="url(#${id})" stroke="${dark}" stroke-width="9" fill="none" opacity=".5" stroke-linecap="round"><path d="M30,96 Q46,100 52,116"/><path d="M28,132 Q44,134 50,148"/><path d="M170,96 Q154,100 148,116"/><path d="M172,132 Q156,134 150,148"/><path d="M90,56 Q100,70 110,56"/></g>`;
    case 'belly':
      return `<g clip-path="url(#${id})"><ellipse cx="100" cy="166" rx="44" ry="34" fill="${light}"/></g>`;
    default:
      return '';
  }
}

function eyes(kind, moodName, gaze, size, c) {
  const L = 76, R = 124, Y = 112;
  if (moodName === 'sleeping') {
    return `<g stroke="#2b2d42" stroke-width="4" fill="none" stroke-linecap="round"><path d="M${L - 11},${Y} Q${L},${Y + 8} ${L + 11},${Y}"/><path d="M${R - 11},${Y} Q${R},${Y + 8} ${R + 11},${Y}"/></g>`;
  }
  if (moodName === 'joy') {
    return `<g stroke="#2b2d42" stroke-width="5" fill="none" stroke-linecap="round"><path d="M${L - 11},${Y + 4} Q${L},${Y - 10} ${L + 11},${Y + 4}"/><path d="M${R - 11},${Y + 4} Q${R},${Y - 10} ${R + 11},${Y + 4}"/></g>`;
  }
  const big = kind === 'big' ? 1.25 : 1;
  const w = 12 * size * big, p = (kind === 'sparkle' ? 9 : 7) * size * big;
  const gx = gaze === 'left' ? -5 : gaze === 'right' ? 5 : 0, gy = gaze ? 0 : 1;
  const one = (x) => {
    let s = `<circle cx="${x}" cy="${Y}" r="${w}" fill="#fff" stroke="#2b2d42" stroke-width="2.5"/>
      <circle cx="${x + gx}" cy="${Y + gy}" r="${p}" fill="#2b2d42"/>
      <circle cx="${x + gx + p * 0.35}" cy="${Y + gy - p * 0.4}" r="${p * 0.35}" fill="#fff"/>`;
    if (kind === 'sparkle') s += `<circle cx="${x + gx - p * 0.4}" cy="${Y + gy + p * 0.35}" r="${p * 0.18}" fill="#fff"/>`;
    if (kind === 'lashes') {
      const side = x < 100 ? -1 : 1;
      s += `<g stroke="#2b2d42" stroke-width="3" stroke-linecap="round"><path d="M${x + side * w * 0.6},${Y - w * 0.8} l${side * 5},-6"/><path d="M${x + side * w * 0.95},${Y - w * 0.3} l${side * 7},-3"/></g>`;
    }
    // droopy lids when sick, sad brows when sad
    if (moodName === 'sick') s += `<path d="M${x - w - 2},${Y - 1} A${w + 2},${w + 2} 0 0 1 ${x + w + 2},${Y - 1} Z" fill="${c}" stroke="#2b2d42" stroke-width="2.5"/>`;
    if (moodName === 'sad') s += `<path d="M${x - w},${Y - w - 8} L${x + w},${Y - w - 8 + (x < 100 ? -7 : 7)}" stroke="#2b2d42" stroke-width="4" stroke-linecap="round"/>`;
    return s;
  };
  return one(L) + one(R);
}

function mouth(moodName, open) {
  const Y = 140;
  if (open) return `<ellipse cx="100" cy="${Y + 2}" rx="13" ry="11" fill="#7a1e2c" stroke="#2b2d42" stroke-width="3"/><ellipse cx="100" cy="${Y + 8}" rx="7" ry="4" fill="#ff8fa3"/>`;
  const st = 'stroke="#2b2d42" stroke-width="4.5" fill="none" stroke-linecap="round"';
  switch (moodName) {
    case 'happy': case 'joy': return `<path d="M84,${Y - 4} Q100,${Y + 14} 116,${Y - 4}" ${st}/>`;
    case 'okay': return `<path d="M90,${Y} Q100,${Y + 6} 110,${Y}" ${st}/>`;
    case 'sad': return `<path d="M88,${Y + 6} Q100,${Y - 6} 112,${Y + 6}" ${st}/>`;
    case 'sick': return `<path d="M86,${Y + 2} q5,-6 10,0 t10,0 t10,0" ${st}/>`;
    case 'sleeping': return `<ellipse cx="100" cy="${Y + 1}" rx="5" ry="4" fill="#2b2d42"/>`;
    default: return `<path d="M88,${Y - 2} Q100,${Y + 10} 112,${Y - 2}" ${st}/>`;
  }
}

// Hats and other things to wear, drawn on top of the head.
function hat(id, shape) {
  const top = shape === 'blob' ? 50 : shape === 'octo' ? 52 : 58;
  const emoji = (e, x, y, s) => `<text x="${x}" y="${y}" font-size="${s}" text-anchor="middle">${e}</text>`;
  switch (id) {
    case 'bow': return emoji('🎀', 134, top + 16, 40);
    case 'flower': return emoji('🌸', 64, top + 18, 40);
    case 'cap': return emoji('🧢', 100, top + 14, 66);
    case 'tophat': return emoji('🎩', 100, top + 10, 66);
    case 'gradcap': return emoji('🎓', 100, top + 12, 66);
    case 'crown': return emoji('👑', 100, top + 8, 58);
    case 'party':
      return `<g transform="translate(100 ${top + 4}) rotate(12)"><path d="M-22,0 L0,-62 L22,0 Z" fill="#4dabf7" stroke="#2b2d42" stroke-width="3" stroke-linejoin="round"/>
        <path d="M-15,-18 L15,-18 M-8,-38 L8,-38" stroke="#ffd43b" stroke-width="7"/><circle cx="0" cy="-64" r="9" fill="#ff6b6b" stroke="#2b2d42" stroke-width="3"/></g>`;
    case 'halo':
      return `<ellipse cx="100" cy="${top - 18}" rx="36" ry="10" fill="none" stroke="#ffd43b" stroke-width="8"/><ellipse cx="100" cy="${top - 18}" rx="36" ry="10" fill="none" stroke="#fab005" stroke-width="2"/>`;
    case 'wizard':
      return `<g><path d="M58,${top + 6} Q100,${top + 20} 142,${top + 6} Q100,${top - 4} 58,${top + 6} Z" fill="#5f3dc4" stroke="#2b2d42" stroke-width="3"/>
        <path d="M74,${top + 6} Q96,${top - 80} 132,${top - 64} Q110,${top - 50} 126,${top + 6} Z" fill="#7048e8" stroke="#2b2d42" stroke-width="3" stroke-linejoin="round"/>
        <text x="98" y="${top - 16}" font-size="18" text-anchor="middle">⭐</text><text x="112" y="${top - 40}" font-size="12" text-anchor="middle">✨</text></g>`;
    case 'horn':
      return `<g><path d="M88,${top + 14} L100,${top - 46} L112,${top + 14} Z" fill="#ffe066" stroke="#2b2d42" stroke-width="3" stroke-linejoin="round"/>
        <path d="M91,${top + 2} L109,${top - 6} M94,${top - 12} L106,${top - 18} M97,${top - 26} L103,${top - 30}" stroke="#f59f00" stroke-width="3"/></g>`;
    case 'glasses':
      return `<g><rect x="56" y="100" width="40" height="26" rx="10" fill="#212529" stroke="#2b2d42" stroke-width="3"/><rect x="104" y="100" width="40" height="26" rx="10" fill="#212529" stroke="#2b2d42" stroke-width="3"/>
        <path d="M96,110 L104,110" stroke="#2b2d42" stroke-width="4"/><path d="M62,106 L74,106" stroke="#fff" stroke-width="3" opacity=".6" stroke-linecap="round"/><path d="M110,106 L122,106" stroke="#fff" stroke-width="3" opacity=".6" stroke-linecap="round"/></g>`;
    case 'headphones':
      return `<g><path d="M40,112 C40,${top - 16} 160,${top - 16} 160,112" fill="none" stroke="#343a40" stroke-width="10" stroke-linecap="round"/>
        <rect x="26" y="100" width="22" height="36" rx="10" fill="#e03131" stroke="#2b2d42" stroke-width="3"/><rect x="152" y="100" width="22" height="36" rx="10" fill="#e03131" stroke="#2b2d42" stroke-width="3"/></g>`;
    default: return '';
  }
}

// opts: { look, stage ('baby'…'grown'), mood ('happy','okay','sad','sick','sleeping','joy'), hat, gaze ('left'|'right'), open (mouth) }
export function petSVG({ look, stage = 'kid', mood = 'happy', hat: hatId = '', gaze = '', open = false } = {}) {
  const l = look || {};
  const c = COLORS[l.color] || COLORS[0], dark = shade(c, -0.45), inner = shade(c, 0.5);
  const id = 'pp' + ++uid;
  const s = SCALE[stage] || 1, es = EYE[stage] || 1;
  const shape = l.shape || 'blob';
  const legs = stage === 'baby' || shape === 'octo' ? '' : `<ellipse cx="72" cy="184" rx="20" ry="11" fill="${shade(c, -0.15)}" stroke="${dark}" stroke-width="3"/><ellipse cx="128" cy="184" rx="20" ry="11" fill="${shade(c, -0.15)}" stroke="${dark}" stroke-width="3"/>`;
  const arms = stage === 'teen' || stage === 'grown'
    ? `<ellipse cx="34" cy="138" rx="12" ry="20" transform="rotate(25 34 138)" fill="${c}" stroke="${dark}" stroke-width="3"/><ellipse cx="166" cy="138" rx="12" ry="20" transform="rotate(-25 166 138)" fill="${c}" stroke="${dark}" stroke-width="3"/>` : '';
  const body = bodyPath(shape);
  const sickTint = mood === 'sick' ? `<path d="${body}" fill="#94d82d" opacity=".28"/>` : '';
  const sweat = mood === 'sick' ? '<path d="M150,92 q8,12 0,18 q-8,-6 0,-18 Z" fill="#74c0fc" stroke="#1c7ed6" stroke-width="2"/>' : '';
  const blush = mood === 'sick' ? '' : `<ellipse cx="62" cy="134" rx="10" ry="6" fill="#ff6b9a" opacity=".38"/><ellipse cx="138" cy="134" rx="10" ry="6" fill="#ff6b9a" opacity=".38"/>`;
  const shine = `<ellipse cx="70" cy="80" rx="14" ry="8" transform="rotate(-30 70 80)" fill="#fff" opacity=".35"/>`;
  const octoMarks = shape === 'octo' ? `<g fill="${inner}" opacity=".8"><circle cx="58" cy="164" r="3"/><circle cx="80" cy="166" r="3"/><circle cx="120" cy="166" r="3"/><circle cx="142" cy="164" r="3"/></g>` : '';
  const kittyWhiskers = shape === 'kitty' ? `<g stroke="${dark}" stroke-width="2.5" stroke-linecap="round" opacity=".7"><path d="M52,132 L30,128 M52,140 L30,144 M148,132 L170,128 M148,140 L170,144"/></g>` : '';
  const nose = shape === 'bear' || shape === 'kitty' ? `<ellipse cx="100" cy="128" rx="6" ry="4.5" fill="${dark}"/>` : '';
  return `<svg viewBox="-20 -50 240 250" xmlns="http://www.w3.org/2000/svg" class="petsvg" aria-hidden="true">
    <defs><clipPath id="${id}"><path d="${body}"/></clipPath></defs>
    <ellipse cx="100" cy="192" rx="${62 * s}" ry="${8 * s}" fill="#000" opacity=".18"/>
    <g transform="translate(100 192) scale(${s}) translate(-100 -192)">
      ${ears(shape, c, dark, inner)}${legs}${arms}
      <path d="${body}" fill="${c}" stroke="${dark}" stroke-width="3.5" stroke-linejoin="round"/>
      ${pattern(l.pattern, c, id)}${octoMarks}${shine}${sickTint}${blush}${kittyWhiskers}
      ${eyes(l.eyes, mood, gaze, es, c)}${nose}${mouth(mood, open)}${sweat}
      ${hat(hatId, shape)}
    </g>
  </svg>`;
}

// The egg, with more cracks as it gets tapped (0–4).
export function eggSVG(look, cracks = 0) {
  const c = COLORS[look?.color] || COLORS[0], dark = shade(c, -0.4), light = shade(c, 0.55);
  const cr = [
    'M70,96 L82,104 L76,114',
    'M118,88 L128,98 L120,106 L130,114',
    'M60,128 L74,132 L70,144 L84,148',
    'M100,70 L106,82 L98,90 L108,100 L100,110',
  ].slice(0, cracks).map((d) => `<path d="${d}" stroke="#2b2d42" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  return `<svg viewBox="-20 -50 240 250" xmlns="http://www.w3.org/2000/svg" class="petsvg" aria-hidden="true">
    <ellipse cx="100" cy="190" rx="52" ry="8" fill="#000" opacity=".18"/>
    <path d="M100,30 C140,30 160,100 160,130 C160,166 134,188 100,188 C66,188 40,166 40,130 C40,100 60,30 100,30 Z" fill="${light}" stroke="${dark}" stroke-width="4"/>
    <g fill="${c}"><circle cx="78" cy="80" r="12"/><circle cx="124" cy="120" r="15"/><circle cx="72" cy="150" r="10"/><circle cx="120" cy="62" r="8"/><circle cx="98" cy="166" r="9"/></g>
    <ellipse cx="74" cy="66" rx="10" ry="18" transform="rotate(25 74 66)" fill="#fff" opacity=".55"/>
    ${cr}
  </svg>`;
}
