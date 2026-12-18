"""Fits a supplied music track to the cut: tempo, length and loudness.

    python fit_track.py [--out PATH] [source]      (source defaults to ../audio/newtrack.mpeg,
                                                    PATH to ../audio/music-track.wav)

The supplied track (newtrack.mpeg) runs at about 122 BPM; the cut is 125 BPM. This script:
1. finds the track's first downbeat and checks its bar grid against the quiet breakdown that starts at track bar 33;
2. cuts the breakdown out: track bars 1 to (Generate's first bar - 2) are kept, then track bar 64 (a riser) onward, so the
   drop at track bar 65 lands on the first bar of the "Generate" section;
2b. cuts bars from just before the track's outro (track bar 185) so the outro starts on the first bar of the "Close"
   section and the track ends on its own outro as the video ends (a longer cut repeats bars there instead);
3. speeds it up to 125 BPM without changing its pitch (ffmpeg rubberband), at 48 kHz;
4. trims it to exactly the timeline's length, fades the last bar, and sets its loudness to -14 LUFS like the other tracks.
It stops with an error if anything doesn't fit, rather than writing a track that drifts off the cut.
"""
import argparse, json, pathlib, re, subprocess, wave
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
SR_IN, SR = 44100, 48000
BPM_SOURCE, BPM = 122.002, 125      # measured over the whole track (16-beat onset autocorrelation)
BAR = SR * 60 * 4 // BPM            # 92160 samples at 48 kHz
BREAKDOWN, RESUME, DROP = 33, 64, 65   # track bars (from 1): the breakdown starts, the riser before the drop, the drop
OUTRO = 185                         # track bar where the outro (the track's own fade-out) starts
XFADE = .015                        # seconds of equal-power crossfade at the splice


def ffmpeg(args, data=None):
    run = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', *args], input=data, capture_output=True)
    if run.returncode: raise SystemExit('ffmpeg failed:\n' + run.stderr.decode(errors='replace')[-2000:])
    return run


def raw(x): return np.ascontiguousarray(x, '<f4').tobytes()
def stereo(b): return np.frombuffer(b, '<f4').reshape(-1, 2).copy()
def db(x): return 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-12)


def downbeat(x):
    """The first strong onset, in samples: the track starts on a downbeat."""
    hop = 64
    m = x.mean(1)[:SR_IN * 10]
    e = np.log1p(200 * np.sqrt((m[:len(m) // hop * hop].reshape(-1, hop) ** 2).mean(1)))
    on = np.maximum(np.diff(e), 0)
    return int(np.argmax(on > on.max() * .3) * hop)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('source', nargs='?', default=str(ROOT / 'audio' / 'newtrack.mpeg'))
    ap.add_argument('--out', default=str(ROOT / 'audio' / 'music-track.wav'))
    a = ap.parse_args()

    timeline = json.loads((ROOT / 'timeline.json').read_text(encoding='utf-8'))
    sections = timeline['sections']
    bars = sum(s['bars'] for s in sections)
    total = bars * BAR
    generate = next((1 + sum(s['bars'] for s in sections[:i]) for i, s in enumerate(sections) if s.get('title', '').strip() == 'Generate'), 34)
    keep = generate - 2                                   # track bars kept before the riser
    if not 8 <= keep <= BREAKDOWN - 1:
        raise SystemExit(f'"Generate" starts at bar {generate}: the drop can only land between bars 10 and {BREAKDOWN + 1} without '
                         'repeating or keeping the breakdown. Change RESUME/keep in fit_track.py for this timeline.')

    close = next((1 + sum(s['bars'] for s in sections[:i]) for i, s in enumerate(sections) if s.get('title', '').strip() == 'Close'),
                 bars + 1 - sections[-1]['bars'])
    extra = close - (keep + 1 + OUTRO - RESUME)          # bars to repeat (or, below zero, to cut) so the outro lands on the Close card
    if OUTRO + extra < DROP + 8 or extra % 4:
        raise SystemExit(f'"Close" starts at bar {close}: cutting {-extra} bars would leave too little music, or join it off a four-bar phrase.')
    if extra > OUTRO - DROP - 8:
        raise SystemExit(f'"Close" starts at bar {close}: that needs {extra} repeated bars before the outro, more than the track can give.')

    x = stereo(ffmpeg(['-i', a.source, '-f', 'f32le', '-ac', '2', '-ar', str(SR_IN), '-']).stdout)
    d0 = downbeat(x)
    bar_in = SR_IN * 60 * 4 / BPM_SOURCE
    at = lambda b: d0 + round((b - 1) * bar_in)          # start of track bar b (from 1), in source samples
    before, after = db(x[at(BREAKDOWN - 1):at(BREAKDOWN)]), db(x[at(BREAKDOWN):at(BREAKDOWN + 1)])
    if before - after < 10:
        raise SystemExit(f'Beat grid check failed: bar {BREAKDOWN - 1} is {before:.1f} dB and bar {BREAKDOWN} is {after:.1f} dB; '
                         'expected the breakdown to start there. Is this the same track?')

    h = int(XFADE * SR_IN / 2)
    t = np.linspace(0, np.pi / 2, 2 * h)[:, None]
    def join(p, q):                                      # an equal-power crossfade of 2h samples centred on the bar line
        p, q = p.copy(), q.copy()
        p[-2 * h:] = p[-2 * h:] * np.cos(t) + q[:2 * h] * np.sin(t)
        return np.concatenate([p, q[2 * h:]])
    if extra > 0:                                        # play track bars OUTRO-extra .. OUTRO-1 twice
        r0 = OUTRO - extra
        x = join(join(x[:at(OUTRO) + h], x[at(r0) - h:at(OUTRO) + h]), x[at(OUTRO) - h:])

    elif extra < 0:                                      # play up to track bar OUTRO+extra, then go straight to the outro
        x = join(x[:at(OUTRO + extra) + h], x[at(OUTRO) - h:])

    # The splice, on the bar line, with a short equal-power crossfade centred on it.
    cut, resume = at(keep + 1), at(RESUME)
    spliced = join(x[d0:cut + h], x[resume - h:])

    # 125 BPM, same pitch, 48 kHz.
    rate = f'{BPM / BPM_SOURCE:.6f}'
    y = stereo(ffmpeg(['-f', 'f32le', '-ar', str(SR_IN), '-ac', '2', '-i', '-', '-af',
                       f'rubberband=tempo={rate}:pitchq=quality,aresample={SR}', '-f', 'f32le', '-'], raw(spliced)).stdout)
    if len(y) < total - BAR // 2:
        raise SystemExit(f'Not enough music: {len(y) / BAR:.1f} bars after the cut, the timeline needs {bars}.')

    def fit(y):
        y = y[:total]
        return np.concatenate([y, np.zeros((total - len(y), 2), y.dtype)]) if len(y) < total else y
    y = fit(y)
    y[-BAR:] *= np.linspace(1, 0, BAR)[:, None] ** 2     # fade the last bar

    # Loudness: one fixed gain to -14 LUFS like the other tracks, then a fast peak limiter at -1.5 dBFS for the few peaks
    # that would clip. (loudnorm can't stay linear with this much gain and would ride the level instead.)
    def loudness(y):
        r = ffmpeg(['-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], raw(y))
        return json.loads(re.findall(r'\{[^{}]*\}', r.stderr.decode(errors='replace'))[-1])
    m = loudness(y)
    gain = -14 - float(m['input_i'])
    y = stereo(ffmpeg(['-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-af',
                       f'volume={gain:.2f}dB,alimiter=limit={10 ** (-1.5 / 20):.4f}:attack=5:release=60:level=0:asc=1',
                       '-f', 'f32le', '-'], raw(y)).stdout)
    y = fit(y)
    done = loudness(y)

    if len(y) != total:
        raise SystemExit(f'Length check failed: {len(y)} samples, the cut needs exactly {total}.')
    pcm = (np.clip(y, -1, 1) * 32767).astype('<i2')
    out = pathlib.Path(a.out); out.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(out), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())
    with wave.open(str(out)) as w:
        if w.getnframes() != total: raise SystemExit(f'Written file has {w.getnframes()} samples, expected {total}.')
    print(f'{bars} bars, {total} samples ({total / SR:.2f} s) -> {out}')
    print(f'source downbeat {d0 / SR_IN:.3f} s; kept track bars 1-{keep}, then {RESUME}- (cut {RESUME - keep - 1} bars)')
    print(f'riser at bar {keep + 1} ({keep * BAR / SR:.2f} s), drop at bar {generate} ({(generate - 1) * BAR / SR:.2f} s, "Generate")')
    print(f'repeated track bars {OUTRO - extra}-{OUTRO - 1}; outro at bar {close} ({(close - 1) * BAR / SR:.2f} s, "Close")' if extra > 0
          else f'cut track bars {OUTRO + extra}-{OUTRO - 1}; outro at bar {close} ({(close - 1) * BAR / SR:.2f} s, "Close")' if extra < 0
          else f'no repeat; outro at bar {keep + 1 + OUTRO - RESUME} ("Close" is bar {close})')
    print(f"loudness: {m['input_i']} LUFS in, gain {gain:+.1f} dB, {done['input_i']} LUFS out, true peak {done['input_tp']} dBTP")


if __name__ == '__main__': main()
