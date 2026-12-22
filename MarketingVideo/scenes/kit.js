// The drawing kit shared by every scene: people, furniture, devices and headlines, all as SVG or HTML strings.
// Everything is a pure function of its arguments, so a scene drawn at time t always looks the same.
// Loaded as a plain script by scripts/animate.mjs (no imports: pages opened from disk can't load modules).

const W = 1920, H = 1080
const PAL = {
  teal: '#2dd4bf', coral: '#ff7d6e', gold: '#fdc516', pink: '#f43fa6', purple: '#7b3fb0', cream: '#f4efe6',
  ink: '#0d1b24', navy: '#1c2b3a', night: '#0a2f36',
}
// The people. Each keeps one colour through the film; nobody is named or given a job title.
// Gold runs the book clubs at the library; teal, coral and pink are club members.
const PEOPLE = {
  teal: { colour: PAL.teal, shade: '#1fa896', skin: '#b9825e', hair: '#2a1d18', style: 'bun' },
  coral: { colour: PAL.coral, shade: '#d95f52', skin: '#f1c7a5', hair: '#4a3327', style: 'short' },
  gold: { colour: PAL.gold, shade: '#d4a208', skin: '#7d4f38', hair: '#1d1a22', style: 'curly' },
  pink: { colour: PAL.pink, shade: '#c22d82', skin: '#e0b08a', hair: '#3a2a20', style: 'short' },
}

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const lerp = (a, b, k) => a + (b - a) * k
const ease = k => { k = clamp(k); return k * k * (3 - 2 * k) }               // smooth start and stop
const easeOut = k => 1 - Math.pow(1 - clamp(k), 3)
const span = (t, from, to) => clamp((t - from) / (to - from))               // 0 before `from`, 1 after `to`
// ---------------------------------------------------------------- timing and weight
const BEAT = 0.48          // one beat of the music, in seconds (12 frames)
const POP = 1              // how far things overshoot when they land, and stretch when they fly. 0 turns both off.
const HOP = 1              // how high people hop. 0 turns it off.
// 0 to 1, going a little past 1 and settling back: for anything that lands.
const settle = k => { k = clamp(k); const c = 1.70158 * POP; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2) }
// How far off the ground a hop that starts at `at` is, in pixels.
const hopAt = (t, at, h = 20) => { const k = span(t, at, at + 0.36); return HOP * h * 4 * k * (1 - k) }
// 0 to 1 and back: a look that starts at `at` and lasts `len` seconds.
const glance = (t, at, len = 1.0) => ease(span(t, at, at + 0.22)) * (1 - ease(span(t, at + len - 0.3, at + len)))
// When a moment of a recording is on screen in this scene. `segs` are one device's stretches of footage (from
// timeline.json, as the build passes them in); `take` picks one recording when a device shows several.
function recAt(segs, r, take) {
  const mine = (segs || []).filter(s => s.to - s.from > 0.11 && (!take || s.take.endsWith('/' + take + '.mp4')))
  if (!mine.length) return 0
  const s = mine.find(s => r >= s.from && r <= s.to) ?? (r < mine[0].from ? mine[0] : mine[mine.length - 1])
  return s.at + (r - s.from) / (s.to - s.from) * s.dur
}
// Stretches something along the way it is moving. `p` is where it is and `q` where it was a frame ago.
function stretch(inner, p, q, k = 1) {
  const vx = p[0] - q[0], vy = p[1] - q[1], s = POP * k * 0.3 * clamp(Math.hypot(vx, vy) * 25 / 2400)
  if (!inner || s < 0.01) return inner
  const a = (Math.atan2(vy, vx) * 180 / Math.PI).toFixed(2), at = `${p[0].toFixed(2)} ${p[1].toFixed(2)}`, back = `${(-p[0]).toFixed(2)} ${(-p[1]).toFixed(2)}`
  return `<g transform="translate(${at}) rotate(${a}) scale(${(1 + s).toFixed(4)} ${(1 - s * 0.5).toFixed(4)}) rotate(${-a}) translate(${back})">${inner}</g>`
}
function rng(seed) {                                                         // small seeded generator: same seed, same books
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296)
}
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const gold = text => esc(text).replace(/\*([^*]+)\*/g, `<span style="color:${PAL.gold}">$1</span>`).replaceAll('\n', '<br>')
let uid = 0
// Layers: a piece of a frame carries the layer it belongs to (class L-<name>), so the build can draw each layer on
// its own (scripts/animate.mjs): device, closeups, extras, steps, headline. Anything unmarked is the scene.
// `layer` marks HTML and `layerG` marks drawing inside an svg; nothing in, nothing out.
const layer = (name, html) => html ? `<div class="L-${name}" style="position:absolute;inset:0">${html}</div>` : ''
const layerG = (name, inner) => inner ? `<g class="L-${name}">${inner}</g>` : ''

// ---------------------------------------------------------------- people
// A two-part arm or leg from `a` to `b`: returns the joint. `bend` is 1 or -1 for which way it folds.
function joint(a, b, upper, lower, bend) {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const d = Math.min(Math.hypot(dx, dy), upper + lower - 0.01)
  const along = (upper * upper - lower * lower + d * d) / (2 * d)
  const off = Math.sqrt(Math.max(0, upper * upper - along * along)) * bend
  const ux = dx / Math.hypot(dx, dy), uy = dy / Math.hypot(dx, dy)
  return [a[0] + ux * along - uy * off, a[1] + uy * along + ux * off]
}
const limb = (pts, colour, width) => `<path d="M${pts.map(p => p.map(n => n.toFixed(1)).join(',')).join('L')}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`

// A person, drawn with their feet (or seat, when sitting) at 0,0 and facing right. Flip with `face: -1`.
//   pose: 'stand' or 'sit'.  near/far: where each hand is, relative to the feet.  lean: degrees the body tips forward.
//   held: SVG drawn between the body and the near arm (a tablet, say).  bob: a small rise and fall, in pixels.
//   point: where the near hand's fingertip touches, relative to the feet. A finger is drawn from the hand to it.
//   nod: degrees the head tips, down when positive and up when negative.  hop: pixels off the ground (or the seat).
function person(who, { x = 0, y = 0, scale = 1, face = 1, pose = 'stand', near = null, far = null, lean = 0, held = '', bob = 0, opacity = 1, point = null, nod = 0, hop = 0 } = {}) {
  const p = PEOPLE[who], id = `p${uid++}`
  const sit = pose === 'sit'
  const hip = sit ? [0, -150] : [0, -205]
  const up = -bob - (sit ? hop : 0)
  const sh = [0, hip[1] - 138 + up], head = [6, hip[1] - 208 + up]
  const shNear = [sh[0] + 30, sh[1] + 12], shFar = [sh[0] + 14, sh[1] + 12]
  const handNear = near ?? (sit ? [70, hip[1] - 20] : [34, hip[1] + 8])
  const handFar = far ?? (sit ? [60, hip[1] - 20] : [-6, hip[1] + 8])
  const arm = (s, h, bend) => limb([s, joint(s, h, 88, 84, bend), h], p.colour, 30) + `<circle cx="${h[0]}" cy="${h[1]}" r="15" fill="${p.skin}"/>`
  // The far arm is drawn only when it has something to do (holding a tablet, on a keyboard). Hanging at the side it
  // would be hidden by the body, apart from a stray hand, so it is left out.
  const armFar = !far && !sit ? '' : limb([shFar, joint(shFar, handFar, 88, 84, 1), handFar], p.shade, 30) + `<circle cx="${handFar[0]}" cy="${handFar[1]}" r="15" fill="${p.skin}"/>`
  const legs = sit
    ? limb([[4, hip[1] + 8], [104, hip[1] + 10], [108, -8]], PAL.navy, 38) + limb([[-4, hip[1] + 8], [92, hip[1] + 14], [92, -8]], '#16222e', 38)
      + `<rect x="80" y="-22" width="62" height="22" rx="11" fill="${PAL.ink}"/>`
    : limb([[-16, hip[1] + 6], [-18, -12]], '#16222e', 38) + limb([[18, hip[1] + 6], [20, -12]], PAL.navy, 38)
      + `<rect x="-38" y="-22" width="58" height="22" rx="11" fill="${PAL.ink}"/><rect x="0" y="-22" width="60" height="22" rx="11" fill="${PAL.ink}"/>`
  const torso = `<rect x="-48" y="${sh[1] - 12}" width="100" height="${hip[1] - sh[1] + (sit ? 34 : 18) - up}" rx="40" fill="${p.colour}"/>`
  const hair = {
    short: `<circle cx="${head[0] - 5}" cy="${head[1] - 4}" r="39" fill="${p.hair}"/>`,
    bun: `<circle cx="${head[0] - 30}" cy="${head[1] - 34}" r="19" fill="${p.hair}"/><circle cx="${head[0] - 5}" cy="${head[1] - 4}" r="39" fill="${p.hair}"/>`,
    curly: [[-26, -22], [-8, -36], [14, -34], [-36, 0], [-30, 20], [28, -22]].map(([a, b]) => `<circle cx="${head[0] + a}" cy="${head[1] + b}" r="21" fill="${p.hair}"/>`).join(''),
  }[p.style]
  // The face is left blank on purpose: the hair sits back and up, leaving the front of the head clear.
  const face_ = `<clipPath id="${id}"><circle cx="${head[0]}" cy="${head[1]}" r="36"/></clipPath><circle cx="${head[0]}" cy="${head[1]}" r="36" fill="${p.skin}"/>`
    + `<circle cx="${head[0] - 16}" cy="${head[1] - 26}" r="34" fill="${p.hair}" clip-path="url(#${id})"/>`
  const neck = `<rect x="-9" y="${sh[1] - 30}" width="26" height="34" rx="12" fill="${p.skin}" style="filter:brightness(.86)"/>`
  const body = `<g transform="rotate(${lean} ${hip[0]} ${hip[1]})">${armFar}${torso}${neck}<g transform="rotate(${nod} 4 ${sh[1] - 14})">${hair}${face_}</g>${held}${arm(shNear, handNear, 1)}${point ? limb([handNear, point], p.skin, 9) : ''}</g>`
  return `<g transform="translate(${x} ${y - (sit ? 0 : hop * scale)}) scale(${scale * face} ${scale})" opacity="${opacity}">${legs}${body}</g>`
}
// A tablet in someone's hands: centre x, y relative to their feet, tilt in degrees.
// Where a point of the recording (in its own 1032 x 1376 pixels) sits on a hand-held tablet drawn with `src`.
// `wide`: false for an upright tablet, true for one held sideways, 'phone' for a phone.
const HAND = { tall: [78, 104, 1032, 1376], wide: [104, 72.6, 1194, 834], phone: [50, 108.2, 414, 896], broad: [108, 81, 1376, 1032] }
const handKind = wide => wide === 'phone' ? HAND.phone : wide === 'broad' ? HAND.broad : wide ? HAND.wide : HAND.tall
function onHandTablet(x, y, tilt, k, u, v, wide = false) {
  const [w, h, W, H] = handKind(wide)
  const lx = (-w / 2 + u / W * w) * k, ly = (-h / 2 + v / H * h) * k, a = tilt * Math.PI / 180
  return [x + lx * Math.cos(a) - ly * Math.sin(a), y + lx * Math.sin(a) + ly * Math.cos(a)]
}
//   src: a frame of a real recording to show on its screen.  k: size, 1 is the usual.  wide: held sideways (a 'slate' recording).
function handTablet(x, y, tilt = -8, lit = 1, { src = null, k = 1, wide = false } = {}) {
  const [w, h] = handKind(wide)
  if (!src && wide === 'phone') return `<g transform="translate(${x} ${y}) rotate(${tilt}) scale(${k})"><rect x="${-w / 2 - 5}" y="${-h / 2 - 6}" width="${w + 10}" height="${h + 12}" rx="10" fill="#111715"/>
    <rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="5" fill="#f5fbf9" opacity="${0.3 + 0.7 * lit}"/>${[0, 1, 2, 3].map(i => `<rect x="-17" y="${-36 + i * 20}" width="${i % 2 ? 26 : 34}" height="8" rx="4" fill="${i === 1 ? PAL.teal : '#b9c9c4'}" opacity="${lit}"/>`).join('')}</g>`
  if (src) return `<g transform="translate(${x} ${y}) rotate(${tilt}) scale(${k})"><rect x="${-w / 2 - 6}" y="${-h / 2 - 7}" width="${w + 12}" height="${h + 14}" rx="11" fill="#111715"/>
    <rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="4" fill="#fff"/><image href="${src}" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" preserveAspectRatio="none"/></g>`
  const bars = [14, 22, 30, 24, 16, 10].map((h, i) => `<rect x="${-26 + i * 9}" y="${22 - h}" width="6" height="${h}" rx="2" fill="${i > 2 ? PAL.teal : '#c9d6d2'}"/>`).join('')
  return `<g transform="translate(${x} ${y}) rotate(${tilt})"><rect x="-44" y="-58" width="88" height="116" rx="13" fill="#111715"/>
    <rect x="-37" y="-51" width="74" height="102" rx="7" fill="#f5fbf9" opacity="${0.35 + 0.65 * lit}"/><rect x="-28" y="-40" width="40" height="7" rx="3.5" fill="#9fb3ad"/>${bars}</g>`
}

// ---------------------------------------------------------------- rooms
// A rounded window onto a room. `inside` is SVG in the panel's own coordinates (0,0 is its top-left corner).
function panel(x, y, w, h, fill, inside) {
  const id = `c${uid++}`
  return `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="44"/></clipPath>
    <rect x="${x}" y="${y + 18}" width="${w}" height="${h}" rx="44" fill="rgba(5,12,20,.35)" filter="url(#soft)"/>
    <g clip-path="url(#${id})"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/><g transform="translate(${x} ${y})">${inside}</g></g>
    <rect x="${x + 1.5}" y="${y + 1.5}" width="${w - 3}" height="${h - 3}" rx="43" fill="none" stroke="rgba(255,255,255,.16)" stroke-width="3"/>`
}
// A bookcase of `rows` shelves filled with spines. The same seed always gives the same books.
// `out` (0 to 1) is the share of books that have been filtered out: they turn grey, in a fixed order, and the
// rest brighten. It follows a slider in the app, so the shelf shows what the filter is doing.
function bookcase(x, y, w, h, rows, seed, out = 0) {
  const r = rng(seed), tints = [PAL.teal, PAL.gold, PAL.pink, PAL.cream, '#8f6fd6', '#4fb3c9', PAL.coral, '#e6dccb']
  const rowH = h / rows, lit = 0.78 + 0.22 * Math.min(1, out * 2.5)
  let art = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#0c3a41"/>`
  for (let i = 0; i < rows; i++) {
    const base = y + (i + 1) * rowH - 12
    let bx = x + 16
    while (bx < x + w - 40) {
      const bw = 16 + Math.floor(r() * 22), bh = rowH * (0.52 + r() * 0.3), tint = tints[Math.floor(r() * tints.length)]
      const lean = r() < 0.08, band = r() < 0.45, order = r()
      const gone = clamp((out - order) / 0.05)                               // each book fades over a short stretch of the drag
      const turn = lean ? ` transform="rotate(14 ${bx + 8} ${base})"` : '', left = lean ? bx + 8 : bx
      art += `<rect x="${left}" y="${base - bh}" width="${bw}" height="${bh}" rx="4" fill="${tint}" opacity="${(lit * (1 - gone)).toFixed(3)}"${turn}/>`
      if (gone > 0) art += `<rect x="${left}" y="${base - bh}" width="${bw}" height="${bh}" rx="4" fill="#3f5a60" opacity="${(0.75 * gone).toFixed(3)}"${turn}/>`
      if (band && !lean) art += `<rect x="${bx + 3}" y="${base - bh + 12}" width="${bw - 6}" height="5" rx="2.5" fill="rgba(13,27,36,.35)"/>`
      bx += lean ? 46 : bw + 3
    }
    art += `<rect x="${x}" y="${base}" width="${w}" height="12" fill="#15545c"/>`
  }
  return art
}
const shadow = (x, y, w) => `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${w * 0.16}" fill="rgba(5,12,20,.45)" filter="url(#soft)"/>`
function plant(x, y, s = 1) {
  const leaf = (a, l) => `<path d="M0,0 Q${l * 0.35},${-l * 0.55} 0,${-l} Q${-l * 0.35},${-l * 0.55} 0,0" fill="#2fb89f" transform="rotate(${a})"/>`
  return `<g transform="translate(${x} ${y}) scale(${s})"><g transform="translate(0 -70)">${leaf(-38, 120)}${leaf(-12, 150)}${leaf(16, 140)}${leaf(42, 110)}</g>
    <path d="M-42,-74 L42,-74 L32,0 L-32,0 Z" fill="${PAL.cream}"/><rect x="-46" y="-84" width="92" height="18" rx="9" fill="#e2d9c8"/></g>`
}

// ---------------------------------------------------------------- devices
// The real app goes inside these. Each returns its HTML and records where its screen is, so the build can put
// the recording exactly there. Sizes are in app points times `scale`; x, y is the top-left corner of the screen.
const screens = {}
function device(kind, name, { x, y, scale, glow, src = null, fit = 'fill' }) {
  const d = { phone: { w: 414, h: 896, side: 14, top: 40, bottom: 16, radius: 50 }, tablet: { w: 1032, h: 1376, side: 22, top: 48, bottom: 22, radius: 40 }, slate: { w: 1194, h: 834, side: 22, top: 48, bottom: 22, radius: 42 }, broad: { w: 1376, h: 1032, side: 22, top: 48, bottom: 22, radius: 42 },
    desk: { w: 1600, h: 1000, side: 20, top: 64, bottom: 20, radius: 24, stand: 130 } }[kind]
  screens[name] = { x, y, width: d.w * scale, height: d.h * scale }
  const px = n => `${(n * scale).toFixed(2)}px`
  const halo = glow ? `, 0 0 0 ${px(5)} ${glow}, 0 0 ${px(90)} ${px(4)} ${glow}88` : ''
  const fill = src ? `<img src="${src}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:${fit};object-position:left top">` : ''
  const bar = kind === 'desk'
    ? `<div style="position:absolute;left:${px(d.side)};top:${px(d.side)};right:${px(d.side)};height:${px(d.top - d.side + 2)};border-radius:${px(5)} ${px(5)} 0 0;background:#f3f5f4"></div>`
      + ['#ef6a5f', '#f5bf4f', '#61c454'].map((c, i) => `<div style="position:absolute;left:${px(d.side + 20 + i * 21)};top:${px(d.side + 15)};width:${px(13)};height:${px(13)};border-radius:50%;background:${c}"></div>`).join('')
      + `<div style="position:absolute;left:50%;top:${px(d.side + 8)};width:${px(520)};height:${px(28)};margin-left:${px(-260)};border-radius:${px(14)};background:#e1e7e4;color:#47524d;font:400 ${px(15)}/${px(28)} 'Atkinson Hyperlegible Next';text-align:center">bookclubparadise.app</div>`
    : `<div style="position:absolute;left:${px(d.side)};top:${px(d.side)};right:${px(d.side)};height:${px(d.top - d.side + 2)};border-radius:${px(d.radius - d.side)} ${px(d.radius - d.side)} 0 0;background:#fff"></div>
       <div style="position:absolute;left:${px(d.side + 30)};top:${px(d.side + 6)};color:#111;font:700 ${px(12)} 'Atkinson Hyperlegible Next'">9:41</div>`
  const stand = d.stand ? `<div style="position:absolute;left:50%;top:100%;width:${px(260)};height:${px(d.stand - 12)};margin-left:${px(-130)};background:linear-gradient(180deg,#59625f 0%,#a9b2af 26%,#c9d0ce 100%);clip-path:polygon(12% 0,88% 0,100% 100%,0 100%)"></div>
       <div style="position:absolute;left:50%;top:calc(100% + ${px(d.stand - 18)});width:${px(460)};height:${px(16)};margin-left:${px(-230)};border-radius:${px(8)} ${px(8)} ${px(4)} ${px(4)};background:linear-gradient(180deg,#e3e8e6,#8f9996)"></div>` : ''
  return `<div class="L-device" style="position:absolute;left:${x - d.side * scale}px;top:${y - d.top * scale}px;width:${px(d.w + 2 * d.side)};height:${px(d.h + d.top + d.bottom)}">${stand}
    <div style="position:absolute;inset:0;border-radius:${px(d.radius)};background:#111715;box-shadow:0 ${px(30)} ${px(70)} ${px(-8)} rgba(5,12,20,.65), 0 0 0 2px #39433f inset${halo}"></div>${bar}
    <div style="position:absolute;left:${px(d.side)};top:${px(d.top)};width:${px(d.w)};height:${px(d.h)};overflow:hidden;border-radius:0 0 ${px(d.radius - d.side)} ${px(d.radius - d.side)};background:${src ? '#fff' : 'transparent'}">${fill}</div></div>`
}
// A faint beam from something small (a tablet in the hand) to the big device showing the same screen.
const beam = (from, to, colour) => `<polygon points="${[...from, ...to.slice().reverse()].map(p => p.join(',')).join(' ')}" fill="${colour}" opacity=".13"/>`

// ---------------------------------------------------------------- words and backdrop
// The dark band behind a headline stays on from scene to scene (bandOpacity), so only the words change at a cut.
const headline = (text, { y = 980, size = 62, opacity = 1, rise = 0, band = true, bandOpacity = 1 } = {}) => (band ? `<div class="words L-headline" style="position:absolute;left:0;right:0;bottom:0;height:300px;opacity:${bandOpacity};background:linear-gradient(180deg,rgba(8,20,30,0),rgba(8,20,30,.82) 62%)"></div>` : '') + `<div class="words L-headline" style="position:absolute;left:0;right:0;top:${y + rise}px;transform:translateY(-50%);text-align:center;color:#fff;opacity:${opacity};
  font:700 ${size}px/1.2 'Schibsted Grotesk';letter-spacing:-0.01em;text-shadow:0 4px 30px rgba(5,12,20,.45);text-wrap:balance;padding:0 140px">${gold(text)}</div>`

const backdrop = `<div style="position:absolute;inset:0;background:linear-gradient(115deg,#0a4d52 0%,#0e8080 32%,#5f2a86 72%,#a0248c 100%)"></div>
  <div style="position:absolute;border-radius:50%;filter:blur(90px);width:760px;height:760px;right:-180px;top:-330px;background:rgba(253,197,22,.40)"></div>
  <div style="position:absolute;border-radius:50%;filter:blur(90px);width:800px;height:800px;left:-300px;top:420px;background:rgba(45,212,191,.26)"></div>
  <div style="position:absolute;border-radius:50%;filter:blur(90px);width:760px;height:760px;right:-160px;bottom:-330px;background:rgba(244,63,166,.30)"></div>
  <div style="position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.13) 1.6px,transparent 2px);background-size:40px 40px;-webkit-mask-image:linear-gradient(160deg,#000,transparent 60%)"></div>`

// Wraps SVG drawing in a full-frame layer, with the soft blur used for shadows.
const svg = inner => `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="position:absolute;left:0;top:0"><defs><filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter></defs>${inner}</svg>`

// ---------------------------------------------------------------- movement
// How visible something is `t` seconds into a part that lasts `dur`: eases in over `a` seconds and out over `b`.
const fade = (t, dur, a = 0.5, b = 0.4) => Math.min(ease(t / a), ease((dur - t) / b))
// Values at time t from a list of [time, v1, v2, ...] keys, easing between neighbours.
function track(keys, t) {
  if (t <= keys[0][0]) return keys[0].slice(1)
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) {
    const a = keys[i - 1], b = keys[i], k = ease((t - a[0]) / (b[0] - a[0]))
    return a.slice(1).map((v, j) => lerp(v, b[j + 1], k))
  }
  return keys[keys.length - 1].slice(1)
}
// A point k of the way from a to b, lifted into an arc.
const arcAt = (a, b, k, lift = 0) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k) - Math.sin(Math.PI * k) * lift]
// Looks at the frame through a camera: zoom z, centred on cx, cy. The headline stays outside it.
const camera = ([z, cx, cy], inner) => `<div style="position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform-origin:0 0;transform:translate(${(W / 2 - cx * z).toFixed(3)}px,${(H / 2 - cy * z).toFixed(3)}px) scale(${z.toFixed(5)})">${inner}</div>`
const group = (inner, { opacity = 1, dx = 0, dy = 0 } = {}) => `<div style="position:absolute;inset:0;opacity:${opacity.toFixed(4)};transform:translate(${dx.toFixed(2)}px,${dy.toFixed(2)}px)">${inner}</div>`

// ---------------------------------------------------------------- props
// A crop: a small card of book covers with its owner's colour around it.
function token(colour, x, y, { scale = 1, rot = 0, opacity = 1 } = {}) {
  if (opacity <= 0 || scale <= 0) return ''
  return `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${scale.toFixed(4)})" opacity="${opacity.toFixed(3)}">
    <rect x="-64" y="-52" width="128" height="128" rx="30" fill="rgba(5,12,20,.4)" filter="url(#soft)"/>
    <rect x="-62" y="-62" width="124" height="124" rx="28" fill="#fff" stroke="${colour}" stroke-width="9"/>
    <rect x="-40" y="-38" width="23" height="42" rx="4" fill="${colour}"/><rect x="-11" y="-38" width="23" height="42" rx="4" fill="${colour}" opacity=".55"/><rect x="18" y="-38" width="23" height="42" rx="4" fill="#cfd8d5"/>
    <rect x="-40" y="16" width="80" height="8" rx="4" fill="#cfd8d5"/><rect x="-40" y="32" width="50" height="8" rx="4" fill="#cfd8d5"/></g>`
}
// A request slip: a note asking someone else for a report.
const slip = (x, y, rot = 0, opacity = 1) => `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rot.toFixed(2)})" opacity="${opacity.toFixed(3)}"><rect x="-36" y="-24" width="72" height="48" rx="7" fill="#fffdf6" stroke="rgba(13,27,36,.18)" stroke-width="2"/>
  <rect x="-26" y="-13" width="38" height="6" rx="3" fill="#b9c4c0"/><rect x="-26" y="-1" width="52" height="6" rx="3" fill="#d5dcd9"/><rect x="-26" y="11" width="30" height="6" rx="3" fill="#d5dcd9"/></g>`
// A small monitor on a stand, as seen in a room.
//   src: a frame of a real desktop recording (16:10) to show on its screen in place of the drawn rings.
function miniMonitor(x, y, s = 1, src = null) {
  const base = `<g transform="translate(${x} ${y}) scale(${s})"><rect x="70" y="108" width="20" height="46" fill="#8f9996"/><rect x="36" y="148" width="88" height="10" rx="5" fill="#c9d0ce"/>
    <rect width="160" height="108" rx="10" fill="#111715"/>`
  if (src) return base + `<rect x="7" y="8" width="146" height="91.25" rx="3" fill="#fff"/><image href="${src}" x="7" y="8" width="146" height="91.25" preserveAspectRatio="none"/></g>`
  return base + `<rect x="7" y="7" width="146" height="94" rx="5" fill="#f5fbf9"/>`
    + [0, 1, 2].map(i => `<circle cx="${36 + i * 44}" cy="50" r="15" fill="none" stroke="${[PAL.teal, PAL.gold, PAL.pink][i]}" stroke-width="7"/>`).join('') + '</g>'
}
// Someone's head and shoulders in a ring of their colour: marks whose device or crop something is.
function avatar(who, x, y, r = 56, opacity = 1) {
  const p = PEOPLE[who], id = `a${uid++}`
  const hair = p.style === 'curly' ? [[-22, -30], [-4, -40], [16, -36], [-30, -12], [24, -24]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="16" fill="${p.hair}"/>`).join('')
    : (p.style === 'bun' ? `<circle cx="-22" cy="-38" r="14" fill="${p.hair}"/>` : '') + `<circle cx="-4" cy="-13" r="30" fill="${p.hair}"/>`
  return `<g transform="translate(${x} ${y}) scale(${r / 56})" opacity="${opacity.toFixed(3)}"><circle r="64" fill="${p.colour}"/><circle r="56" fill="#12394a"/><clipPath id="${id}"><circle r="56"/></clipPath>
    <g clip-path="url(#${id})"><rect x="-44" y="26" width="88" height="80" rx="36" fill="${p.colour}"/><rect x="-9" y="10" width="20" height="26" rx="9" fill="${p.skin}" style="filter:brightness(.86)"/>${hair}
    <clipPath id="${id}h"><circle cx="2" cy="-10" r="27"/></clipPath><circle cx="2" cy="-10" r="27" fill="${p.skin}"/><circle cx="-10" cy="-30" r="26" fill="${p.hair}" clip-path="url(#${id}h)"/></g></g>`
}
// A round badge with a simple picture: 'refresh', 'send' or 'sheet'.
function badge(kind, colour, x, y, { scale = 1, rot = 0, opacity = 1 } = {}) {
  if (opacity <= 0 || scale <= 0) return ''
  const art = {
    refresh: `<g transform="rotate(${rot})" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"><path d="M-26,-8 A28 28 0 0 1 22,-18"/><path d="M26,8 A28 28 0 0 1 -22,18"/><path d="M24,-36 L23,-17 L5,-21"/><path d="M-24,36 L-23,17 L-5,21"/></g>`,
    send: `<path d="M-30,2 L32,-28 L12,32 L0,8 Z" fill="#fff"/><path d="M0,8 L32,-28" stroke="${colour}" stroke-width="5"/>`,
    sprout: `<path d="M0,30 L0,-4" stroke="#fff" stroke-width="8" stroke-linecap="round"/><path d="M0,-2 C-2,-26 -22,-32 -34,-28 C-34,-10 -20,0 0,-2 Z" fill="#fff"/><path d="M0,8 C2,-12 18,-18 32,-14 C32,2 18,10 0,8 Z" fill="#fff" opacity=".8"/>`,
    target: `<circle r="30" fill="none" stroke="#fff" stroke-width="8"/><circle r="15" fill="none" stroke="#fff" stroke-width="7" opacity=".8"/><circle r="5" fill="#fff"/>`,
    chart: `<rect x="-28" y="0" width="15" height="26" rx="4" fill="#fff"/><rect x="-8" y="-28" width="15" height="54" rx="4" fill="#fff"/><rect x="12" y="-12" width="15" height="38" rx="4" fill="#fff"/>`,
    sheet: `<rect x="-24" y="-32" width="48" height="64" rx="7" fill="#fff"/><rect x="-14" y="-18" width="28" height="6" rx="3" fill="${colour}"/><rect x="-14" y="-5" width="28" height="6" rx="3" fill="${colour}" opacity=".6"/><rect x="-14" y="8" width="18" height="6" rx="3" fill="${colour}" opacity=".6"/>`,
  }[kind]
  return `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(4)})" opacity="${opacity.toFixed(3)}"><circle r="60" cy="10" fill="rgba(5,12,20,.4)" filter="url(#soft)"/><circle r="56" fill="${colour}"/>${art}</g>`
}
// The logo stands on the background with no tile behind it; the outlines around its speech bubbles are see-through.
const logoTile = (x, y, size, { scale = 1, opacity = 1 } = {}) => `<img class="L-extras" src="${LOGO}" style="position:absolute;left:${x - size * 0.62}px;top:${y - size * 0.62}px;width:${size * 1.24}px;height:${size * 1.24}px;
  filter:drop-shadow(0 22px 26px rgba(0,0,0,.42));opacity:${opacity.toFixed(3)};transform:scale(${scale.toFixed(4)})">`
const pill = (text, y, { opacity = 1, scale = 1 } = {}) => `<div class="words L-headline" style="position:absolute;left:0;right:0;top:${y}px;display:flex;justify-content:center;opacity:${opacity.toFixed(3)};transform:translateY(-50%) scale(${scale.toFixed(4)})"><div style="padding:16px 46px;border-radius:99px;background:${PAL.gold};color:#10302f;font:700 40px 'Atkinson Hyperlegible Next';box-shadow:0 22px 50px -14px rgba(0,0,0,.5)">${esc(text)}</div></div>`
// A caption that belongs to one part of the frame, not the whole of it.
const caption = (text, x, y, { size = 50, opacity = 1 } = {}) => `<div class="words L-headline" style="position:absolute;left:${x}px;top:${y}px;transform:translate(-50%,-50%);white-space:nowrap;color:#fff;opacity:${opacity.toFixed(3)};font:700 ${size}px/1.2 'Schibsted Grotesk';letter-spacing:-0.01em;text-shadow:0 4px 30px rgba(5,12,20,.45)">${gold(text)}</div>`
// A printed list: a page of lines, as it comes out of a printer.
const page = (x, y, { rot = 0, scale = 1, opacity = 1 } = {}) => opacity <= 0 ? '' : `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${scale.toFixed(3)})" opacity="${opacity.toFixed(3)}"><rect x="-30" y="-40" width="60" height="80" rx="5" fill="#fffdf6" stroke="rgba(13,27,36,.2)" stroke-width="2"/>
  ${[0, 1, 2, 3, 4, 5].map(i => `<rect x="-21" y="${-30 + i * 11}" width="${i % 3 === 2 ? 26 : 42}" height="5" rx="2.5" fill="#b9c4c0"/>`).join('')}</g>`
// An office printer on a cabinet, with its feet at x, y. `busy` (0 to 1) lights it up.
const printer = (x, y, busy = 0) => `<g transform="translate(${x} ${y})"><rect x="-80" y="-150" width="160" height="150" rx="10" fill="#2a2158"/><rect x="-66" y="-136" width="132" height="56" rx="6" fill="#1d1740"/><rect x="-66" y="-70" width="132" height="56" rx="6" fill="#1d1740"/>
  <rect x="-70" y="-176" width="140" height="18" rx="6" fill="#aab6b2"/><rect x="-92" y="-250" width="184" height="100" rx="16" fill="#e3e8e6"/><rect x="-66" y="-262" width="132" height="22" rx="8" fill="#39433f"/>
  <rect x="-92" y="-196" width="184" height="12" fill="#c9d0ce"/><circle cx="62" cy="-222" r="8" fill="${busy > 0.5 ? '#61c454' : '#8f9996'}"/><rect x="-72" y="-228" width="56" height="12" rx="6" fill="#aab6b2"/></g>`

// ---------------------------------------------------------------- people at big screens
// Where something is at time t, from keyframes [[time, x, y], ...]: it eases from each to the next.
function along(path, t) {
  let [, x, y] = path[0]
  for (let i = 0; i + 1 < path.length; i++) {
    const [t0, x0, y0] = path[i], [t1, x1, y1] = path[i + 1], f = ease(span(t, t0, t1))
    if (t >= t0) [x, y] = [lerp(x0, x1, f), lerp(y0, y1, f)]
  }
  return [x, y]
}
// Someone beside one of the big devices, using their own small copy of its screen, as in the floor and office scenes.
// `d` is the big device's { x, y, scale }, `src` the same recording frame, `ptr` the recording's pointer (in its points).
//   tablet, slate: they stand to its left holding a tablet that shows the recording; their finger follows the pointer.
//   desk: they sit at a small desk with a small monitor that shows it; the mouse hand moves with the pointer, and
//         `click` (0 to 1) dips it. side 'below': tucked under the big monitor's right corner. 'beside': to its right.
//   nod, hop and lean are passed on to the person (see person): a look up at the big screen, a hop, a lean in.
function userAt(who, kind, d, { src = null, ptr = null, s = 0.62, click = 0, bob = 0, side = 'below', nod = 0, hop = 0, lean = 0 } = {}) {
  const [w, h] = { tablet: [1032, 1376], slate: [1194, 834], desk: [1600, 1000] }[kind]
  if (kind !== 'desk') {
    const wide = kind === 'slate', k = 1.3, tilt = -8, c = [112, -322 - bob]
    const fx = d.x - 22 * d.scale - 34 - (wide ? 200 : 178) * s, fy = d.y + h * d.scale + 30
    const tip = onHandTablet(c[0], c[1], tilt, k, ...(ptr || [w / 2, h / 2]), wide)
    return shadow(fx + 8, fy + 4, 110 * s) + person(who, { x: fx, y: fy, scale: s, bob, lean: 3 + lean, nod, hop, held: handTablet(c[0], c[1], tilt, 1, { src, k, wide }),
      far: [wide ? 40 : 58, -300 - bob], near: [tip[0] + 20, tip[1] + 26], point: tip })
  }
  const X = side === 'below' ? d.x + w * d.scale + 40 * s : d.x + w * d.scale + 30 + 288 * s
  const Y = side === 'below' ? d.y + h * d.scale + 10 + 338 * s : d.y + h * d.scale + 70
  const deskY = Y - 196 * s, ms = 0.9 * s, m = ptr ? (ptr[0] - 800) / 1600 * 44 : 0, reach = ptr ? (ptr[1] - 500) / 500 * 3 : 0
  const chair = `<rect x="${X + 26 * s}" y="${Y - 400 * s}" width="${70 * s}" height="${250 * s}" rx="${30 * s}" fill="#2a2158"/><rect x="${X - 110 * s}" y="${Y - 190 * s}" width="${190 * s}" height="${34 * s}" rx="${17 * s}" fill="#2a2158"/>
    <rect x="${X - 8 * s}" y="${Y - 160 * s}" width="${16 * s}" height="${150 * s}" fill="#1d1740"/><rect x="${X - 70 * s}" y="${Y - 14 * s}" width="${140 * s}" height="${14 * s}" rx="${7 * s}" fill="#1d1740"/>`
  const desk = `<rect x="${X - 314 * s}" y="${deskY}" width="${236 * s}" height="${17 * s}" rx="${6 * s}" fill="${PAL.cream}"/><rect x="${X - 254 * s}" y="${deskY + 17 * s}" width="${15 * s}" height="${196 * s - 17 * s}" fill="#d9cfbd"/><rect x="${X - 164 * s}" y="${deskY - 7 * s}" width="${66 * s}" height="${7 * s}" rx="${3.5 * s}" fill="#c9d0ce"/>`
  return shadow(X - 60 * s, Y + 4, 190 * s) + chair + miniMonitor(X - 288 * s, deskY - 158 * ms, ms, src)
    + person(who, { x: X, y: Y, scale: s, face: -1, pose: 'sit', bob, lean: 4 + lean, nod, hop, far: [104, -205 - bob], near: [142 - m, -202 - bob + reach + 3 * click] }) + desk
}

// ---------------------------------------------------------------- one pass of polish (cohesion and close-ups)
// A person's crop as its real tile from the Garden (assets/tile-<who>.png, cut from the garden-two recording),
// framed in their colour. The same tile is used wherever that crop appears, from the moment it is made to the close.
function cropTile(who, x, y, { scale = 1, rot = 0, opacity = 1 } = {}) {
  if (opacity <= 0 || scale <= 0) return ''
  const id = `k${uid++}`
  return `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${scale.toFixed(4)})" opacity="${opacity.toFixed(3)}">
    <rect x="-80" y="-68" width="160" height="160" rx="24" fill="rgba(5,12,20,.4)" filter="url(#soft)"/><rect x="-79" y="-79" width="158" height="158" rx="22" fill="${PEOPLE[who].colour}"/>
    <clipPath id="${id}"><rect x="-70" y="-70" width="140" height="140" rx="14"/></clipPath><rect x="-70" y="-70" width="140" height="140" rx="14" fill="#fff"/>
    <image href="${TILES[who]}" x="-70" y="-70" width="140" height="140" preserveAspectRatio="none" clip-path="url(#${id})"/></g>`
}
// How a scene's content arrives and leaves: in from the right, out to the left, so the film keeps moving one way.
// A scene's content leaves by speeding up to the left, right up to its last frame, and the next arrives already
// moving at that speed and slows to rest, so a cut reads as one push. `late` delays an arrival, to stagger a scene.
const PUSH = 420
function pass(t, dur, { enter = true, exit = true, late = 0 } = {}) {
  const i = enter ? span(t, late, late + 0.5) : 1, o = exit ? span(t, dur - 0.5, dur) : 0
  return { opacity: Math.min(enter ? span(t, late, late + 0.2) : ease(t / 0.5), exit ? span(dur - t, 0, 0.2) : 1), dx: PUSH * (1 - i) * (1 - i) - PUSH * o * o, dy: 0 }
}
// When each part of a scene arrives: three frames apart.
const LATE = { room: 0, person: 0.12, device: 0.24, words: 0.36 }
// How visible a scene's headline is: in after the picture, out just before the cut.
const wordsIn = (t, dur) => Math.min(ease(span(t, LATE.words, LATE.words + 0.4)), span(dur - t, 0, 0.25))
// 0 to 1 and back: something that is shown from a to b
const win = (t, a, b) => Math.min(span(t, a, a + 0.35), 1 - span(t, b - 0.3, b))
// A close-up: part of a device's own recording, enlarged in place. `rect` is in the recording's points; `d` is the
// device's { x, y, scale }; `k` (0 to 1) pops it in; dx, dy nudge it off the spot it enlarges.
function loupe(src, kind, d, rect, { mag = 1.5, colour = '#fff', k = 1, dx = 0, dy = 0 } = {}) {
  if (k <= 0 || !src) return ''
  const [W, H] = { phone: [414, 896], tablet: [1032, 1376], slate: [1194, 834], broad: [1376, 1032], desk: [1600, 1000] }[kind], [x, y, w, h] = rect
  const s = d.scale * mag, pw = w * s, ph = h * s, cx = d.x + (x + w / 2) * d.scale + dx, cy = d.y + (y + h / 2) * d.scale + dy
  return `<g class="L-closeups" transform="translate(${cx.toFixed(1)} ${cy.toFixed(1)}) scale(${(0.7 + 0.3 * settle(k)).toFixed(4)})" opacity="${Math.min(1, k * 3).toFixed(3)}">
    <rect x="${-pw / 2 - 7}" y="${-ph / 2 + 5}" width="${pw + 14}" height="${ph + 14}" rx="14" fill="rgba(5,12,20,.45)" filter="url(#soft)"/>
    <rect x="${-pw / 2 - 7}" y="${-ph / 2 - 7}" width="${pw + 14}" height="${ph + 14}" rx="14" fill="${colour}"/>
    <svg x="${-pw / 2}" y="${-ph / 2}" width="${pw}" height="${ph}" viewBox="${x} ${y} ${w} ${h}" preserveAspectRatio="none"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff"/><image href="${src}" width="${W}" height="${H}" preserveAspectRatio="none"/></svg></g>`
}

// ---------------------------------------------------------------- Book Club Paradise: props
// Where a recording's pointer is at scene time t. `path` is [[seconds in the recording, x, y], ...] in the
// recording's points; `rec` turns a recording time into a scene time.
function pointerAt(path, t, rec) {
  let [, u, v] = path[0]
  for (let i = 0; i + 1 < path.length; i++) {
    const [r0, x0, y0] = path[i], [r1, x1, y1] = path[i + 1], f = ease(span(t, rec(r0), rec(r1)))
    if (t >= rec(r0)) [u, v] = [lerp(x0, x1, f), lerp(y0, y1, f)]
  }
  return [u, v]
}
// 0 to 1 and back around each of these moments: a press.
const taps = (t, ks) => Math.max(0, ...ks.map(k => 1 - Math.abs(t - k) / 0.22))
// The old way: a spreadsheet, centred on x, y. `red` cells have gone wrong, in a fixed order.
function spreadsheet(x, y, { w = 760, h = 520, red = 0, rot = 0, scale = 1, opacity = 1 } = {}) {
  if (opacity <= 0 || scale <= 0) return ''
  const cols = 9, rows = 10, cw = w / cols, rh = h / rows, r = rng(11)
  const order = Array.from({ length: (cols - 1) * (rows - 1) }, (_, i) => [r(), i]).sort((a, b) => a[0] - b[0]).map(p => p[1])
  const bad = new Set(order.slice(0, Math.round(red)))
  let cells = ''
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const head = j === 0, side = i === 0, n = (j - 1) * (cols - 1) + (i - 1), wrong = !head && !side && bad.has(n), len = 0.35 + r() * 0.45, empty = r() < 0.22
    cells += `<rect x="${(-w / 2 + i * cw).toFixed(1)}" y="${(-h / 2 + j * rh).toFixed(1)}" width="${cw.toFixed(1)}" height="${rh.toFixed(1)}" fill="${head ? '#1f7a4d' : wrong ? '#ffd9d4' : side ? '#eef2f0' : '#fff'}" stroke="${wrong ? '#e5483a' : '#c9d3cf'}" stroke-width="${wrong ? 3 : 1.5}"/>`
    if (head || side || !empty) cells += `<rect x="${(-w / 2 + i * cw + 10).toFixed(1)}" y="${(-h / 2 + j * rh + rh / 2 - 5).toFixed(1)}" width="${((cw - 20) * (head || side ? 0.7 : len)).toFixed(1)}" height="10" rx="5" fill="${head ? 'rgba(255,255,255,.85)' : wrong ? '#e5483a' : '#a9b6b1'}"/>`
  }
  return `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${scale.toFixed(4)})" opacity="${opacity.toFixed(3)}">
    <rect x="${-w / 2 - 6}" y="${-h / 2 + 14}" width="${w + 12}" height="${h + 12}" rx="16" fill="rgba(5,12,20,.45)" filter="url(#soft)"/>
    <rect x="${-w / 2 - 6}" y="${-h / 2 - 6}" width="${w + 12}" height="${h + 12}" rx="14" fill="#fff"/>${cells}</g>`
}
// A club's wish list on a sticky note, in one of the film's colours.
function note(colour, x, y, { rot = 0, scale = 1, opacity = 1 } = {}) {
  if (opacity <= 0 || scale <= 0) return ''
  return `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${scale.toFixed(4)})" opacity="${opacity.toFixed(3)}"><rect x="-44" y="-38" width="88" height="88" rx="6" fill="rgba(5,12,20,.35)" filter="url(#soft)"/>
    <rect x="-44" y="-44" width="88" height="88" rx="6" fill="#fff6c9"/><rect x="-44" y="-44" width="88" height="16" rx="6" fill="${colour}"/>
    ${[0, 1, 2].map(i => `<circle cx="-28" cy="${-10 + i * 20}" r="6" fill="${colour}"/><rect x="-16" y="${-14 + i * 20}" width="${[48, 36, 42][i]}" height="8" rx="4" fill="#b9b08a"/>`).join('')}</g>`
}
// A member's ranking: a card with a numbered list, in their colour.
function listCard(who, x, y, { scale = 1, rot = 0, opacity = 1 } = {}) {
  if (opacity <= 0 || scale <= 0) return ''
  const c = PEOPLE[who].colour
  return `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${scale.toFixed(4)})" opacity="${opacity.toFixed(3)}">
    <rect x="-66" y="-66" width="132" height="156" rx="26" fill="rgba(5,12,20,.4)" filter="url(#soft)"/><rect x="-64" y="-78" width="128" height="156" rx="24" fill="#fff" stroke="${c}" stroke-width="9"/>
    ${[0, 1, 2].map(i => `<circle cx="-36" cy="${-42 + i * 42}" r="13" fill="${c}" opacity="${[1, 0.7, 0.45][i]}"/><rect x="-14" y="${-56 + i * 42}" width="20" height="28" rx="4" fill="${[PAL.purple, PAL.pink, '#4fb3c9'][i]}"/><rect x="14" y="${-47 + i * 42}" width="${[34, 26, 30][i]}" height="9" rx="4.5" fill="#cfd8d5"/>`).join('')}</g>`
}
// A book club kit: a lidded storage tub with a set of the same book inside and a label on the front.
// `lit` (0 to 1) brightens it; unlit, it waits on the shelf. (Still called kitBag: every scene uses it by that name.)
function kitBag(colour, x, y, { scale = 1, rot = 0, opacity = 1, lit = 1 } = {}) {
  if (opacity <= 0 || scale <= 0) return ''
  const body = 'M-46,-28 L46,-28 L41,45 Q40.5,52 33,52 L-33,52 Q-40.5,52 -41,45 Z'
  return `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${scale.toFixed(4)})" opacity="${opacity.toFixed(3)}">
    <path d="${body}" fill="#dcecef"/>
    ${[0, 1, 2, 3].map(i => `<rect x="${-35 + i * 18}" y="-20" width="16" height="68" rx="2.5" fill="${[PAL.purple, '#4fb3c9', PAL.purple, '#4fb3c9'][i]}" opacity=".5"/>`).join('')}
    <path d="${body}" fill="none" stroke="#f7fbfb" stroke-width="3"/>
    <rect x="-27" y="-6" width="54" height="42" rx="6" fill="#fff"/><rect x="-27" y="-6" width="54" height="13" rx="6" fill="${colour}"/><rect x="-27" y="1" width="54" height="6" fill="${colour}"/>
    <rect x="-19" y="14" width="38" height="6" rx="3" fill="rgba(13,27,36,.5)"/><rect x="-19" y="25" width="24" height="6" rx="3" fill="rgba(13,27,36,.3)"/>
    <rect x="-53" y="-46" width="106" height="20" rx="7" fill="${colour}"/><rect x="-53" y="-33" width="106" height="7" rx="3.5" fill="rgba(13,27,36,.22)"/><rect x="-22" y="-53" width="44" height="10" rx="5" fill="${colour}"/>
    <path d="M-53,-46 L53,-46 L53,-26 L46,-26 L41,45 Q40.5,52 33,52 L-33,52 Q-40.5,52 -41,45 L-46,-26 L-53,-26 Z" fill="#12303a" opacity="${(0.62 * (1 - clamp(lit))).toFixed(3)}"/></g>`
}
// Shelves of kits on a wall. `lit` is how many are lit, counting along each row; a fraction lights the next one partly.
// `skip` leaves one place empty.
function kitShelf(x, y, w, rows, cols, lit = rows * cols, s = 1, skip = -1) {
  const tints = [PAL.teal, PAL.coral, PAL.gold, PAL.pink, '#8f6fd6', '#4fb3c9'], rowH = 150 * s
  let art = ''
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) { const n = j * cols + i, k = clamp(lit - n); if (n !== skip) art += kitBag(tints[(i + j * 2) % tints.length], x + (i + 0.5) * w / cols, y + j * rowH + 82 * s - 8 * s * Math.sin(Math.PI * clamp(k * 1.2)), { scale: s * (1 + 0.08 * Math.sin(Math.PI * k)), lit: k }) }
    art += `<rect x="${x}" y="${y + j * rowH + 134 * s}" width="${w}" height="${12 * s}" rx="${4 * s}" fill="#15545c"/>`
  }
  return art
}
// The film's four steps, across the top of the frame, with the current one in gold. `now` is 0 to 3.
const STEPS = ['Define', 'Gather', 'Generate', 'Publish']
const steps = (now, opacity = 1) => `<div class="words L-steps" style="position:absolute;left:0;right:0;top:20px;display:flex;justify-content:center;align-items:center;gap:14px;opacity:${opacity.toFixed(3)};font:700 24px/1 'Schibsted Grotesk';letter-spacing:.01em">`
  + STEPS.map((name, i) => `${i ? `<span style="width:34px;height:3px;border-radius:2px;background:rgba(255,255,255,${i <= now ? .7 : .28})"></span>` : ''}<span style="display:flex;align-items:center;gap:9px;padding:9px 18px 9px 10px;border-radius:24px;background:${i === now ? PAL.gold : 'rgba(8,20,30,.42)'};color:${i === now ? PAL.ink : i < now ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.5)'}">
    <span style="width:26px;height:26px;border-radius:50%;background:${i === now ? PAL.ink : 'rgba(255,255,255,.16)'};color:${i === now ? PAL.gold : 'inherit'};font-size:17px;line-height:26px;text-align:center">${i < now ? '&#10003;' : i + 1}</span>${name}</span>`).join('') + '</div>'
// A link, as a pill in a member's colour: what the librarian sends each club, and what a member opens.
const linkPill = (colour, x, y, { scale = 1, rot = 0, opacity = 1 } = {}) => opacity <= 0 || scale <= 0 ? '' : `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${scale.toFixed(3)}) rotate(${rot.toFixed(1)})" opacity="${opacity.toFixed(3)}"><rect x="-62" y="-24" width="124" height="48" rx="24" fill="${colour}"/>
  <g fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"><rect x="-38" y="-9" width="30" height="18" rx="9"/><rect x="-16" y="-9" width="30" height="18" rx="9"/></g><circle cx="38" cy="0" r="7" fill="#fff"/></g>`
// A speech bubble with one line in it, centred on x, y. `tail` is -1 or 1: which side its tail hangs from.
function bubble(colour, x, y, text, { rot = 0, scale = 1, opacity = 1, tail = -1 } = {}) {
  if (opacity <= 0 || scale <= 0) return ''
  const w = 44 + text.length * 14.6, h = 66
  return `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${rot.toFixed(2)}) scale(${scale.toFixed(4)})" opacity="${opacity.toFixed(3)}"><rect x="${-w / 2 + 4}" y="${-h / 2 + 8}" width="${w}" height="${h}" rx="33" fill="rgba(5,12,20,.35)" filter="url(#soft)"/>
    <path d="M${tail * w * 0.26},${h / 2 - 4} l${tail * 30},30 l${-tail * 4},-34 z" fill="${colour}"/><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="33" fill="${colour}"/>
    <text x="0" y="10" text-anchor="middle" font-family="Atkinson Hyperlegible Next" font-weight="700" font-size="29" fill="#fff">${text}</text></g>`
}
// A page of the PDF the app exported (assets/pages), centred on x, y. `h` is its height at scale 1.
function pdfPage(n, x, y, { scale = 1, rot = 0, opacity = 1, h = 560 } = {}) {
  if (opacity <= 0 || scale <= 0) return ''
  const w = h * 1191 / 1684
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rot.toFixed(2)}) scale(${scale.toFixed(4)})"${opacity < 1 ? ` opacity="${opacity.toFixed(3)}"` : ''}><rect x="${-w / 2 + 6}" y="${-h / 2 + 10}" width="${w}" height="${h}" rx="6" fill="rgba(8,6,30,.35)" filter="url(#soft)"/>
      <rect x="${-w / 2 - 5}" y="${-h / 2 - 5}" width="${w + 10}" height="${h + 10}" rx="8" fill="#fff"/><image href="${PAGES[n]}" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" preserveAspectRatio="none"/></g>`
}
// A round mark: 'tick', 'cross' or 'bang', for a result or a warning.
function mark(kind, x, y, { scale = 1, opacity = 1 } = {}) {
  if (opacity <= 0 || scale <= 0) return ''
  const [fill, art] = { tick: ['#22a06b', '<path d="M-16,2 L-5,13 L17,-12" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>'],
    cross: ['#e5483a', '<path d="M-13,-13 L13,13 M13,-13 L-13,13" stroke="#fff" stroke-width="9" stroke-linecap="round"/>'],
    bang: ['#e5483a', '<rect x="-4.5" y="-19" width="9" height="24" rx="4.5" fill="#fff"/><circle cy="15" r="5.5" fill="#fff"/>'] }[kind]
  return `<g transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(4)})" opacity="${opacity.toFixed(3)}"><circle r="34" cy="6" fill="rgba(5,12,20,.4)" filter="url(#soft)"/><circle r="30" fill="${fill}" stroke="#fff" stroke-width="5"/>${art}</g>`
}
// The library desk used in three scenes: someone at a desk with a small monitor that shows the same recording
// as the big screen. `ptr` is the recording's pointer (in its 1600 x 1000 points) and moves the mouse hand.
//   back: SVG for the wall behind them, in the room's own coordinates (640 x 800).  wall: the room's colour.
// Returns the room as SVG, and where the small monitor's right edge is, for the beam to the big screen.
const ROOM = { x: 100, y: 80, w: 640, h: 800 }
function deskRoom(who, t, { src = null, ptr = [800, 500], click = 0, look = 0, lean = 0, hop = 0, back = '', wall = '#3a2a6a', floor = '#241a4d' } = {}) {
  const P = ROOM, s = 1.45, seat = [215, 742], bob = Math.sin(t * 1.4) * 2
  const mouse = (ptr[0] - 800) / 1600 * 44, reach = (ptr[1] - 330) / 60 * 2
  const chair = `<rect x="${seat[0] - 96}" y="${seat[1] - 400}" width="70" height="250" rx="30" fill="#2a2158"/><rect x="${seat[0] - 80}" y="${seat[1] - 190}" width="190" height="34" rx="17" fill="#2a2158"/>
    <rect x="${seat[0] - 8}" y="${seat[1] - 160}" width="16" height="150" fill="#1d1740"/><rect x="${seat[0] - 70}" y="${seat[1] - 14}" width="140" height="14" rx="7" fill="#1d1740"/>`
  const ms = 1.3, mon = { x: 424, y: 253, w: 160 * ms, h: 108 * ms }, deskY = seat[1] - 284
  const desk = `<rect x="330" y="${deskY}" width="340" height="24" rx="8" fill="${PAL.cream}"/><rect x="560" y="${deskY + 24}" width="22" height="${seat[1] - deskY - 24}" fill="#d9cfbd"/><rect x="356" y="${deskY - 10}" width="96" height="10" rx="5" fill="#c9d0ce"/>`
  const arrive = easeOut(span(t, LATE.person, LATE.person + 0.5))
  const room = back + `<rect x="0" y="690" width="${P.w}" height="120" fill="${floor}"/>`
    + `<g transform="translate(${((1 - arrive) * 150).toFixed(2)} 0)" opacity="${span(t, LATE.person, LATE.person + 0.2).toFixed(3)}">` + shadow(seat[0] + 40, seat[1] + 4, 190) + chair + miniMonitor(mon.x, mon.y, ms, src)
    + person(who, { x: seat[0], y: seat[1], scale: s, pose: 'sit', bob, lean: 4 + 2.5 * lean, nod: 4 - 13 * look, hop,
      far: [104, -205 - bob], near: [142 + mouse, -202 - bob + reach + 3 * click] }) + desk + '</g>'
  return { room: panel(P.x, P.y, P.w, P.h, wall, room), from: [[P.x + mon.x + mon.w, P.y + mon.y], [P.x + mon.x + mon.w, P.y + mon.y + mon.h]] }
}
// The big monitor beside the desk room, and the beam's far end.
const BIG = { x: 834, y: 150, scale: 0.62 }
const bigEdge = d => [[d.x - 12, d.y - 40], [d.x - 12, d.y + 1000 * d.scale + 12]]
