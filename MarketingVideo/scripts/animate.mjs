// Draws the film from the scenes in scenes/ and the list in timeline.json, with a fixed clock: every run gives
// the same frames.
//   node scripts/animate.mjs film [--draft] [--scene floor,office]   render scenes, then join them with the music
//   node scripts/animate.mjs still <scene> <seconds> <out.png>       one frame of a scene, to check it
//   node scripts/animate.mjs layers <scene> <seconds> <folder>      the same frame, one picture per layer
// A scene is a function of time that returns the whole frame as HTML (see scenes/kit.js). The app recordings are
// cut into frames first (cache/footage/), and each device shows the frame for that moment.
//   --draft   half size and a fast encode, into clips-draft/ and review-draft.mp4
//   --scene   render only these; the others keep the clip they already have
// A full build draws each scene as layers on a clear background (clips/<scene>-<layer>.mov): scene, device, close-ups,
// extras, steps and headline, over one background clip. Each layer's pictures are stored by what they show
// (cache/frames/), so a picture is drawn once however many frames hold it, and a change redraws only the layer it
// touches. It then stacks the layers into clips/<scene>.mp4, writes a review file for each soundtrack, and writes the
// Resolve timeline with a track for each layer. A draft draws everything together.
import { chromium } from 'playwright'
import { spawn, spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const at = (...p) => path.join(ROOT, ...p)
const W = 1920, H = 1080
const XML = 'book-club-paradise-marketing.fcpxml'
const args = process.argv.slice(2)
const DRAFT = args.includes('--draft')
const flag = name => (args.includes(name) ? args[args.indexOf(name) + 1] : null)
const timeline = JSON.parse(fs.readFileSync(at('timeline.json'), 'utf8'))
const FPS = timeline.fps, BAR = 240 / timeline.bpm

// Where each scene starts and ends, in frames. Cuts are rounded to the nearest frame of the beat.
let bars = 0
for (const s of timeline.scenes) {
  s.first = Math.round(bars * BAR * FPS)
  bars += s.bars
  s.frames = Math.round(bars * BAR * FPS) - s.first
  s.dur = s.frames / FPS
}
const TOTAL = Math.round(bars * BAR * FPS)

// Footage timed to the music. A stretch with `keys` ([seconds in the recording, beat of the scene, name]) becomes
// plain stretches whose speeds make each key land on its beat. `lead` is the speed before the first key; after the
// last key the recording carries on at the speed it had. Each scene also gets K: every named moment, in seconds.
const BEAT = 60 / timeline.bpm, r4 = v => Math.round(v * 1e4) / 1e4
function expand(seg) {
  if (!seg.keys) return [seg]
  const k = seg.keys.map(([rec, beat]) => [rec, beat * BEAT])
  const speed = i => (k[i + 1][0] - k[i][0]) / (k[i + 1][1] - k[i][1])
  const lead = seg.lead ?? (k.length > 1 ? speed(0) : 1), tail = k.length > 1 ? speed(k.length - 2) : lead
  const pts = [[seg.from, k[0][1] - (k[0][0] - seg.from) / lead], ...k, [seg.to, k.at(-1)[1] + (seg.to - k.at(-1)[0]) / tail]]
  return pts.slice(1).map((p, i) => ({ take: seg.take, from: pts[i][0], to: p[0], at: r4(pts[i][1]), dur: r4(p[1] - pts[i][1]) })).filter(x => x.dur > 0)
}
for (const s of timeline.scenes) {
  s.segs = Object.fromEntries(Object.entries(s.footage ?? {}).map(([name, segs]) => [name, segs.flatMap(expand)]))
  s.K = Object.fromEntries([...Object.entries(s.beats ?? {}), ...Object.values(s.footage ?? {}).flat().flatMap(seg => (seg.keys ?? []).map(([, beat, name]) => [name, beat]))].map(([name, beat]) => [name, r4(beat * BEAT)]))
}
const opts = (s, screens) => ({ dur: s.dur, screens, segs: s.segs, K: s.K })

function run(cmd, argv, opt = {}) {
  const r = spawnSync(cmd, argv, { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28, ...opt })
  if (r.status !== 0) throw new Error(`${cmd} failed:\n${String(r.stderr).slice(-2000)}`)
  return r
}

// ---------------------------------------------------------------- footage
const NATURAL = { phone: 414, tablet: 1032, slate: 1194, broad: 1376, desk: 1600 }   // a device's width in app points
// Cuts one stretch of a recording into frames at the film's frame rate, once. Returns the folder and frame count.
const usedFootage = new Set()
function footage(seg) {
  const take = path.resolve(ROOT, seg.take)
  const info = JSON.parse(fs.readFileSync(take.replace(/\.mp4$/, '.json'), 'utf8'))
  const width = Math.round(NATURAL[info.view] * (DRAFT ? 1 : info.view === 'phone' ? 2 : 1.5) / 2) * 2
  const n = Math.round(seg.dur * FPS)
  const key = crypto.createHash('sha1').update(JSON.stringify([seg.take, seg.from, seg.to, seg.dur, width, fs.statSync(take).mtimeMs])).digest('hex').slice(0, 12)
  const dir = at('cache', 'footage', key)
  usedFootage.add(key)
  if (!fs.existsSync(path.join(dir, 'done'))) {
    fs.mkdirSync(dir, { recursive: true })
    const slow = seg.dur / (seg.to - seg.from)
    run('ffmpeg', ['-v', 'error', '-y', '-ss', String(seg.from), '-t', String(seg.to - seg.from), '-i', take, '-vf', `setpts=PTS*${slow},fps=${FPS},scale=${width}:-2:flags=lanczos`,
      '-frames:v', String(n), '-q:v', DRAFT ? '4' : '2', path.join(dir, '%05d.jpg')])
    fs.writeFileSync(path.join(dir, 'done'), String(fs.readdirSync(dir).length))
  }
  return { dir, n: fs.readdirSync(dir).filter(f => f.endsWith('.jpg')).length }
}
// The picture each of a scene's devices shows at time t: the latest stretch that has started, held on its last frame.
function prepare(scene) {
  const out = {}
  for (const [name, segs] of Object.entries(scene.segs ?? {})) out[name] = segs.map(seg => ({ ...seg, ...footage(seg) }))
  return t => Object.fromEntries(Object.entries(out).map(([name, segs]) => {
    const seg = [...segs].reverse().find(s => t >= s.at) ?? segs[0]
    const i = Math.min(seg.n - 1, Math.max(0, Math.floor((t - seg.at) * FPS + 1e-6)))
    return [name, pathToFileURL(path.join(seg.dir, String(i + 1).padStart(5, '0') + '.jpg')).href]
  }))
}

// ---------------------------------------------------------------- the page
const font = (family, weight, file) => `@font-face{font-family:'${family}';font-weight:${weight};src:url('${pathToFileURL(at('fonts', file))}')}`
// The Guide's fonts (Guide/src/style.css): Schibsted Grotesk for headings, Atkinson Hyperlegible Next for everything else.
const FONTS = font('Schibsted Grotesk', '600 700', 'SchibstedGrotesk-700.woff2') + font('Atkinson Hyperlegible Next', '400 700', 'AtkinsonHyperlegibleNext-700.woff2')
const sources = () => ['kit.js', ...fs.readdirSync(at('scenes')).filter(f => f.endsWith('.js') && f !== 'kit.js').sort()]
// The layers a scene marks (scenes/kit.js); what it leaves unmarked is the scene layer.
const MARKED = ['device', 'closeups', 'extras', 'steps', 'headline'], TAGGED = MARKED.map(l => '.L-' + l).join(',')
async function open(scale) {
  // The backdrop never changes, so it is drawn once and stays put while the stage above it is redrawn.
  const page = `<!doctype html><meta charset="utf-8"><style>${FONTS} body{margin:0;overflow:hidden;position:relative;width:${W}px;height:${H}px}
body:not([data-layer=all]):not([data-layer=background]) #backdrop{visibility:hidden}
body[data-layer=background] #stage{visibility:hidden}
body[data-layer=scene] #stage :is(${TAGGED}), body[data-layer=scene] #stage :is(${TAGGED}) *{visibility:hidden}
${MARKED.map(l => `body[data-layer=${l}] #stage *{visibility:hidden} body[data-layer=${l}] #stage .L-${l}, body[data-layer=${l}] #stage .L-${l} *{visibility:visible}`).join('\n')}</style>
<div id="backdrop" style="position:absolute;inset:0"></div><div id="stage" style="position:absolute;inset:0;overflow:hidden"></div><script>const scenes = {}; const LOGO = ${JSON.stringify(pathToFileURL(at('assets', 'logo.png')).href)}; const PAGES = ${JSON.stringify([1, 2, 3].map(n => pathToFileURL(at('assets', 'pages', `handout-${n}.png`)).href))};
${sources().map(f => `// ---- ${f}\n` + fs.readFileSync(at('scenes', f), 'utf8')).join('\n')}
document.getElementById('backdrop').innerHTML = backdrop
window.seek = async (name, t, opt) => {
  uid = 0
  document.getElementById('stage').innerHTML = scenes[name](t, opt)
  await Promise.all([...document.images, ...document.querySelectorAll('image')].map(i => i.decode().catch(() => {})))
  return screens
}
// What each layer shows in the frame on the stage, as text: its own markup and the markup of what it sits inside.
// Two frames with the same text for a layer are the same picture.
window.prints = () => {
  const stage = document.getElementById('stage'), out = {}
  const bare = stage.cloneNode(true)
  bare.querySelectorAll(${JSON.stringify(TAGGED)}).forEach(e => e.remove())
  out.scene = bare.innerHTML
  for (const name of ${JSON.stringify(MARKED)}) out[name] = [...stage.querySelectorAll('.L-' + name)].map(e => {
    let chain = ''
    for (let p = e.parentElement; p !== stage; p = p.parentElement) chain = p.cloneNode(false).outerHTML + chain
    return chain + e.outerHTML
  }).join('|')
  return out
}</script>`
  const file = at('cache', `stage-${process.pid}.html`)
  fs.mkdirSync(at('cache'), { recursive: true })
  fs.writeFileSync(file, page)
  const browser = await chromium.launch()
  const tab = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: scale })
  const errors = []
  tab.on('pageerror', e => errors.push(String(e)))
  await tab.goto(pathToFileURL(file).href)
  await tab.evaluate(() => Promise.all([...document.fonts].map(f => f.load())))
  if (errors.length) throw new Error(errors.join('\n'))
  return { browser, tab, errors, close: async () => { await browser.close(); fs.unlinkSync(file) } }
}

const scene = name => timeline.scenes.find(s => s.name === name) ?? (() => { throw new Error(`No scene "${name}" in timeline.json`) })()

if (args[0] === 'still') {
  const s = scene(args[1]), t = Number(args[2])
  const stage = await open(1)
  await stage.tab.evaluate(() => { document.body.dataset.layer = 'all' })
  await stage.tab.evaluate(([n, time, o]) => window.seek(n, time, o), [s.name, t, opts(s, prepare(s)(t))])
  await stage.tab.screenshot({ path: path.resolve(args[3]) })
  await stage.close()
  if (stage.errors.length) throw new Error(stage.errors.join('\n'))
}

// One frame of a scene as its separate layers, to check them: <folder>/background.png, scene.png ... and all.png.
//   layers <scene> <seconds> <folder>
if (args[0] === 'layers') {
  const s = scene(args[1]), t = Number(args[2]), dir = path.resolve(args[3])
  fs.mkdirSync(dir, { recursive: true })
  const stage = await open(1)
  await stage.tab.evaluate(([n, time, o]) => window.seek(n, time, o), [s.name, t, opts(s, prepare(s)(t))])
  for (const l of ['all', 'background', 'scene', ...MARKED]) {
    await stage.tab.evaluate(name => { document.body.dataset.layer = name }, l)
    await stage.tab.screenshot({ path: path.join(dir, l + '.png'), omitBackground: l !== 'all' })
  }
  await stage.close()
  if (stage.errors.length) throw new Error(stage.errors.join('\n'))
}

// One piece of a scene on a clear background, for the editable timeline: a PNG, or a ProRes 4444 clip with alpha.
//   part <piece> <from> <to> <out.png|out.mov> [the scene whose footage it shows]
if (args[0] === 'part') {
  const [, name, from, to, out, of] = args, s = of ? scene(of) : null, shots = s ? prepare(s) : () => ({})
  const stage = await open(1)
  await stage.tab.evaluate(() => { document.body.dataset.layer = 'part' })
  const grab = async t => {
    await stage.tab.evaluate(([n, time, o]) => window.seek(n, time, o), [name, t, s ? opts(s, shots(t)) : { dur: 0, screens: {}, segs: {}, K: {} }])
    return stage.tab.screenshot({ type: 'png', omitBackground: true })
  }
  if (out.endsWith('.png')) fs.writeFileSync(path.resolve(out), await grab(Number(from)))
  else {
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-', '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-vendor', 'apl0', '-r', String(FPS), path.resolve(out)], { stdio: ['pipe', 'inherit', 'inherit'] })
    const done = new Promise((ok, fail) => ff.on('close', code => (code === 0 ? ok() : fail(new Error('ffmpeg failed')))))
    const n = Math.round((Number(to) - Number(from)) * FPS)
    for (let i = 0; i < n; i++) { const shot = await grab(Number(from) + i / FPS); if (!ff.stdin.write(shot)) await new Promise(r => ff.stdin.once('drain', r)) }
    ff.stdin.end(); await done
  }
  await stage.close()
  if (stage.errors.length) throw new Error(stage.errors.join('\n'))
  console.log(out)
}

// ---------------------------------------------------------------- the film
// The layers of a scene, bottom to top, above the background. `scene` is everything a scene does not mark.
const LAYERS = [['scene', 'scene'], ['device', 'device'], ['closeups', 'close-ups'], ['extras', 'extras'], ['steps', 'steps'], ['headline', 'headline']]
const sha = x => crypto.createHash('sha1').update(x).digest('hex')
const pipeTo = (argv, what) => {
  const ff = spawn('ffmpeg', argv, { stdio: ['pipe', 'inherit', 'inherit'] })
  const done = new Promise((ok, fail) => ff.on('close', code => (code === 0 ? ok() : fail(new Error(`ffmpeg failed on ${what}`)))))
  return { write: async data => { if (!ff.stdin.write(data)) await new Promise(r => ff.stdin.once('drain', r)) }, end: async () => { ff.stdin.end(); await done } }
}
// Both soundtracks go under one picture, which is copied, not encoded again.
function join(clips, names) {
  const list = at('cache', 'scenes.txt')
  fs.writeFileSync(list, timeline.scenes.map(s => `file '${path.join(clips, s.name + '.mp4').replaceAll('\\', '/')}'`).join('\n'))
  for (const [music, name] of names) {
    const wav = at('audio', `music-${music}.wav`)
    if (!fs.existsSync(wav)) throw new Error(`audio/music-${music}.wav is missing: run python scripts/music.py --song ${music}`)
    run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-i', wav, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', at(name)])
    console.log(`${name}: ${(TOTAL / FPS).toFixed(2)} s, ${music}`)
  }
}

if (args[0] === 'film' && DRAFT) {
  const only = flag('--scene')?.split(','), clips = at('clips-draft')
  fs.mkdirSync(clips, { recursive: true })
  const stage = await open(0.5)
  await stage.tab.evaluate(() => { document.body.dataset.layer = 'all' })
  for (const s of timeline.scenes) {
    const file = path.join(clips, s.name + '.mp4')
    if (only && !only.includes(s.name) && fs.existsSync(file)) { console.log(`${s.name}: kept`); continue }
    const began = Date.now(), shots = prepare(s)
    const ff = pipeTo(['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '22', '-r', String(FPS), file], s.name)
    for (let i = 0; i < s.frames; i++) {
      await stage.tab.evaluate(([n, time, o]) => window.seek(n, time, o), [s.name, i / FPS, opts(s, shots(i / FPS))])
      await ff.write(await stage.tab.screenshot({ type: 'jpeg', quality: 90 }))
      if (stage.errors.length) throw new Error(stage.errors.join('\n'))
    }
    await ff.end()
    console.log(`${s.name}: ${s.frames} frames in ${((Date.now() - began) / 1000).toFixed(0)} s`)
  }
  await stage.close()
  join(clips, [[timeline.music, 'review-draft.mp4']])
}

if (args[0] === 'film' && !DRAFT) {
  const only = flag('--scene')?.split(','), clips = at('clips'), store = at('cache', 'frames')
  fs.mkdirSync(clips, { recursive: true })
  const began = Date.now(), stage = await open(1)
  const kit = fs.readFileSync(at('scenes', 'kit.js'), 'utf8')
  const written = dir => fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /\.(mp4|png|woff2)$/.test(f)).map(f => [f, fs.statSync(path.join(dir, f)).mtimeMs]) : []
  // What a picture depends on besides its own markup: the logo, the PDF pages and the fonts.
  const salt = JSON.stringify([written(at('assets')), written(at('assets', 'pages')), written(at('fonts')), W, H])
  const frameFile = h => path.join(store, h.slice(0, 2), h + '.png')
  const ENCODE = ['-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-alpha_bits', '8', '-q:v', '9', '-vendor', 'apl0']
  const keep = new Set(), read = f => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null)
  let drawn = 0

  // The background never changes: one picture, and one clip as long as the film for the main track.
  const bg = path.join(clips, 'background.png'), bgClip = path.join(clips, 'background.mp4'), bgKey = sha(JSON.stringify([kit.match(/const backdrop = `[^`]*`/)?.[0], W, H, TOTAL]))
  if (read(bgClip + '.key') !== bgKey || !fs.existsSync(bg) || !fs.existsSync(bgClip)) {
    await stage.tab.evaluate(() => { document.body.dataset.layer = 'background'; document.getElementById('stage').innerHTML = '' })
    await stage.tab.screenshot({ path: bg })
    run('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-framerate', String(FPS), '-i', bg, '-frames:v', String(TOTAL), '-c:v', 'libx264', '-tune', 'stillimage', '-preset', 'slow', '-crf', '12', '-pix_fmt', 'yuv420p', '-r', String(FPS), bgClip])
    fs.writeFileSync(bgClip + '.key', bgKey)
    console.log('background: drawn')
  }
  keep.add('background.png').add('background.mp4')

  for (const s of timeline.scenes) {
    const shots = prepare(s), index = path.join(clips, s.name + '.json'), film = path.join(clips, s.name + '.mp4')
    const code = sources().map(f => fs.readFileSync(at('scenes', f), 'utf8')).find(c => c.includes(`scenes.${s.name} =`))
    const media = written(at('source'))
    // Quick way out: the scene, the kit, its footage and its length are as they were, and its clips are all there.
    const quick = sha(JSON.stringify([kit, code, s.footage ?? null, s.beats ?? null, s.frames, salt, media, ENCODE]))
    let was = JSON.parse(read(index) ?? 'null')
    const whole = w => w && fs.existsSync(film) && Object.keys(w.layers).every(l => fs.existsSync(path.join(clips, `${s.name}-${l}.mov`)))
    if (only ? !only.includes(s.name) && whole(was) : was?.quick === quick && whole(was)) console.log(`${s.name}: kept`)
    else {
      const t0 = Date.now(), lists = Object.fromEntries(LAYERS.map(([l]) => [l, []])), empty = Object.fromEntries(LAYERS.map(([l]) => [l, true]))
      let fresh = 0
      // Every frame: what each layer shows, as a fingerprint. A picture is only taken of one not seen before.
      for (let i = 0; i < s.frames; i++) {
        const t = i / FPS
        const prints = await stage.tab.evaluate(async ([n, time, o]) => { await window.seek(n, time, o); return window.prints() }, [s.name, t, opts(s, shots(t))])
        if (stage.errors.length) throw new Error(stage.errors.join('\n'))
        for (const [l] of LAYERS) {
          if (prints[l]) empty[l] = false
          const h = sha(l + '\n' + salt + '\n' + prints[l]), file = frameFile(h)
          lists[l].push(h)
          if (fs.existsSync(file)) continue
          await stage.tab.evaluate(name => { document.body.dataset.layer = name }, l)
          fs.mkdirSync(path.dirname(file), { recursive: true })
          const shot = await stage.tab.screenshot({ type: 'png', omitBackground: true })
          fs.writeFileSync(file + '.part', shot); fs.renameSync(file + '.part', file)
          fresh++
        }
      }
      drawn += fresh
      // Each layer's clip, from the stored pictures; a clip whose pictures are all as before is kept.
      const layers = {}, report = []
      for (const [l] of LAYERS) {
        const file = path.join(clips, `${s.name}-${l}.mov`)
        if (empty[l]) { fs.rmSync(file, { force: true }); continue }
        const key = sha(JSON.stringify([lists[l], ENCODE]))
        layers[l] = { key, frames: [...new Set(lists[l])] }
        if (was?.layers?.[l]?.key === key && fs.existsSync(file)) continue
        const ff = pipeTo(['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-', ...ENCODE, '-r', String(FPS), file], `${s.name} ${l}`)
        let last = null, bytes = null
        for (const h of lists[l]) { if (h !== last) { bytes = fs.readFileSync(frameFile(h)); last = h } await ff.write(bytes) }
        await ff.end()
        report.push(l)
      }
      // The scene as one picture, for the review film: the layers stacked on the background.
      const stackKey = sha(JSON.stringify([bgKey, Object.entries(layers).map(([l, v]) => [l, v.key])]))
      if (was?.stack !== stackKey || !fs.existsSync(film)) {
        const have = Object.keys(layers), chain = have.map((l, i) => `[${i ? 'v' + i : '0:v'}][${i + 1}:v]overlay=format=auto[v${i + 1}]`).join(';')
        run('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-framerate', String(FPS), '-i', bg, ...have.flatMap(l => ['-i', path.join(clips, `${s.name}-${l}.mov`)]),
          '-filter_complex', `${chain};[v${have.length}]format=yuv420p[v]`, '-map', '[v]', '-frames:v', String(s.frames), '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-r', String(FPS), film])
      }
      was = { quick, stack: stackKey, layers }
      fs.writeFileSync(index, JSON.stringify(was))
      console.log(`${s.name}: ${fresh} new pictures, redrew ${report.length ? report.join(', ') : 'nothing'}, ${((Date.now() - t0) / 1000).toFixed(0)} s`)
    }
    s.layers = Object.keys(was.layers)
    keep.add(s.name + '.mp4').add(s.name + '.json')
    for (const l of s.layers) keep.add(`${s.name}-${l}.mov`)
    s.pictures = Object.values(was.layers).flatMap(v => v.frames)
  }
  await stage.close()

  join(clips, [[timeline.music, 'review.mp4'], ...timeline.alternatives.map(m => [m, `review-${m}.mp4`])])

  // After a whole build, clear out what nothing uses any more: old clips, stored pictures and cut-up recordings.
  if (!only) {
    for (const f of fs.readdirSync(clips)) if (!keep.has(f) && !keep.has(f.replace(/\.key$/, ''))) fs.rmSync(path.join(clips, f), { recursive: true, force: true })
    const used = new Set(timeline.scenes.flatMap(s => s.pictures))
    for (const d of fs.existsSync(store) ? fs.readdirSync(store) : []) for (const f of fs.readdirSync(path.join(store, d))) if (!used.has(f.replace(/\.png$/, ''))) fs.rmSync(path.join(store, d, f), { force: true })
    for (const d of fs.readdirSync(at('cache', 'footage'))) if (!usedFootage.has(d)) fs.rmSync(at('cache', 'footage', d), { recursive: true, force: true })
  }

  // The Resolve timeline: the background on the main track with a marker for each scene, each scene's layers on the
  // tracks above it (one track per layer), and both soundtracks below.
  const T = f => `${f}/${FPS}s`, url = f => pathToFileURL(f).href, esc = x => x.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  const assets = [], asset = (file, extra) => { const id = `a${assets.length + 1}`; assets.push(`    <asset id="${id}" name="${path.basename(file)}" start="0s" duration="${extra.d}" ${extra.kind}><media-rep kind="original-media" src="${url(file)}"/></asset>`); return id }
  const video = (file, frames) => asset(file, { d: T(frames), kind: 'hasVideo="1" format="r0"' })
  const audio = m => asset(at('audio', `music-${m}.wav`), { d: T(TOTAL), kind: 'hasAudio="1" audioSources="1" audioChannels="2" audioRate="48000"' })
  const NAMES = { dub: 'dub house', promo: 'promo song' }
  const back = video(bgClip, TOTAL)
  const above = timeline.scenes.flatMap(s => LAYERS.map(([l, label], i) => s.layers.includes(l)
    ? `              <asset-clip ref="${video(path.join(clips, `${s.name}-${l}.mov`), s.frames)}" lane="${i + 1}" name="${esc(s.title)}: ${label}" offset="${T(s.first)}" start="0s" duration="${T(s.frames)}" format="r0" tcFormat="NDF"/>` : null).filter(Boolean))
  const music = [timeline.music, ...timeline.alternatives].map((m, i) => `              <asset-clip ref="${audio(m)}" lane="${-1 - i}" name="Music (${NAMES[m] ?? m})" offset="0s" start="0s" duration="${T(TOTAL)}" audioRole="music" tcFormat="NDF"${i ? ' enabled="0"' : ''}/>`)
  const markers = timeline.scenes.map(s => `              <marker start="${T(s.first)}" duration="${T(1)}" value="${esc(s.title)}"/>`)
  fs.writeFileSync(at(XML), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.9">
  <resources>
    <format id="r0" name="FFVideoFormat1920x1080p${FPS}" frameDuration="1/${FPS}s" width="${W}" height="${H}"/>
${assets.join('\n')}
  </resources>
  <library>
    <event name="Book Club Paradise">
      <project name="${esc(timeline.name)}">
        <sequence format="r0" duration="${T(TOTAL)}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
          <spine>
            <asset-clip ref="${back}" name="Background" offset="0s" start="0s" duration="${T(TOTAL)}" format="r0" tcFormat="NDF">
${above.join('\n')}
${music.join('\n')}
${markers.join('\n')}
            </asset-clip>
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>
`)
  console.log(`${XML}: ${timeline.scenes.length} scenes, ${above.length} layer clips, ${assets.length} media files`)
  console.log(`${drawn} new pictures, ${((Date.now() - began) / 1000).toFixed(0)} s in all`)
}
