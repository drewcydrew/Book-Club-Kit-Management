// Draws the film from the scenes in scenes/ and the list in timeline.json, with a fixed clock: every run gives
// the same frames.
//   node scripts/animate.mjs film [--draft] [--scene floor,office]   render scenes, then join them with the music
//   node scripts/animate.mjs still <scene> <seconds> <out.png>       one frame of a scene, to check it
// A scene is a function of time that returns the whole frame as HTML (see scenes/kit.js). The app recordings are
// cut into frames first (cache/footage/), and each device shows the frame for that moment.
//   --draft   half size and a fast encode, into clips-draft/ and review-draft.mp4
//   --scene   render only these; the others keep the clip they already have
// A full build draws each scene twice: the picture (clips/<scene>.mp4) and its words on a clear background
// (clips/<scene>-words.mov), so headlines sit on their own track in Resolve. It then writes the Resolve timeline
// and a review file for each soundtrack. A draft draws both together.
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
function footage(seg) {
  const take = path.resolve(ROOT, seg.take)
  const info = JSON.parse(fs.readFileSync(take.replace(/\.mp4$/, '.json'), 'utf8'))
  const width = Math.round(NATURAL[info.view] * (DRAFT ? 1 : info.view === 'phone' ? 2 : 1.5) / 2) * 2
  const n = Math.round(seg.dur * FPS)
  const key = crypto.createHash('sha1').update(JSON.stringify([seg.take, seg.from, seg.to, seg.dur, width, fs.statSync(take).mtimeMs])).digest('hex').slice(0, 12)
  const dir = at('cache', 'footage', key)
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
async function open(scale) {
  // The backdrop never changes, so it is drawn once and stays put while the stage above it is redrawn.
  const page = `<!doctype html><meta charset="utf-8"><style>${FONTS} body{margin:0;overflow:hidden;position:relative;width:${W}px;height:${H}px}
body[data-layer=picture] .words{visibility:hidden}
body[data-layer=part] #backdrop{visibility:hidden}
body[data-layer=words] #backdrop, body[data-layer=words] #stage *{visibility:hidden}
body[data-layer=words] #stage .words, body[data-layer=words] #stage .words *{visibility:visible}</style>
<div id="backdrop" style="position:absolute;inset:0"></div><div id="stage" style="position:absolute;inset:0;overflow:hidden"></div><script>const scenes = {}; const LOGO = ${JSON.stringify(pathToFileURL(at('assets', 'logo.png')).href)}; const PAGES = ${JSON.stringify([1, 2, 3].map(n => pathToFileURL(at('assets', 'pages', `handout-${n}.png`)).href))};
${sources().map(f => `// ---- ${f}\n` + fs.readFileSync(at('scenes', f), 'utf8')).join('\n')}
document.getElementById('backdrop').innerHTML = backdrop
window.seek = async (name, t, opt) => {
  uid = 0
  document.getElementById('stage').innerHTML = scenes[name](t, opt)
  await Promise.all([...document.images, ...document.querySelectorAll('image')].map(i => i.decode().catch(() => {})))
  return screens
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

if (args[0] === 'film') {
  const only = flag('--scene')?.split(',')
  const clips = at(DRAFT ? 'clips-draft' : 'clips')
  fs.mkdirSync(clips, { recursive: true })
  const stage = await open(DRAFT ? 0.5 : 1)
  // A clip is reused when the scene, the kit, its footage and its length are all as they were. The recordings, the
  // logo and the PDF pages count by the time they were last written, so a new logo or a new recording redraws it.
  const kit = fs.readFileSync(at('scenes', 'kit.js'), 'utf8')
  const written = dir => fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /\.(mp4|png)$/.test(f)).map(f => [f, fs.statSync(path.join(dir, f)).mtimeMs]) : []
  const media = [...written(at('source')), ...written(at('assets')), ...written(at('assets', 'pages'))]
  const LAYERS = DRAFT ? [['all', '.mp4']] : [['picture', '.mp4'], ['words', '-words.mov']]
  for (const s of timeline.scenes) for (const [layer, ending] of LAYERS) {
    const file = path.join(clips, s.name + ending)
    const code = sources().map(f => fs.readFileSync(at('scenes', f), 'utf8')).find(c => c.includes(`scenes.${s.name} =`))
    const key = crypto.createHash('sha1').update(JSON.stringify([kit, code, s.footage ?? null, s.beats ?? null, s.frames, DRAFT, layer, media])).digest('hex')
    const stamp = file + '.key'
    if (only ? !only.includes(s.name) && fs.existsSync(file) : fs.existsSync(file) && fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === key) { console.log(`${s.name}${ending}: kept`); continue }
    const began = Date.now(), words = layer === 'words', shots = words ? () => ({}) : prepare(s)
    await stage.tab.evaluate(l => { document.body.dataset.layer = l }, layer)
    const encode = words ? ['-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-vendor', 'apl0']
      : ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', DRAFT ? 'veryfast' : 'slow', '-crf', DRAFT ? '22' : '14']
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', words ? 'png' : 'mjpeg', '-i', '-', ...encode, '-r', String(FPS), file], { stdio: ['pipe', 'inherit', 'inherit'] })
    const done = new Promise((ok, fail) => ff.on('close', code => (code === 0 ? ok() : fail(new Error(`ffmpeg failed on ${s.name}`)))))
    for (let i = 0; i < s.frames; i++) {
      const t = i / FPS
      await stage.tab.evaluate(([n, time, o]) => window.seek(n, time, o), [s.name, t, opts(s, shots(t))])
      const shot = await stage.tab.screenshot(words ? { type: 'png', omitBackground: true } : { type: 'jpeg', quality: DRAFT ? 90 : 100 })
      if (!ff.stdin.write(shot)) await new Promise(r => ff.stdin.once('drain', r))
      if (stage.errors.length) throw new Error(stage.errors.join('\n'))
    }
    ff.stdin.end()
    await done
    fs.writeFileSync(stamp, key)
    console.log(`${s.name}${ending}: ${s.frames} frames in ${((Date.now() - began) / 1000).toFixed(0)} s`)
  }
  await stage.close()

  // Join the scenes and lay the music under them.
  const list = (name, ending) => { const f = at('cache', name); fs.writeFileSync(f, timeline.scenes.map(s => `file '${path.join(clips, s.name + ending).replaceAll('\\', '/')}'`).join('\n')); return f }
  const TRACKS = [[timeline.music, DRAFT ? 'review-draft.mp4' : 'review.mp4'], ...(DRAFT ? [] : timeline.alternatives.map(m => [m, `review-${m}.mp4`]))]
  for (const [music, name] of TRACKS) {
    const wav = at('audio', `music-${music}.wav`)
    if (!fs.existsSync(wav)) throw new Error(`audio/music-${music}.wav is missing: run python scripts/music.py --song ${music}`)
    const picture = ['-f', 'concat', '-safe', '0', '-i', list('scenes.txt', '.mp4')], sound = ['-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart']
    if (DRAFT) run('ffmpeg', ['-v', 'error', '-y', ...picture, '-i', wav, '-c:v', 'copy', ...sound, at(name)])
    else run('ffmpeg', ['-v', 'error', '-y', ...picture, '-f', 'concat', '-safe', '0', '-i', list('words.txt', '-words.mov'), '-i', wav, '-filter_complex', '[0:v][1:v]overlay=format=auto,format=yuv420p[v]',
      '-map', '[v]', '-map', '2:a', '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-r', String(FPS), ...sound, at(name)])
    console.log(`${name}: ${(TOTAL / FPS).toFixed(2)} s, ${music}`)
  }

  // The Resolve timeline: scenes on the main track with a marker each, their words above, both soundtracks below.
  if (!DRAFT) {
    const T = f => `${f}/${FPS}s`, url = f => pathToFileURL(f).href, esc = x => x.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
    const assets = [], asset = (file, extra) => { const id = `a${assets.length + 1}`; assets.push(`    <asset id="${id}" name="${path.basename(file)}" start="0s" duration="${extra.d}" ${extra.kind}><media-rep kind="original-media" src="${url(file)}"/></asset>`); return id }
    const video = f => asset(f.file, { d: T(f.frames), kind: 'hasVideo="1" format="r0"' })
    const audio = m => asset(at('audio', `music-${m}.wav`), { d: T(TOTAL), kind: 'hasAudio="1" audioSources="1" audioChannels="2" audioRate="48000"' })
    const NAMES = { dub: 'dub house', promo: 'promo song' }
    const music = [timeline.music, ...timeline.alternatives].map((m, i) => `              <asset-clip ref="${audio(m)}" lane="${-1 - i}" name="Music (${NAMES[m] ?? m})" offset="0s" start="0s" duration="${T(TOTAL)}" audioRole="music" tcFormat="NDF"${i ? ' enabled="0"' : ''}/>`)
    const spine = timeline.scenes.map((s, i) => `            <asset-clip ref="${video({ file: path.join(clips, s.name + '.mp4'), frames: s.frames })}" name="${esc(s.title)}" offset="${T(s.first)}" start="0s" duration="${T(s.frames)}" format="r0" tcFormat="NDF">
              <asset-clip ref="${video({ file: path.join(clips, s.name + '-words.mov'), frames: s.frames })}" lane="1" name="${esc(s.title)} (words)" offset="0s" start="0s" duration="${T(s.frames)}" format="r0" tcFormat="NDF"/>
${i ? '' : music.join('\n') + '\n'}              <marker start="0s" duration="${T(1)}" value="${esc(s.title)}"/>
            </asset-clip>`)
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
${spine.join('\n')}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>
`)
    console.log(`${XML}: ${timeline.scenes.length} scenes, ${assets.length} media files`)
  }
}
