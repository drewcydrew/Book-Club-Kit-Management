"""Checks the built timeline.   python check.py

The FCPXML parses; every reference and media file exists; the storyline has no gaps or overlaps and adds up; every cut is
on the beat; every clip has the frames it uses; and the soundtrack and review.mp4 match the timeline's length and levels.
"""
import json, pathlib, re, subprocess, sys
import urllib.parse, urllib.request
import xml.etree.ElementTree as ET
from fractions import Fraction

ROOT = pathlib.Path(__file__).resolve().parent.parent
timeline = json.loads((ROOT / 'timeline.json').read_text(encoding='utf-8'))
FPS, BEAT = timeline['fps'], timeline['beat']
problems = []
def expect(ok, message):
    if not ok: problems.append(message)
frames = lambda value: Fraction(value.rstrip('s')) * FPS

tree = ET.parse(ROOT / 'book-club-paradise-story.fcpxml')
assets = {a.get('id'): a for a in tree.iter('asset')}
ids = {e.get('id') for e in tree.find('resources')}
lengths = {}
for a in assets.values():
    file = pathlib.Path(urllib.request.url2pathname(urllib.parse.urlparse(a.find('media-rep').get('src')).path))
    expect(file.is_file(), f'missing media: {file}')
    if file.suffix in ('.mp4', '.mov') and file.is_file():
        n = int(subprocess.run(['ffprobe', '-v', 'error', '-count_packets', '-select_streams', 'v', '-show_entries', 'stream=nb_read_packets',
                                '-of', 'csv=p=0', str(file)], capture_output=True, text=True).stdout.strip().rstrip(','))
        expect(n == frames(a.get('duration')), f'{file.name} has {n} frames, the timeline says {frames(a.get("duration"))}')
        lengths[a.get('id')] = n
for e in tree.iter():
    if e.tag != 'text-style' and e.get('ref'): expect(e.get('ref') in ids, f'unknown ref {e.get("ref")}')
styles = {e.get('id') for e in tree.iter('text-style-def')}
for e in tree.iter('text-style'):
    if e.get('ref'): expect(e.get('ref') in styles, f'unknown text style {e.get("ref")}')

position = 0
spine = tree.find('.//spine')
for e in spine:
    if e.tag == 'transition': continue
    expect(frames(e.get('offset')) == position, f'{e.get("name")} starts at {frames(e.get("offset"))}, expected {position}')
    expect(position % BEAT == 0, f'{e.get("name")} at frame {position} is off the beat')
    length = frames(e.get('duration'))
    if e.get('ref') in lengths: expect(frames(e.get('start')) + length <= lengths[e.get('ref')], f'{e.get("name")} runs past its clip')
    for child in e:
        if child.get('lane') and child.get('ref') in lengths: expect(frames(child.get('duration')) <= lengths[child.get('ref')], f'{child.get("name")} runs past its media')
    position += length
bars = sum(s['bars'] for s in timeline['sections'])
expect(position == bars * 4 * BEAT == frames(tree.find('.//sequence').get('duration')), f'timeline is {position} frames for {bars} bars')

review = ROOT / 'review.mp4'
if review.is_file():
    seconds = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(review)], capture_output=True, text=True).stdout)
    expect(abs(seconds - position / FPS) < .1, f'review.mp4 is {seconds} s')
    log = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', str(review), '-af', 'ebur128=peak=true', '-vn', '-f', 'null', '-'], capture_output=True, text=True).stderr
    summary = log[log.rindex('Summary'):]
    loudness, peak = (float(re.search(p, summary).group(1)) for p in (r'I:\s+(-?[\d.]+)', r'Peak:\s+(-?[\d.]+)'))
    expect(-15.5 <= loudness <= -12.5, f'loudness {loudness} LUFS')
    expect(peak <= -1, f'true peak {peak} dBFS')
    print(f'sound: {loudness} LUFS, true peak {peak} dBFS')
print(f'{position} frames, {float(position / FPS):.2f} s, {len(assets)} media files, {sum(e.tag != "transition" for e in spine)} items')
print('\n'.join(problems) or 'all checks passed')
sys.exit(bool(problems))
