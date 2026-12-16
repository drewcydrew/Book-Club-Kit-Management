// Builds the Resolve timeline from timeline.json.   node build.mjs [--review] [--no-music]
//
// Writes audio/ (through music.py), images/, clips/, book-club-paradise-story.fcpxml and, with --review, review.mp4.
// Clips are re-rendered only when their part of timeline.json, or their recording, has changed.
//
// Adapted from the Collection Paradise promo's build. It follows what was learned about Resolve's FCPXML import: zooms and device frames are baked
// into the clips, opacity keyframes are used only on image asset-clips, and media is referenced by absolute path.
import { chromium } from 'playwright'
import { execFileSync, spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { icons } from './icons.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const at = (...p) => path.join(root, ...p)
const args = process.argv.slice(2)
const timeline = JSON.parse(fs.readFileSync(at('timeline.json'), 'utf8'))
const XML = 'book-club-paradise-story.fcpxml'
const { fps, beat: BEAT } = timeline
const W = 1920, H = 1080
const HANDLE = 12 // spare frames each side of a clip, for trimming in Resolve
const CALLOUT_FADE = 4
const SWEEP = 14, SWEEP_LEAD = 7 // the light sweep's length, and how many frames of it play before the cut
const OVER = 2 // clips are composed at twice the size, so slow camera moves don't judder
for (const d of ['images', 'clips', 'audio', 'renders']) fs.mkdirSync(at(d), { recursive: true })
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const ffmpeg = a => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: ['ignore', 'inherit', 'inherit'] })

// ---------------------------------------------------------------- the timeline, flattened into frames
// "*words*" are gold. Text is split into [text, isGold] runs.
const runs = text => text.split('*').map((t, i) => [t, i % 2 === 1]).filter(([t]) => t)
const plain = text => text.replaceAll('*', '')

const takes = new Map()
const takeInfo = name => {
  if (!takes.has(name)) takes.set(name, JSON.parse(fs.readFileSync(at('source', `${name}.json`), 'utf8')))
  return takes.get(name)
}
// A time is seconds, a mark, or a mark with an offset: 4.2, "drag", "drag-0.4".
const time = (take, value) => {
  if (typeof value === 'number') return value
  const [, mark, offset] = /^([A-Za-z]\w*)([+-][\d.]+)?$/.exec(value) ?? []
  const base = takeInfo(take).marks[mark]
  if (base === undefined) throw new Error(`${take} has no mark "${value}"`)
  return base + Number(offset ?? 0)
}

// `skip` leaves stretches of a recording out of its clip, such as a long wait: [[from, to], …].
const skips = item => (item.skip ?? []).map(([a, b]) => [time(item.take, a), time(item.take, b)])
const skipped = (item, t) => skips(item).reduce((sum, [a, b]) => sum + Math.min(Math.max(t - a, 0), b - a), 0)
// Where something happens in a clip, in beats: a number, or a mark in the recording.
const beatOf = (item, v) => {
  if (typeof v === 'number') return v
  const t = time(item.take, v), from = time(item.take, item.from)
  return ((t - skipped(item, t) - from) / item.speed) * (fps / BEAT)
}

const items = []
let frame = 0
timeline.sections.forEach((section, s) => {
  const begin = frame
  section.items.forEach((item, i) => {
    const frames = item.beats * BEAT
    items.push({ ...item, section, s, i, start: frame, frames, first: i === 0, number: items.length + 1 })
    frame += frames
  })
  if (frame - begin !== section.bars * 4 * BEAT) throw new Error(`"${section.title}" has ${(frame - begin) / BEAT} beats of items for ${section.bars} bars (${section.bars * 4} beats)`)
})
const total = frame
const two = n => String(n).padStart(2, '0')
for (const item of items.filter(x => x.type === 'clip')) {
  item.file = `clips/${two(item.number)}-${slug(item.section.title)}-${slug(item.take ?? 'pages')}.mp4`
  item.glows = (item.glows ?? []).map((g, k) => ({ ...g, image: `images/glow-${two(item.number)}-${k + 1}.png` }))
  item.callouts = (item.callouts ?? []).map((c, k) => ({ ...c, image: `images/callout-${two(item.number)}-${k + 1}.png` }))
}

// ---------------------------------------------------------------- images
const font = (family, weight, file) => `@font-face{font-family:'${family}';font-weight:${weight};src:url('${pathToFileURL(at('fonts', file))}')}`
const FONTS = font('DM Sans', 700, 'DMSans-700.ttf') + font('DM Sans', 400, 'DMSans-400.ttf') + font('Source Serif 4', 700, 'SourceSerif4-700.ttf')
const LOGO = pathToFileURL(at('..', 'assets', 'icon.png')).href
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const html = text => runs(text).map(([t, gold]) => (gold ? `<span style="color:#fdc516">${esc(t)}</span>` : esc(t))).join('').replaceAll('\n', '<br>')

const background = `<style>body{background:linear-gradient(115deg,#0a4d52 0%,#0e8080 32%,#5f2a86 72%,#a0248c 100%)}
.g{position:absolute;border-radius:50%;filter:blur(90px)}.r{position:absolute;border-radius:50%;border:2px solid rgba(255,255,255,.09)}
.d{position:absolute;inset:0;background-image:radial-gradient(rgba(255,255,255,.13) 1.6px,transparent 2px);background-size:40px 40px;-webkit-mask-image:linear-gradient(160deg,#000,transparent 60%)}</style>
<div class="g" style="width:760px;height:760px;right:-180px;top:-330px;background:rgba(253,197,22,.40)"></div>
<div class="g" style="width:800px;height:800px;left:-300px;top:420px;background:rgba(45,212,191,.26)"></div>
<div class="g" style="width:760px;height:760px;right:-160px;bottom:-330px;background:rgba(244,63,166,.30)"></div>
<div class="d"></div><div class="r" style="width:1200px;height:1200px;left:-560px;top:-520px"></div><div class="r" style="width:760px;height:760px;right:-320px;top:420px"></div>`

const pill = (text, { x = W / 2, y = H - 92, size = 46, max = 1500 } = {}) => `<div style="position:absolute;left:${x}px;top:${y}px;transform:translate(-50%,-50%);max-width:${max}px;width:max-content;
  box-sizing:border-box;padding:20px 44px;border-radius:52px;background:rgba(10,26,30,.92);border:2px solid rgba(253,197,22,.55);box-shadow:0 18px 50px -10px rgba(0,0,0,.55);font:700 ${size}px/1.24 'DM Sans';text-align:center;color:#fff;text-wrap:balance">${html(text)}</div>`
const logoTile = (size, y) => `<div style="position:absolute;left:${(W - size) / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;border-radius:${size * 0.24}px;background:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 30px 70px -18px rgba(0,0,0,.5)"><img src="${LOGO}" style="width:100%;border-radius:inherit"></div>`
const badge = (icon, label) => `<div style="position:absolute;left:50%;top:318px;transform:translate(-50%,-50%);display:flex;align-items:center;gap:18px;padding:16px 36px;border-radius:99px;background:rgba(10,30,32,.34);border:2px solid rgba(253,197,22,.5);color:#fdc516;font:700 34px 'DM Sans';letter-spacing:5px;text-transform:uppercase;white-space:nowrap">
  <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[icon]}</svg>${esc(label)}</div>`
const button = text => `<div style="position:absolute;left:50%;top:790px;transform:translate(-50%,-50%);padding:22px 56px;border-radius:99px;background:#fdc516;color:#10302f;font:700 46px 'DM Sans';white-space:nowrap;box-shadow:0 22px 50px -14px rgba(0,0,0,.5)">${esc(text)}</div>`

const browser = await chromium.launch()
async function draw(file, body, { width = W, height = H, transparent = true } = {}) {
  const page = await browser.newPage({ viewport: { width, height } })
  const tmp = path.join(os.tmpdir(), `bcp-${crypto.randomUUID()}.html`)
  fs.writeFileSync(tmp, `<!doctype html><meta charset="utf-8"><style>${FONTS} body{margin:0;overflow:hidden;position:relative;width:${width}px;height:${height}px}</style>${body}`)
  await page.goto(pathToFileURL(tmp).href)
  await page.evaluate(() => Promise.all([...document.fonts].map(f => f.load())))
  await page.screenshot({ path: at(file), omitBackground: transparent })
  await page.close()
  fs.unlinkSync(tmp)
}
for (const f of fs.readdirSync(at('images'))) if (/^(callout|badge|button|title|glow|step|page)-/.test(f)) fs.unlinkSync(at('images', f))
await draw('images/background.png', background, { transparent: false })

// Titles: the text is a real Resolve title. title-*.png are stand-ins used only by review.mp4.
for (const item of items.filter(x => x.type === 'title')) {
  const n = two(item.number)
  if (item.badge) {
    item.badgeImage = `images/badge-${n}.png`
    await draw(item.badgeImage, item.badge === 'logo' ? logoTile(190, item.heading.includes('\n') ? 236 : 300) : badge(item.badge, item.section.title))
  }
  if (item.button) {
    item.buttonImage = `images/button-${n}.png`
    await draw(item.buttonImage, button(item.button))
  }
  item.reviewImage = `images/title-${n}.png`
  await draw(item.reviewImage, `<div style="position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;text-align:center;color:#fff"><div style="font:700 ${item.size ?? 112}px/1.2 'Source Serif 4'">${html(item.heading)}</div>${item.text ? `<div style="font:400 48px/1.3 'DM Sans';opacity:.92">${esc(item.text)}</div>` : ''}</div>`)
}
// `card` callouts sit in the free column beside an off-centre device (see `anchor`): a headline and a smaller `sub`.
const CARD = { x: 96, top: 430, width: 620 }
const card = (text, sub) => `<div style="position:absolute;left:${CARD.x}px;top:${CARD.top}px;width:${CARD.width}px;box-sizing:border-box;padding:40px 46px 44px;border-radius:34px;background:rgba(10,26,30,.9);border:2px solid rgba(253,197,22,.55);box-shadow:0 24px 60px -12px rgba(0,0,0,.55);color:#fff">
  <div style="width:56px;height:5px;border-radius:3px;background:#fdc516;margin-bottom:24px"></div>
  <div style="font:700 56px/1.14 'DM Sans';text-wrap:balance">${html(text)}</div>${sub ? `<div style="margin-top:20px;font:400 32px/1.32 'DM Sans';color:rgba(255,255,255,.82);text-wrap:pretty">${html(sub)}</div>` : ''}</div>`
// `step` on a clip shows where it sits in its section's `steps`, above the cards. A step past the last (4 of 3) shows
// every step as done, none lit.
const stepsOf = item => item?.steps ?? []
// Labels longer than 19 letters in all would spill past the card column, so they get a tighter pill.
// `stepAt: "top"` centres the stepper at the top of the frame instead, for clips with no card column (the desk monitor).
const stepper = (n, steps, at) => {
  const tight = steps.join('').length > 19
  // At the top the stepper sits over the app itself, so a soft dark band keeps it readable whatever is underneath.
  const band = at === 'top' ? `<div style="position:absolute;left:0;top:0;width:${W}px;height:160px;background:linear-gradient(180deg,rgba(8,20,24,.72) 0%,rgba(8,20,24,.46) 55%,rgba(8,20,24,0) 100%)"></div>` : ''
  return `${band}<div style="position:absolute;left:${at === 'top' ? (W - CARD.width) / 2 : CARD.x}px;top:${at === 'top' ? 34 : CARD.top - 110}px;width:${CARD.width}px;display:flex;align-items:center;gap:${tight ? 10 : 14}px;font:700 ${tight ? 22 : 26}px 'DM Sans';letter-spacing:${tight ? 2 : 3}px;text-transform:uppercase;white-space:nowrap">${steps.map((label, k) => {
  const on = k + 1 === n, done = k + 1 < n
  return `${k ? `<div style="flex:1;height:3px;border-radius:2px;background:${done || on ? 'rgba(253,197,22,.75)' : 'rgba(255,255,255,.28)'}"></div>` : ''}<div style="display:flex;align-items:center;gap:${tight ? 8 : 10}px;padding:${tight ? '11px 16px' : '12px 20px'};border-radius:99px;${on ? 'background:#fdc516;color:#10302f;box-shadow:0 10px 30px -8px rgba(253,197,22,.7)' : `background:rgba(10,26,30,${at === 'top' ? 1 : .82});color:${done ? '#fdc516' : 'rgba(255,255,255,.6)'};border:2px solid ${done ? 'rgba(253,197,22,.6)' : 'rgba(255,255,255,.22)'}`}"><span style="opacity:.75">${k + 1}</span>${label}</div>`
}).join('')}</div>`
}
for (const item of items.filter(x => x.type === 'clip')) for (const c of item.callouts) await draw(c.image, c.card ? card(c.text, c.sub) : pill(c.text, c.place))
for (const item of items.filter(x => x.type === 'clip' && x.step)) {
  item.stepImage = `images/step-${two(item.number)}.png`
  await draw(item.stepImage, stepper(item.step, stepsOf(item), item.stepAt))
}
// `chip`: [icon, label], the feature's name over a clip (the montage previews each section this way).
const chip = (icon, label) => `<div style="position:absolute;left:50%;top:${H - 108}px;transform:translate(-50%,-50%);display:flex;align-items:center;gap:20px;padding:20px 46px;border-radius:99px;background:rgba(10,26,30,.9);border:2px solid rgba(253,197,22,.7);box-shadow:0 18px 50px -10px rgba(0,0,0,.55);color:#fdc516;font:700 44px 'DM Sans';letter-spacing:6px;text-transform:uppercase;white-space:nowrap">
  <svg viewBox="0 0 24 24" width="54" height="54" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[icon]}</svg>${esc(label)}</div>`
for (const item of items.filter(x => x.type === 'clip' && x.chip)) {
  item.chipImage = `images/badge-${two(item.number)}-chip.png`
  await draw(item.chipImage, chip(...item.chip))
}
// `flash`: a burst of light (and a whoosh) on the cut into a clip.
await draw('images/flash.png', `<div style="position:absolute;inset:0;background:radial-gradient(ellipse at 50% 50%,rgba(255,255,255,.95) 0%,rgba(255,250,235,.8) 35%,rgba(253,230,170,.35) 75%,rgba(253,197,22,.15) 100%)"></div>`)

// The devices, in app points: the screen (w x h), the frame around it, the margin kept for the shadow (m), and how many
// video pixels a point takes when the whole device is in view (shown). Frames are drawn at 2x.
const DEVICES = {
  desktop: { w: 1280, h: 800, top: 38, side: 0, bottom: 0, m: 80, shown: 1.14 },
  phone: { w: 414, h: 896, top: 14 + 46, side: 14, bottom: 14, m: 80, shown: 1.03 },
  tablet: { w: 1032, h: 1376, top: 22 + 26, side: 22, bottom: 22, m: 80, shown: 0.7 },
  slate: { w: 1194, h: 834, top: 22 + 26, side: 22, bottom: 22, m: 80, shown: 1.12 }, // a tablet held sideways
  desk: { w: 1600, h: 1000, top: 20 + 44, side: 20, bottom: 20 + 130, m: 80, shown: 0.86, stand: 130 }, // the web app on a desktop monitor
}
for (const [name, d] of Object.entries(DEVICES)) {
  const bw = d.w + 2 * d.side, bh = d.h + d.top + d.bottom
  const radius = { desktop: 14, phone: 56, tablet: 40, slate: 42, desk: 24 }[name], inner = radius - d.side
  const box = (x, y, w, h, style, text = '') => `<div style="position:absolute;left:${d.m + x}px;top:${d.m + y}px;width:${w}px;height:${h}px;${style}">${text}</div>`
  const body = name === 'desk'
    ? box(bw / 2 - 330, bh - 26, 660, 40, 'border-radius:50%;background:rgba(5,12,20,.55);filter:blur(16px)')
      + box(bw / 2 - 130, bh - d.stand - 4, 260, d.stand - 8, 'background:linear-gradient(180deg,#59625f 0%,#a9b2af 26%,#c9d0ce 100%);clip-path:polygon(12% 0,88% 0,100% 100%,0 100%)')
      + box(bw / 2 - 230, bh - 18, 460, 16, 'border-radius:8px 8px 4px 4px;background:linear-gradient(180deg,#e3e8e6,#8f9996)')
      + box(0, 0, bw, bh - d.stand, `border-radius:${radius}px;background:#111715;box-shadow:0 26px 60px -8px rgba(5,12,20,.6), 0 0 0 2px #39433f inset`)
      + box(d.side, d.side, d.w, d.top - d.side + 20, `border-radius:${inner}px ${inner}px 0 0;background:#f3f5f4`)
      + ['#ef6a5f', '#f5bf4f', '#61c454'].map((c, i) => box(d.side + 20 + i * 21, d.side + 15, 13, 13, `border-radius:50%;background:${c}`)).join('')
      + box(bw / 2 - 260, d.side + 8, 520, 28, "border-radius:14px;background:#e1e7e4;color:#47524d;font:400 15px/28px 'DM Sans';text-align:center", 'bookclubparadise.app')
    : name === 'desktop'
    ? box(0, 0, bw, bh, `border-radius:${radius}px;background:#f3f5f4;box-shadow:0 26px 60px -8px rgba(5,12,20,.6)`)
      + ['#ef6a5f', '#f5bf4f', '#61c454'].map((c, i) => box(18 + i * 19, 13, 12, 12, `border-radius:50%;background:${c}`)).join('')
      + box(bw / 2 - 210, 7, 420, 24, "line-height:24px;border-radius:12px;background:#e1e7e4;color:#47524d;font:400 13px/24px 'DM Sans';text-align:center", 'bookclubparadise.app')
    : box(0, 0, bw, bh, `border-radius:${radius}px;background:#111715;box-shadow:0 30px 70px -8px rgba(5,12,20,.65), 0 0 0 2px #39433f inset`)
      + box(d.side, d.side, d.w, d.top - d.side + 60, `border-radius:${inner}px ${inner}px 0 0;background:#fff`)
      + box(d.side + 30, d.side + (name === 'phone' ? 14 : 6), 80, 20, `color:#111;font:700 ${name === 'phone' ? 16 : 12}px 'DM Sans'`, '9:41')
      + (name === 'slate' ? box(bw - d.side - 66, d.side + 9, 24, 11, 'border-radius:3.5px;border:1.5px solid #111;box-sizing:border-box;background:linear-gradient(90deg,#111 74%,transparent 74%) 2px 2px/17px 4px no-repeat')
        + box(bw - d.side - 40, d.side + 12.5, 2, 4, 'border-radius:1px;background:#111')
        + box(bw / 2 - 3, 8, 6, 6, 'border-radius:50%;background:#26302d') : '')
      + (name === 'phone' ? box(bw / 2 - 52, d.side + 10, 104, 28, 'border-radius:14px;background:#111715') : '')
  await draw(`images/frame-${name}.png`, `<div style="zoom:2">${body}</div>`, { width: (bw + 2 * d.m) * 2, height: (bh + 2 * d.m) * 2 })
  await draw(`images/mask-${name}.png`, `<div style="position:absolute;inset:0;background:#000"></div><div style="position:absolute;inset:0;background:#fff;border-radius:0 0 ${2 * inner}px ${2 * inner}px"></div>`, { width: d.w * 2, height: d.h * 2, transparent: false })
}
// Glows: gold outlines around parts of the screen, as [x, y, width, height] in app points. Baked into the clip.
for (const item of items.filter(x => x.type === 'clip')) for (const g of item.glows) {
  const d = DEVICES[item.view ?? takeInfo(item.take).view]
  await draw(g.image, `<div style="zoom:2">${g.rects.map(([x, y, w, h]) => `<div style="position:absolute;box-sizing:border-box;left:${x}px;top:${y}px;width:${w}px;height:${h}px;border-radius:14px;border:3px solid #fdc516;box-shadow:0 0 22px 3px rgba(253,197,22,.6)"></div>`).join('')}</div>`, { width: d.w * 2, height: d.h * 2 })
}
// The pages of a `pages` clip, each a little turned, as they lie in the pile.
for (const item of items.filter(x => x.pages)) for (const [i, f] of item.pages.entries()) {
  const last = i === item.pages.length - 1
  const turn = last ? 0 : [-7, 5, -3, 8, -5, 4][i % 6], dx = last ? 0 : [-330, 300, -150, 380, -400, 170][i % 6], dy = last ? 0 : [10, -20, 30, 24, -26, 8][i % 6]
  await draw(`images/page-${i + 1}.png`, `<img src="${pathToFileURL(at(f)).href}" style="position:absolute;left:50%;top:47%;height:${last ? 880 : 800}px;transform:translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) rotate(${turn}deg);border-radius:10px;background:#fff;box-shadow:0 26px 70px -10px rgba(5,12,20,.65)">`)
}
await browser.close()

// ---------------------------------------------------------------- clips
// `camera` is a list of [beat, scale, x, y]: at scale 1 the whole device is in view, and x/y (in app points) is what sits
// in the middle of the frame. The camera eases from each entry to the next. Without x/y it is the middle of the device.
// An entry may end with "in" (speed up into it, for a zoom-through) or "out" (arrive fast and settle).
// `land` (beats) starts a clip slightly pushed in and settles to its first entry: a landing after a title card.
const EASE = {
  both: u => u * u * u * (u * (u * 6 - 15) + 10),
  in: u => u * u * u,
  out: u => 1 - (1 - u) ** 3,
}
const LAND_SCALE = 1.1
function cameraKeys(item, device) {
  const bw = device.w + 2 * device.side, bh = device.h + device.top + device.bottom
  const keys = (item.camera ?? [[0, 1], [item.beats, 1.035]]).map(entry => {
    const ease = typeof entry.at(-1) === 'string' ? entry.at(-1) : 'both'
    const [b, s, x, y] = entry.filter(v => typeof v !== 'string' || entry.indexOf(v) === 0)
    if (!EASE[ease]) throw new Error(`${item.file}: unknown camera easing "${ease}"`)
    return { t: (beatOf(item, b) * BEAT + item.handle) / fps, s: Math.log(s), x: x == null ? bw / 2 : x + device.side, y: y == null ? bh / 2 : y + device.top, ease }
  })
  if (item.land) {
    const settle = keys[0].t + (item.land * BEAT) / fps
    // When the next entry comes sooner, the clip simply moves on from the pushed-in start.
    if (!keys[1] || keys[1].t > settle + 0.1) keys.splice(1, 0, { ...keys[0], t: settle, ease: 'out' })
    keys[0] = { ...keys[0], s: keys[0].s + Math.log(LAND_SCALE) }
  }
  return keys
}
// The camera at one moment.
function cameraAt(keys, t) {
  const v = { s: keys[0].s, x: keys[0].x, y: keys[0].y }
  keys.slice(1).forEach((k, i) => {
    const u = Math.min(1, Math.max(0, (t - keys[i].t) / Math.max(0.0001, k.t - keys[i].t))), e = EASE[k.ease](u)
    for (const n of ['s', 'x', 'y']) v[n] += (k[n] - keys[i][n]) * e
  })
  return { s: Math.exp(v.s), x: v.x, y: v.y }
}
const encoded = file => ['-c:v', 'libx264', '-crf', '15', '-preset', 'medium', '-g', '12',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', at(file)]
// Runs programs as a pipe, each one's output feeding the next.
const pipeline = (name, ...steps) => new Promise((resolve, reject) => {
  const running = steps.map(([cmd, a]) => spawn(cmd, a, { stdio: ['pipe', 'pipe', 'inherit'] }))
  running[0].stdin.end()
  running.slice(1).forEach((p, i) => running[i].stdout.pipe(p.stdin))
  let left = running.length
  running.forEach((p, i) => p.on('close', code => (code ? reject(new Error(`${name}: ${steps[i][0]} exited ${code}`)) : --left || resolve())))
})
const rawInput = ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(fps), '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p']

// `pages`: pictures of documents that land in a pile, one every `every` beats from beat `first_page`. pages.py moves them.
async function renderPages(item) {
  item.handle = item.tail = HANDLE
  item.speed = 1
  item.length = item.handle + item.frames + item.tail
  const landings = item.pages.map((_, i) => item.handle + Math.round((item.first_page + i * item.every) * BEAT))
  const key = crypto.createHash('sha1').update(JSON.stringify([landings, item.length, item.pages.map(f => fs.statSync(at(f)).mtimeMs), 2])).digest('hex')
  if (cache[item.file] === key && fs.existsSync(at(item.file))) return
  const job = path.join(os.tmpdir(), `bcp-${process.pid}-${item.number}.json`)
  fs.writeFileSync(job, JSON.stringify({ background: at('images/background.png'), pages: item.pages.map((_, i) => at(`images/page-${i + 1}.png`)), frames: item.length, landings }))
  await pipeline(item.file, ['python', [at('scripts/pages.py'), job]], ['ffmpeg', [...rawInput, '-an', ...encoded(item.file)]])
  fs.unlinkSync(job)
  cache[item.file] = key
  saveCache()
  console.log(`rendered ${item.file}`)
}
const cacheFile = at('clips/rendered.json')
const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {}
const saveCache = () => fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 1))
async function renderClip(item) {
  if (item.pages) return renderPages(item)
  const info = takeInfo(item.take)
  const view = item.view ?? info.view, device = DEVICES[view], seconds = item.frames / fps
  const from = time(item.take, item.from), to = time(item.take, item.to)
  const speed = (to - from - skipped(item, to)) / seconds
  if (to > info.seconds + 0.05 || from < 0 || speed <= 0) throw new Error(`${item.file}: ${from}-${to}s is outside its ${info.seconds}s recording`)
  item.handle = Math.min(HANDLE, Math.floor((from / speed) * fps))
  item.tail = Math.min(HANDLE, Math.max(0, Math.floor(((info.seconds - to) / speed) * fps) - 1))
  item.speed = speed
  const cuts = skips(item).map(([a, b]) => [a, b].map(t => t - Math.max(0, from - (item.handle / fps) * speed)))
  item.length = item.handle + item.frames + item.tail
  const input = at('source', `${item.take}.mp4`)
  const keys = cameraKeys(item, device)
  const key = crypto.createHash('sha1').update(JSON.stringify([from, speed, item.length, item.handle, keys, device, fs.statSync(input).mtimeMs, item.glows.map(({ image, ...g }) => g), item.blur, item.anchor, cuts])).digest('hex')
  if (cache[item.file] === key && fs.existsSync(at(item.file))) return
  const pw = device.w + 2 * device.side + 2 * device.m, ph = device.h + device.top + device.bottom + 2 * device.m
  const unit = device.shown * OVER // canvas pixels per point at scale 1
  const graph = [
    `[0:v]${cuts.length ? `select='not(${cuts.map(([a, b]) => `gte(t,${a.toFixed(4)})*lt(t,${b.toFixed(4)})`).join('+')})',setpts=N/(${info.fps}*TB),` : ''}setpts=(PTS-STARTPTS)/${speed.toFixed(6)},fps=${fps},scale=${device.w * 2}:${device.h * 2}:flags=lanczos,format=gbrap[f0]`,
    ...item.glows.flatMap((g, k) => {
      // A steady outline, plus two brief brighter pulses as it appears, so the eye goes to it.
      const a = (item.handle + beatOf(item, g.from) * BEAT) / fps, b = (item.handle + beatOf(item, g.to) * BEAT) / fps
      return [`[${4 + k}:v]format=gbrap,split=3[g${k}a][g${k}b][g${k}c]`,
        `[g${k}a]fade=in:st=${a}:d=0.12:alpha=1,fade=out:st=${b - 0.4}:d=0.4:alpha=1[g${k}A]`,
        `[g${k}b]fade=in:st=${a}:d=0.1:alpha=1,fade=out:st=${a + 0.15}:d=0.4:alpha=1[g${k}B]`,
        `[g${k}c]fade=in:st=${a + 0.7}:d=0.15:alpha=1,fade=out:st=${a + 0.9}:d=0.45:alpha=1[g${k}C]`,
        `[f${k}][g${k}A]overlay=format=gbrp:shortest=1[f${k}x]`, `[f${k}x][g${k}B]overlay=format=gbrp:shortest=1[f${k}y]`,
        `[f${k}y][g${k}C]overlay=format=gbrp:shortest=1,format=gbrap[f${k + 1}]`]
    }),
    `[f${item.glows.length}]null[f]`,
    `[3:v]format=gray[mask]`, `[f][mask]alphamerge[fm]`, `[2:v]format=gbrap[chrome]`,
    `[chrome][fm]overlay=${(device.m + device.side) * 2}:${(device.m + device.top) * 2}:format=gbrp:eof_action=repeat,setpts=N/${fps}/TB[dev]`,
    `[dev]format=rgba[out]`,
  ].join(';\n')
  const script = path.join(os.tmpdir(), `bcp-${process.pid}-${item.number}.txt`)
  const loop = f => ['-loop', '1', '-framerate', String(fps), '-i', f]
  // ffmpeg composes the device; camera.py zooms and places it with sub-pixel accuracy; a second ffmpeg encodes.
  const inputs = ['-ss', Math.max(0, from - (item.handle / fps) * speed).toFixed(4), '-i', input,
    ...loop(at('images/background.png')), ...loop(at(`images/frame-${view}.png`)), ...loop(at(`images/mask-${view}.png`)), ...item.glows.flatMap(g => loop(at(g.image)))]
  fs.writeFileSync(script, graph)
  const job = path.join(os.tmpdir(), `bcp-${process.pid}-${item.number}.json`)
  fs.writeFileSync(job, JSON.stringify({
    background: at('images/background.png'), size: [pw * 2, ph * 2], canvas: [W * OVER, H * OVER], out: [W, H],
    frames: Array.from({ length: item.length }, (_, n) => {
      const place = t => {
        const c = cameraAt(keys, t)
        return [(unit * c.s) / 2, W * OVER * (item.anchor ?? 0.5) - unit * c.s * (c.x + device.m), (H * OVER) / 2 - unit * c.s * (c.y + device.m)]
      }
      // Motion blur: camera positions across a half-frame shutter, averaged by camera.py. Enough of them that the
      // device's far edge moves at most about a canvas pixel between two, so a fast zoom smears instead of ghosting.
      if (!item.blur) return place(n / fps)
      const [k0, x0, y0] = place((n - 0.25) / fps), [k1, x1, y1] = place((n + 0.25) / fps)
      const travel = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) + Math.abs(k1 - k0) * pw * 2
      const count = Math.min(64, Math.max(1, Math.ceil(travel / 1.2)))
      return count === 1 ? place(n / fps) : Array.from({ length: count }, (_, j) => place((n + (j / (count - 1) - 0.5) * 0.5) / fps))
    }),
  }))
  await pipeline(item.file,
    ['ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-/filter_complex', script, '-map', '[out]', '-frames:v', String(item.length), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']],
    ['python', [at('scripts/camera.py'), job]],
    ['ffmpeg', [...rawInput, '-frames:v', String(item.length), '-an', ...encoded(item.file)]])
  fs.unlinkSync(job)
  fs.unlinkSync(script)
  cache[item.file] = key
  saveCache()
  console.log(`rendered ${item.file}  ${speed.toFixed(2)}x`)
}
const waiting = items.filter(x => x.type === 'clip')
// Each clip is mostly a single busy core. Up to four at once, fewer when memory is short (2.5 GB allowed for each).
const atOnce = Math.max(1, Math.min(4, Math.floor(os.freemem() / 2.5e9)))
await Promise.all(Array.from({ length: atOnce }, async () => { while (waiting.length) await renderClip(waiting.shift()) }))
const used = new Set(items.map(x => x.file).filter(Boolean))
for (const f of fs.readdirSync(at('clips'))) if (f.endsWith('.mp4') && !used.has(`clips/${f}`)) { fs.unlinkSync(at('clips', f)); delete cache[`clips/${f}`] }
saveCache()

// ---------------------------------------------------------------- sound and sweep
if (!args.includes('--no-music')) execFileSync('python', [at('scripts/music.py')], { stdio: 'inherit' })
if (!fs.existsSync(at('images/sweep.mov'))) execFileSync('python', [at('scripts/sweep.py')], { stdio: 'inherit' })

// Overlays and effects, each tied to an item and timed in frames from its start.
const overlays = [], effects = []
for (const item of items) {
  for (const raw of item.callouts ?? []) {
    const c = { ...raw, from: beatOf(item, raw.from), to: beatOf(item, raw.to) }
    overlays.push({ item, image: c.image, name: plain(c.text).replaceAll('\n', ' '), lane: 1, from: Math.round(c.from * BEAT), frames: Math.round(c.to * BEAT) - Math.round(c.from * BEAT), fadeIn: CALLOUT_FADE, fadeOut: CALLOUT_FADE })
    effects.push({ item, sound: 'pop', from: Math.round(c.from * BEAT) })
  }
  if (item.badgeImage) overlays.push({ item, image: item.badgeImage, name: 'Badge', lane: 1, from: 0, frames: item.frames, fadeIn: item.fadeIn ?? 0, fadeOut: item.fadeOut ?? 0 })
  if (item.buttonImage) overlays.push({ item, image: item.buttonImage, name: 'Button', lane: 2, from: BEAT * 2, frames: item.frames - BEAT * 2, fadeIn: CALLOUT_FADE, fadeOut: item.fadeOut ?? 0 })
  if (item.stepImage) {
    // Neighbouring clips in the same stepper join without a fade, so it holds still across the cut.
    const prev = items[items.indexOf(item) - 1], next = items[items.indexOf(item) + 1]
    const joins = other => other?.step && stepsOf(other).join() === stepsOf(item).join() && other.stepAt === item.stepAt
    overlays.push({ item, image: item.stepImage, name: item.step > stepsOf(item).length ? 'Steps complete' : `Step ${item.step}: ${stepsOf(item)[item.step - 1]}`, lane: 2, from: 0, frames: item.frames, fadeIn: joins(prev) ? 0 : CALLOUT_FADE, fadeOut: joins(next) ? 0 : CALLOUT_FADE })
  }
  if (item.chipImage) overlays.push({ item, image: item.chipImage, name: plain(item.chip[1]), lane: 2, from: 0, frames: item.frames, fadeIn: 3, fadeOut: 0 })
  if (item.flash) {
    overlays.push({ item, image: 'images/flash.png', name: 'Flash', lane: 4, from: -2, frames: 8, fadeIn: 2, fadeOut: 6 })
    effects.push({ item, sound: 'whoosh', from: -6 })
  }
  if (item.sweep) {
    overlays.push({ item, movie: 'images/sweep.mov', name: 'Light sweep', lane: 3, from: -SWEEP_LEAD, frames: SWEEP, fadeIn: 0, fadeOut: 0 })
    effects.push({ item, sound: 'whoosh', from: -7 })
  }
  for (const b of item.clicks ?? []) effects.push({ item, sound: 'click', from: Math.round(beatOf(item, b) * BEAT) })
}
for (const o of overlays) o.at = o.item.start + o.from
const SOUNDS = Object.fromEntries(['music', 'whoosh', 'click', 'pop'].map(n => {
  const bytes = fs.statSync(at('audio', `${n}.wav`)).size - 44
  return [n, { file: `audio/${n}.wav`, frames: n === 'music' ? total : Math.max(1, Math.floor((bytes / 4 / 48000) * fps)) }]
}))

// Every soundtrack must match the cut, so one is left out (with a warning) when its length differs.
const fits = m => {
  if (!fs.existsSync(at(m.file))) return false
  const frames = Math.round(((fs.statSync(at(m.file)).size - 44) / 4 / 48000) * fps)
  if (frames === total) return true
  console.warn(`${m.file} is ${frames} frames but the cut is ${total}: run python scripts/${m.script}, then build again. Left out.`)
  return false
}
// The main soundtrack is the supplied track, fitted to the cut by fit_track.py; without it, the generated music.wav.
const TRACK = { file: 'audio/music-track.wav', script: 'fit_track.py' }
const MAIN_MUSIC = fits(TRACK) ? TRACK.file : SOUNDS.music.file
// The generated soundtrack stays as a spare on its own audio track, imported disabled.
const ALT_MUSIC = [
  ...(MAIN_MUSIC === TRACK.file ? [{ file: SOUNDS.music.file, name: 'Music (generated)', lane: -4, script: 'music.py' }] : []),
].filter(fits)

// ---------------------------------------------------------------- FCPXML
// Tracks after import, bottom to top: background; the storyline (titles and clips); callouts and badges; button and
// montage chips; light sweep; flashes. Audio: music, then effects.
const T = f => `${f}/${fps}s`
const assets = new Map()
const asset = (file, xml) => {
  if (!assets.has(file)) assets.set(file, { id: `a${assets.size + 1}`, xml })
  return assets.get(file).id
}
const body = f => `<media-rep kind="original-media" src="${esc(pathToFileURL(at(f)).href)}"/></asset>`
const named = (id, f) => `id="${id}" name="${esc(path.basename(f))}" start="0s"`
const still = f => asset(f, id => `<asset ${named(id, f)} duration="0s" hasVideo="1" format="r2">${body(f)}`)
const movie = (f, frames) => asset(f, id => `<asset ${named(id, f)} duration="${T(frames)}" hasVideo="1" format="r0">${body(f)}`)
const sound = (f, frames) => asset(f, id => `<asset ${named(id, f)} duration="${T(frames)}" hasAudio="1" audioSources="1" audioChannels="2" audioRate="48000">${body(f)}`)
const blend = o => {
  if (!o.fadeIn && !o.fadeOut) return ''
  const k = (t, v) => `<keyframe time="${T(t)}" value="${v}"/>`
  return `<adjust-blend><param name="amount"><keyframeAnimation>${o.fadeIn ? k(0, 0) + k(o.fadeIn, 1) : k(0, 1)}${o.fadeOut ? k(o.frames - o.fadeOut, 1) + k(o.frames, 0) : k(o.frames, 1)}</keyframeAnimation></param></adjust-blend>`
}
const dissolve = (middle, frames) => `<transition name="Cross Dissolve" offset="${T(middle - frames / 2)}" duration="${T(frames)}"><filter-video ref="r4" name="Cross Dissolve"/></transition>`
const spine = []
items.forEach((item, index) => {
  // A child's offset is counted in its parent's own time, which begins here.
  const base = item.type === 'clip' ? item.handle : 3600 * fps
  const kids = []
  if (index === 0) {
    kids.push(`<video ref="${still('images/background.png')}" lane="-1" name="Background" offset="3600s" start="0s" duration="${T(total)}"/>`)
    kids.push(`<asset-clip ref="${sound(MAIN_MUSIC, total)}" lane="-2" name="Music" offset="3600s" start="0s" duration="${T(total)}" audioRole="music" tcFormat="NDF"/>`)
    // The spare soundtrack imports disabled: in Resolve, select it and press D to play it.
    for (const m of ALT_MUSIC) kids.push(`<asset-clip ref="${sound(m.file, total)}" lane="${m.lane}" name="${m.name}" offset="3600s" start="0s" duration="${T(total)}" audioRole="music" tcFormat="NDF" enabled="0"/>`)
  }
  for (const o of overlays.filter(x => x.item === item)) {
    const ref = o.movie ? movie(o.movie, SWEEP) : still(o.image)
    kids.push(`<asset-clip ref="${ref}" lane="${o.lane}" name="${esc(o.name)}" offset="${T(base + o.from)}" start="0s" duration="${T(o.frames)}" format="${o.movie ? 'r0' : 'r2'}" tcFormat="NDF">${blend(o)}</asset-clip>`)
  }
  for (const e of effects.filter(x => x.item === item)) {
    const s = SOUNDS[e.sound]
    kids.push(`<asset-clip ref="${sound(s.file, s.frames)}" lane="-3" name="${e.sound}" offset="${T(base + e.from)}" start="0s" duration="${T(s.frames)}" audioRole="effects" tcFormat="NDF"/>`)
  }
  if (item.first) kids.push(`<marker start="${T(base)}" duration="${T(1)}" value="${esc(item.section.title)}"/>`)
  const inside = kids.map(k => `\n              ${k}`).join('')
  if (item.fadeIn) spine.push(dissolve(item.start, item.fadeIn))
  if (item.type === 'gap') spine.push(`<gap name="Gap" offset="${T(item.start)}" start="3600s" duration="${T(item.frames)}">${inside}\n            </gap>`)
  else if (item.type === 'title') {
    const id = `t${item.number}`, size = item.size ?? 112
    const style = (n, family, face, points, color) => `<text-style-def id="${id}${n}"><text-style font="${family}" fontSize="${points}" fontFace="${face}" fontColor="${color}" alignment="center"/></text-style-def>`
    // Resolve drops a line break at the end of a styled run but keeps one at the start, so move it to the next run.
    const heading = runs(item.heading).map(([t, gold]) => `<text-style ref="${id}${gold ? 'b' : 'a'}">${esc(t)}</text-style>`).join('').replace(/\n(<\/text-style><text-style [^>]*>)/g, '$1\n')
    const styles = [style('a', 'Source Serif 4', 'Bold', size, '1 1 1 1')]
    if (item.heading.includes('*')) styles.push(style('b', 'Source Serif 4', 'Bold', size, '0.992 0.773 0.086 1'))
    if (item.text) styles.push(style('c', 'DM Sans', 'Regular', 48, '1 1 1 0.92'))
    spine.push(`<title ref="r3" name="${esc(plain(item.heading).replaceAll('\n', ' '))}" offset="${T(item.start)}" start="3600s" duration="${T(item.frames)}">
              <text>${heading}${item.text ? `<text-style ref="${id}c">\n${esc(item.text)}</text-style>` : ''}</text>
              ${styles.join('\n              ')}${inside}
            </title>`)
  } else spine.push(`<asset-clip ref="${movie(item.file, item.length)}" name="${esc(item.section.title)}" offset="${T(item.start)}" start="${T(item.handle)}" duration="${T(item.frames)}" format="r0" tcFormat="NDF">${inside}\n            </asset-clip>`)
  if (item.fadeOut) spine.push(dissolve(item.start + item.frames, item.fadeOut))
})
fs.writeFileSync(at(XML), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.9">
  <resources>
    <format id="r0" name="FFVideoFormat1920x1080p25" frameDuration="1/25s" width="1920" height="1080"/>
    <format id="r2" name="FFVideoFormatRateUndefined" width="1920" height="1080"/>
    <effect id="r3" name="Basic Title" uid=".../Titles.localized/Bumper:Opener.localized/Basic Title.localized/Basic Title.moti"/>
    <effect id="r4" name="Cross Dissolve" uid="FxPlug:4731E73A-8DAC-4113-9A30-AE85B1761265"/>
    ${[...assets.values()].map(a => a.xml(a.id)).join('\n    ')}
  </resources>
  <library>
    <event name="Book Club Paradise">
      <project name="${esc(timeline.name)}">
        <sequence format="r0" duration="${T(total)}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
          <spine>
            ${spine.join('\n            ')}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>
`)
console.log(`${XML}: ${items.length} items, ${total} frames, ${(total / fps).toFixed(2)} s`)

// ---------------------------------------------------------------- review render
if (args.includes('--review')) {
  let count = 0
  const inputs = [], graph = []
  const add = (...a) => { inputs.push(...a); return count++ }
  const png = f => add('-loop', '1', '-framerate', String(fps), '-i', at(f))
  const rest = items.filter(x => x.type !== 'clip')
  graph.push(`[${png('images/background.png')}:v]fps=${fps},format=yuv420p,split=${rest.length}${rest.map(x => `[b${x.number}]`).join('')}`)
  for (const item of items) {
    const end = `setpts=PTS-STARTPTS,setsar=1,format=yuv420p[s${item.number}]`
    if (item.type === 'clip') graph.push(`[${add('-i', at(item.file))}:v]trim=start_frame=${item.handle}:end_frame=${item.handle + item.frames},${end}`)
    else graph.push(`[b${item.number}]trim=end_frame=${item.frames},${end}`)
  }
  graph.push(`${items.map(x => `[s${x.number}]`).join('')}concat=n=${items.length}:v=1[v0]`)
  const titles = items.filter(x => x.type === 'title').map(x => ({ image: x.reviewImage, at: x.start, frames: x.frames, fadeIn: x.fadeIn ?? 0, fadeOut: x.fadeOut ?? 0 }))
  const layers = [...titles, ...overlays.filter(o => !o.movie), ...overlays.filter(o => o.movie)]
  layers.forEach((o, i) => {
    const n = o.movie ? add('-i', at(o.movie)) : png(o.image)
    const fades = (o.fadeIn ? `,fade=in:0:${o.fadeIn}:alpha=1` : '') + (o.fadeOut ? `,fade=out:${o.frames - o.fadeOut}:${o.fadeOut}:alpha=1` : '')
    graph.push(`[${n}:v]format=yuva444p,trim=end_frame=${o.frames}${fades},setpts=PTS-STARTPTS+${o.at}/${fps}/TB[o${i}]`)
    graph.push(`[v${i}][o${i}]overlay=eof_action=pass:enable='between(n,${o.at},${o.at + o.frames - 1})'[v${i + 1}]`)
  })
  const audio = [`[${add('-i', at(MAIN_MUSIC))}:a]`]
  effects.forEach((e, i) => {
    graph.push(`[${add('-i', at(SOUNDS[e.sound].file))}:a]adelay=${Math.round((Math.max(0, e.item.start + e.from) * 1000) / fps)}:all=1[e${i}]`)
    audio.push(`[e${i}]`)
  })
  graph.push(`${audio.join('')}amix=inputs=${audio.length}:duration=first:normalize=0,alimiter=limit=0.84:level=0[a]`)
  const script = path.join(os.tmpdir(), `bcp-review-${process.pid}.txt`)
  fs.writeFileSync(script, graph.join(';\n'))
  ffmpeg([...inputs, '-/filter_complex', script, '-map', `[v${layers.length}]`, '-map', '[a]', '-frames:v', String(total), '-c:v', 'libx264', '-crf', '19', '-preset', 'fast',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', at('review.mp4')])
  fs.unlinkSync(script)
  console.log('review.mp4')
}
