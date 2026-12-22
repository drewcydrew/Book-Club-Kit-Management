# Checks that a scene's layers, stacked, give the same picture as drawing the frame in one go.
#   python scripts/layers_check.py <folder for the pictures> [scene:seconds ...]
# With no frames named it samples every scene: its start and end (where scenes change over) and evenly between.
import json, pathlib, subprocess, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
tl = json.loads((ROOT / 'timeline.json').read_text(encoding='utf8'))
frames = [a.split(':') for a in sys.argv[2:]]
if not frames:
    for s in tl['scenes']:
        dur = s['bars'] * 240 / tl['bpm']
        frames += [(s['name'], f'{t:.2f}') for t in [0.12, 0.3, 0.6, *[dur * k / 8 for k in range(1, 8)], dur - 0.4, dur - 0.16]]
ORDER = ['background', 'scene', 'device', 'closeups', 'extras', 'steps', 'headline']
worst = 0
for name, t in frames:
    d = out / f'{name}-{t}'
    subprocess.run(['node', str(ROOT / 'scripts' / 'animate.mjs'), 'layers', name, t, str(d)], check=True)
    cmd = ['magick', str(d / 'background.png')]
    for l in ORDER[1:]: cmd += [str(d / f'{l}.png'), '-composite']
    subprocess.run(cmd + [str(d / 'stacked.png')], check=True)
    r = subprocess.run(['magick', 'compare', '-metric', 'AE', '-fuzz', '2%', str(d / 'all.png'), str(d / 'stacked.png'), str(d / 'diff.png')], capture_output=True, text=True)
    px = float(r.stderr.split()[0]); worst = max(worst, px)
    print(f'{name} {t}: {px:.0f} pixels differ' + ('' if px < 50 else '   <-- look at ' + str(d / 'diff.png')))
print(f'\n{len(frames)} frames, worst {worst:.0f} pixels of {1920 * 1080}')
