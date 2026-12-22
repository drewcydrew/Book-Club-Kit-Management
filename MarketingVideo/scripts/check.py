"""Checks the finished build: the Resolve timeline, its media, the soundtracks and the review files.

    python scripts/check.py [--isolation]

--isolation also confirms that the projects this one reads (PromotionalVideo and PromotionalVideo-story here, and
the Collection Paradise marketing video's sources) have the same files, sizes and dates as when this project
started (checks/before-*.sha1). It needs Git Bash, for find and sha1sum.
"""
import json, pathlib, re, subprocess, sys, urllib.parse
import xml.etree.ElementTree as ET
from fractions import Fraction

ROOT = pathlib.Path(__file__).resolve().parent.parent
timeline = json.loads((ROOT / 'timeline.json').read_text(encoding='utf-8'))
FPS = timeline['fps']
problems = []
def bad(text): problems.append(text); print('  PROBLEM:', text)

def seconds(text): return Fraction(text.rstrip('s')) if text else Fraction(0)
def probe(path, entry):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', entry, '-of', 'csv=p=0', str(path)], capture_output=True, text=True)
    return r.stdout.strip()

# The film's length: scene lengths in bars, each cut rounded to a frame.
bar = Fraction(240, timeline['bpm'])
total = round(sum(s['bars'] for s in timeline['scenes']) * bar * FPS)
print(f'Film: {len(timeline["scenes"])} scenes, {total} frames, {total / FPS:.2f} s')
if not 90 <= total / FPS <= 120: bad(f'the film is {total / FPS:.2f} s, outside 90 to 120 s')

# The beat: every keyed action (a tap in a recording, or a timed moment of the animation) lands on a beat of the
# music, to within a frame, and no recording is sped up or slowed down by more than it can take.
BEAT = Fraction(60, timeline['bpm'])
print('Keyed actions (scene, name, beat, seconds into the film):')
start = Fraction(0)
for s in timeline['scenes']:
    length = s['bars'] * bar
    keys = [(name, beat, None) for name, beat in s.get('beats', {}).items()]
    for screen, segs in s.get('footage', {}).items():
        for seg in segs:
            k = seg.get('keys')
            if not k:
                speed = (seg['to'] - seg['from']) / seg['dur']
                if seg['to'] - seg['from'] > 0.11 and not 0.25 <= speed <= 2: bad(f'{s["name"]}/{screen}: {seg["take"]} plays at {speed:.2f} times its speed')
                continue
            keys += [(name, beat, rec) for rec, beat, name in k]
            if any(not seg['from'] <= rec <= seg['to'] for rec, _, _ in k): bad(f'{s["name"]}/{screen}: a key is outside {seg["from"]} to {seg["to"]} s of {seg["take"]}')
            for (r0, b0, n0), (r1, b1, n1) in zip(k, k[1:]):
                if r1 <= r0 or b1 <= b0: bad(f'{s["name"]}/{screen}: keys {n0} and {n1} are out of order'); continue
                speed = (r1 - r0) / float((b1 - b0) * BEAT)
                if not 0.25 <= speed <= 2: bad(f'{s["name"]}/{screen}: between {n0} and {n1} the recording plays at {speed:.2f} times its speed')
    names = [n for n, _, _ in keys]
    if len(set(names)) != len(names): bad(f'{s["name"]}: two keyed actions share a name')
    for name, beat, rec in sorted(keys, key=lambda x: x[1]):
        at = Fraction(beat).limit_denominator(1000) * BEAT
        off = abs(at / BEAT - round(at / BEAT)) * BEAT * FPS            # frames away from the nearest beat
        print(f'  {s["name"]:10} {name:13} beat {beat:<5} {float(start + at):6.2f} s' + (f'   (recording {rec} s)' if rec is not None else ''))
        if off > 1: bad(f'{s["name"]}: {name} is {float(off):.1f} frames off the beat')
        if not 0 <= at <= length: bad(f'{s["name"]}: {name} is outside the scene')
    start += length

# The timeline: every file exists and is as long as the timeline says; the main track runs the whole film.
xml = ET.parse(ROOT / 'book-club-paradise-marketing.fcpxml').getroot()
assets = {}
for a in xml.iter('asset'):
    src = urllib.parse.unquote(a.find('media-rep').get('src'))
    path = pathlib.Path(re.sub(r'^file:///', '', src))
    assets[a.get('id')] = path
    if not path.exists(): bad(f'missing media: {path}'); continue
    real, said = float(probe(path, 'format=duration')), float(seconds(a.get('duration')))
    if abs(real - said) > 1.5 / FPS: bad(f'{path.name} is {real:.3f} s but the timeline says {said:.3f} s')
print(f'Timeline: {len(assets)} media files')
spine = xml.find('.//spine')
at = Fraction(0)
for clip in spine:
    if seconds(clip.get('offset')) != at: bad(f'"{clip.get("name")}" starts at {float(seconds(clip.get("offset"))):.2f} s, expected {float(at):.2f} s')
    at += seconds(clip.get('duration'))
if at != Fraction(total, FPS): bad(f'the main track is {float(at):.2f} s, not {total / FPS:.2f} s')
# The background runs the whole film on the main track; above it each scene has its layers, one track per layer,
# each starting where the scene starts and lasting as long as the scene; and each scene has a marker.
LANES = {1: 'scene', 2: 'device', 3: 'close-ups', 4: 'extras', 5: 'steps', 6: 'headline'}
back = spine[0]
starts, first, bars = {}, 0, 0
for s in timeline['scenes']:
    bars += s['bars']
    nxt = round(bars * 240 / timeline['bpm'] * FPS)
    starts[s['title']] = (Fraction(first, FPS), Fraction(nxt - first, FPS))
    first = nxt
layers = [c for c in back.findall('asset-clip') if c.get('audioRole') != 'music']
print(f'Layer clips: {len(layers)} on {len({c.get("lane") for c in layers})} tracks')
seen = {}
for c in layers:
    title, _, label = c.get('name').partition(': ')
    if title not in starts: bad(f'"{c.get("name")}" belongs to no scene'); continue
    if LANES.get(int(c.get('lane'))) != label: bad(f'"{c.get("name")}" is on track {c.get("lane")}')
    if (seconds(c.get('offset')), seconds(c.get('duration'))) != starts[title]: bad(f'"{c.get("name")}" does not sit on its scene')
    seen.setdefault(title, set()).add(label)
for title in starts:
    for need in ('scene', 'headline'):
        if need not in seen.get(title, set()): bad(f'"{title}" has no {need} layer')
marks = [m.get('value') for m in back.findall('marker')]
if marks != list(starts): bad(f'markers are {marks}, expected one for each scene')
music = [c for c in spine.iter('asset-clip') if c.get('audioRole') == 'music']
on = [c.get('name') for c in music if c.get('enabled') != '0']
print(f'Music tracks: {", ".join(c.get("name") + ("" if c.get("enabled") != "0" else " (muted)") for c in music)}')
if len(music) != 1 + len(timeline['alternatives']): bad(f'expected {1 + len(timeline["alternatives"])} music tracks, found {len(music)}')
if len(on) != 1: bad(f'exactly one music track should be on, found {len(on)}')

# The soundtracks: exact length, sensible loudness, no clipping.
for name in [timeline['music'], *timeline['alternatives']]:
    wav = ROOT / 'audio' / f'music-{name}.wav'
    length = float(probe(wav, 'format=duration'))
    log = subprocess.run(['ffmpeg', '-nostats', '-i', str(wav), '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True, errors='replace').stderr
    lufs, peak = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', log)[-1]), float(re.findall(r'Peak:\s+(-?[\d.]+) dBFS', log)[-1])
    print(f'{wav.name}: {length:.3f} s, {lufs:.1f} LUFS, peak {peak:.1f} dBFS')
    if abs(length - total / FPS) > 0.5 / FPS: bad(f'{wav.name} is {length:.3f} s, not {total / FPS:.3f} s')
    if not -16 <= lufs <= -13: bad(f'{wav.name} is {lufs:.1f} LUFS, outside -16 to -13')
    if peak > -0.5: bad(f'{wav.name} peaks at {peak:.1f} dBFS')

# The review files: right length, with picture and sound.
for name in ['review.mp4', *[f'review-{m}.mp4' for m in timeline['alternatives']]]:
    f = ROOT / name
    if not f.exists(): bad(f'{name} is missing'); continue
    length, streams = float(probe(f, 'format=duration')), probe(f, 'stream=codec_type').split()
    print(f'{name}: {length:.2f} s, {"+".join(streams)}')
    if abs(length - total / FPS) > 0.1: bad(f'{name} is {length:.2f} s, not {total / FPS:.2f} s')
    if sorted(streams) != ['audio', 'video']: bad(f'{name} should have one video and one audio stream')

# Nothing in the film is a stand-in any more.
standins = [f'{s["name"]}/{k}' for s in timeline['scenes'] for k, segs in s.get('footage', {}).items() if any(x.get('standIn') for x in segs)]
if standins: bad('stand-in footage: ' + ', '.join(standins))

if '--isolation' in sys.argv:
    HERE = 'find {0} -type f -not -path "*/node_modules/*" -printf "%s %T@ %p\\n" | sort | sha1sum'
    WATCHED = [('PromotionalVideo', ROOT.parent, HERE.format('PromotionalVideo')), ('PromotionalVideo-story', ROOT.parent, HERE.format('PromotionalVideo-story')),
               ('sister', pathlib.Path('C:/CollectionParadise'), 'find MarketingVideo/scenes MarketingVideo/scripts MarketingVideo/source MarketingVideo/fonts MarketingVideo/timeline.json -type f -printf "%s %T@ %p\\n" | sort | sha1sum')]
    # Windows starts its own WSL bash for a bare 'bash'; the one on PATH is Git Bash.
    import shutil
    GIT_BASH = shutil.which('bash') or 'bash'
    for name, where, command in WATCHED:
        now = subprocess.run([GIT_BASH, '-c', command], cwd=where, capture_output=True, text=True).stdout.split()[0]
        was = (ROOT / 'checks' / f'before-{name}.sha1').read_text().split()[0]
        print(f'{name}: {"unchanged" if now == was else "CHANGED"}')
        if now != was: bad(f'{name} has changed since this project started')

print('\nAll checks passed.' if not problems else f'\n{len(problems)} problem(s).')
sys.exit(1 if problems else 0)
