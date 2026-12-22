"""Arranges the song's stems (125 BPM, 188 bars) to the film: 54 bars, 103.68 seconds.

    python scripts/music.py [--song promo|dub] [--stems DIR] [--out PATH] [--table]

--song promo (the default) is the Book Club promo song (PromotionalVideo/stems), into audio/music-promo.wav.
--song dub is its dub house remix (C:/CollectionParadise/NewStems), arranged the same way, into audio/music-dub.wav.
Both sets of stems are only read.

The music is built from the separate stems, so its energy follows the film (see ARRANGEMENT below):
  Spreadsheet bars 1-4    two bars of chords, pad and break beat, muffled and quiet; then the filter opens,
                          riff, clap and hats arrive and a swell leads into the cut
  Define      bars 5-12   kick, bass, chords, without the tune. Hats join half way
  Gather      bars 13-20  the tune (riff) comes in; clap from the third bar
  Generate    bars 21-42  compare (21-25): held back, no riff or clap. The Generate panel (26-29): everything, then
                          the kick and bass stop for two bars and a swell rises. The drop (30-34): everything, with
                          the break beat, and a crash on Confirm as the year fills; it carries on as a meeting is changed. The warning (35-37): the kick, clap
                          and bass drop out while the warning is read; a swell brings everything back as the free
                          copy is saved and the kit is collected (38-42)
  Publish     bars 43-50  the peak: everything, with the break beat and the pad lifted. A crash on Publish
  Close       bars 51-54  drums stop; chords, riff and pad ring out
The bass and riff repeat every 8 bars of the song, so every section starts at the start of that phrase.
Joins sit 15 ms before the bar line so each downbeat keeps its attack. No sound is added that is not in the
stems: the swell and the crash are both from the cymbal stem.
"""
import argparse, pathlib, re, subprocess, sys
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
SR = 48000
BAR = SR * 240 // 125               # 92160 samples: one bar at 125 BPM
BEAT = BAR // 4
START = int(0.050 * SR)             # the files start 50 ms before bar 1: measured at the first kick of bar 65
PRE, FADE = int(0.015 * SR), int(0.010 * SR)
BARS = 54
TARGET, PEAK = -14.0, 0.89          # loudness in LUFS, and the highest sample allowed

# The stems, by the number in their file name (measured: where each one's sound sits).
# Each song: its folder, the stem numbers for the ten parts below, and stems that are mixed into another part.
SONGS = {
    'dub': ('C:/CollectionParadise/NewStems/dub house soundtrack', (1, 2, 3, 5, 6, 7, 8, 9, 10, 11), {}),
    'promo': ('C:/Book-Club-Kit-Management/PromotionalVideo/stems', (2, 3, 4, 5, 7, 8, 9, 10, 11, 12), {6: 5}),   # a second hi-hat stem
}
SONG = sys.argv[sys.argv.index('--song') + 1] if '--song' in sys.argv else 'promo'
FOLDER, NUMBERS, MERGE = SONGS[SONG]
KICK, CHORDS, CLAP, HATS, PERC, BREAK, CYMBAL, BASS, RIFF, PAD = NUMBERS
DRUMS, MUSIC = [KICK, CLAP, HATS, PERC], [BASS, RIFF, CHORDS]

# [film bars, first song bar, stems, gain]: each film bar plays that stem from the matching song bar.
ARRANGEMENT = [
    (range(1, 3), 61, [CHORDS, BREAK], 0.8), (range(1, 3), 109, [PAD], 0.8),                          # Spreadsheet: the pile-up
    (range(3, 5), 63, [CHORDS, BREAK, RIFF], 1), (range(3, 5), 111, [PAD], 0.8),                      #   the fold: the build
    (range(3, 4), 63, [CLAP, HATS], 0.6), (range(4, 5), 64, [CLAP, HATS], 1),
    (range(5, 13), 65, [KICK, BASS, CHORDS, PERC], 1), (range(9, 13), 69, [HATS], 0.8),               # Define: the groove, without the tune
    (range(13, 21), 65, [KICK, BASS, RIFF, CHORDS, PERC, HATS], 1), (range(15, 21), 67, [CLAP], 1),   # Gather: the tune comes in
    (range(21, 26), 73, [KICK, BASS, CHORDS, PERC, HATS, PAD], 1),                                    # Generate, part 1 (compare): held back
    (range(26, 28), 77, [*DRUMS, *MUSIC, PAD], 1),                                                    #   the Generate panel
    (range(28, 30), 79, [CLAP, HATS, PERC, RIFF, CHORDS, PAD], 1),                                    #   two bars without kick or bass: the build
    (range(30, 35), 97, [*DRUMS, *MUSIC, BREAK, PAD], 1),                                             #   part 2: the drop, as the year fills
    (range(35, 38), 81, [CHORDS, HATS, PERC, PAD], 1), (range(35, 38), 100, [BREAK], 1),              #   part 3 (a change, and the warning): the dip
    (range(38, 43), 86, [*DRUMS, *MUSIC, PAD], 1),                                                    #   the free copy, and the counter
    (range(43, 51), 97, [*DRUMS, *MUSIC, BREAK], 1), (range(43, 51), 91, [PAD], 1.3),                 # Publish: the peak
    (range(51, 55), 113, [CHORDS, RIFF, PAD], 1),                                                     # Close
]
# Short gaps: [stems, from beat, to beat], counted in beats from the start of the film (bar n starts at 4(n-1)).
GAPS = [
    ([BREAK, CLAP, HATS, RIFF], 15, 16),        # the last beat before Define
    ([KICK, BASS, HATS], 47, 48),               # before Gather
    ([CLAP, HATS, RIFF], 115, 116),             # before the drop
    ([BREAK, HATS], 147, 148),                  # before the free copy is saved
    ([KICK, BASS, RIFF, CLAP], 167, 168),       # before Publish
    ([KICK, BASS, RIFF, CLAP], 187, 188),       # before the pages come out
]
# The cymbal stem's swell (song bars 62-64, ending on the downbeat of 65) and crash (song bar 157).
SWELLS = [(16, 1.3), (116, 1.6), (148, 1.5), (188, 1.3)]         # [the beat it ends on, gain]: Define, the drop, the fix, the pages
CRASHES = [(16, 1.2), (48, 1.0), (116, 1.5), (132, 1.3), (148, 1.5), (168, 1.5), (172, 1.2), (188, 1.3), (200, 1.3)]
# The opening is muffled: a low-pass filter whose cutoff (Hz) moves between these [beat, cutoff] points.
FILTER = [(0, 650), (8, 1000), (16, 19000)]

def ffmpeg(args, data=None):
    r = subprocess.run(['ffmpeg', '-v', 'error', *([] if data is not None else ['-nostdin']), *args], input=data, capture_output=True)
    if r.returncode: raise SystemExit(r.stderr.decode(errors='replace')[-2000:])
    return r


def lowpass(x, points):
    """Two one-pole low-pass filters in a row, with a cutoff that moves (evenly in pitch) between the points."""
    n = points[-1][0] * BEAT
    beats = np.arange(n) / BEAT
    cut = np.exp(np.interp(beats, [p[0] for p in points], [np.log(p[1]) for p in points]))
    a = (1 - np.exp(-2 * np.pi * cut / SR)).tolist()
    out = x.copy()
    for ch in range(2):
        v = x[:n, ch].astype(np.float64).tolist()
        y1 = y2 = 0.0
        for i in range(n):
            k = a[i]
            y1 += k * (v[i] - y1)
            y2 += k * (y1 - y2)
            v[i] = y2
        out[:n, ch] = v
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--song', default='promo', choices=list(SONGS))
    ap.add_argument('--stems', default=FOLDER)
    ap.add_argument('--out', default=str(ROOT / 'audio' / f'music-{SONG}.wav'))
    ap.add_argument('--table', action='store_true', help='print how loud each bar of the result is')
    a = ap.parse_args()
    files = sorted(pathlib.Path(a.stems).glob('*.mp3'))
    if len(files) != 11: raise SystemExit(f'Expected 11 stems in {a.stems}, found {len(files)}.')
    stems = {}
    for f in files:
        x = np.frombuffer(ffmpeg(['-i', str(f), '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-']).stdout, np.float32).reshape(-1, 2)
        stems[int(re.search(r' (\d+)-', f.name).group(1))] = np.concatenate([x, np.zeros((2 * BAR, 2), np.float32)])
    for extra, into in MERGE.items(): stems[into] = stems[into] + stems.pop(extra)
    total = BAR * BARS
    ramp = np.linspace(0, 1, FADE, dtype=np.float32)[:, None]

    def place(track, piece, dst):
        lo, hi = max(0, dst), min(len(track), dst + len(piece))
        if hi > lo: track[lo:hi] += piece[lo - dst:hi - dst]

    # each stem's own track, bar by bar
    tracks = {s: np.zeros((total, 2), np.float32) for s in stems}
    for bars, song0, which, gain in ARRANGEMENT:
        for i, bar in enumerate(bars):
            for s in which:
                src = START + (song0 + i - 1) * BAR - PRE - FADE
                piece = stems[s][src:src + BAR + FADE] * gain
                piece[:FADE] *= ramp
                piece[-FADE:] *= ramp[::-1]
                place(tracks[s], piece, (bar - 1) * BAR - PRE - FADE)
    # the short gaps
    for which, b0, b1 in GAPS:
        lo, hi = b0 * BEAT - PRE - FADE, b1 * BEAT - PRE - FADE
        for s in which:
            tracks[s][lo:lo + FADE] *= ramp[::-1]
            tracks[s][lo + FADE:hi] = 0
            tracks[s][hi:hi + FADE] *= ramp
    out = sum(tracks.values())
    out = lowpass(out, FILTER)
    # swells and crashes, from the cymbal stem, left bright
    swell = stems[CYMBAL][START + 61 * BAR:START + 64 * BAR + BEAT].copy()          # song bars 62-64 and the beat after
    swell[:FADE] *= ramp; swell[-BEAT:] *= np.linspace(1, 0, BEAT, dtype=np.float32)[:, None]
    for beat, gain in SWELLS: place(out, swell * gain, beat * BEAT - 3 * BAR)
    crash = stems[CYMBAL][START + 156 * BAR - PRE - FADE:START + 158 * BAR].copy()   # song bar 157, with its tail
    crash[:FADE] *= ramp; crash[-BAR:] *= np.linspace(1, 0, BAR, dtype=np.float32)[:, None]
    for beat, gain in CRASHES: place(out, crash * gain, beat * BEAT - PRE - FADE)

    head, tail = int(0.25 * SR), int(1.9 * SR)
    out[:head] *= np.linspace(0, 1, head, dtype=np.float32)[:, None]
    out[-tail:] *= np.linspace(1, 0, tail, dtype=np.float32)[:, None] ** 1.5
    raw = ['-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-']
    log = subprocess.run(['ffmpeg', '-nostats', *raw, '-af', 'ebur128', '-f', 'null', '-'], input=out.tobytes(), capture_output=True).stderr.decode(errors='replace')
    lufs = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', log)[-1])
    gain = TARGET - lufs
    pathlib.Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    ffmpeg(['-y', *raw, '-af', f'volume={gain:.2f}dB,alimiter=limit={PEAK}:attack=2:release=60:level=false', '-c:a', 'pcm_s24le', a.out], out.tobytes())
    print(f'{a.out}: {len(out) / SR:.3f} s, {BARS} bars, was {lufs:.1f} LUFS, gain {gain:+.1f} dB')
    if a.table:
        y = np.frombuffer(ffmpeg(['-i', a.out, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-']).stdout, np.float32).reshape(-1, 2)
        level = lambda v: 20 * np.log10(np.sqrt((v ** 2).mean()) + 1e-9)
        jump = np.abs(np.diff(y[:, 0]))
        print('bar  level (dB)   biggest step between samples near the bar line')
        for b in range(BARS):
            edge = b * BAR - PRE - FADE
            print(f'{b + 1:3}  {level(y[b * BAR:(b + 1) * BAR]):6.1f}  {"#" * max(0, int(level(y[b * BAR:(b + 1) * BAR]) + 40))}  {jump[max(0, edge - 200):edge + 600].max():.3f}')


main()
