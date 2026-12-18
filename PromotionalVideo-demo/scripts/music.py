"""Writes the promo's soundtrack and sound effects with numpy only.

    python music.py            (reads ../timeline.json, writes ../audio/)

The tune is 125 BPM, so a beat is exactly 12 frames at 25 fps. Its arrangement follows the `energy` of each section in
timeline.json: open, build, drive, calm, lift, close. "music" there picks the style: "haze" (music_haze.py) or "bright" (this file). Everything here is synthesised, so there is nothing to license.
"""
import json, pathlib, wave
import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent
SR, BPM = 48000, 125
BEAT = SR * 60 // BPM            # 23040 samples, a whole number
BAR = BEAT * 4
rng = np.random.default_rng(7)
hz = lambda midi: 440 * 2 ** ((midi - 69) / 12)

# B minor, G, D, A: the voicing (pads and plucks) and the bass note of each bar.
CHORDS = [([59, 62, 66, 71], 35), ([59, 62, 67, 71], 31), ([57, 62, 66, 69], 38), ([57, 61, 64, 69], 33)]
# The hook, as (beat within four bars, midi note, length in beats).
HOOK = [(0, 78, 1), (1.5, 76, .5), (2, 74, 1), (3, 76, 1), (4, 78, 1.5), (6, 81, 1), (7, 79, 1),
        (8, 78, 1), (9.5, 76, .5), (10, 74, 1), (11, 73, 1), (12, 76, 2), (14, 73, 1), (15, 69, 1)]
LAYERS = {  # level of each part
    'open':  dict(pad=.55, pluck=.45, hat=.25, tick=.5),
    'build': dict(pad=.7, pluck=.8, hat=.5, kick=.8, roll=1, bass=.5),
    'drive': dict(pad=.5, pluck=.75, hat=.7, kick=1, clap=.8, bass=.9),
    'lift':  dict(pad=.7, pluck=.8, hat=.8, kick=1, clap=.9, bass=1, hook=.8),
    'calm':  dict(pad=.8, pluck=.9, hat=.3, tick=.4, bass=.45),
    'close': dict(pad=1, pluck=.5, hat=.4, kick=1, clap=.8, bass=.9, hook=.9),
}


def tone(midi, seconds, bright=8, rolloff=1.0, detune=(0,)):
    """A band-limited sawtooth-like tone; `bright` harmonics stand in for a low-pass filter."""
    t = np.arange(int(seconds * SR)) / SR
    out = np.zeros_like(t)
    for cents in detune:
        f = hz(midi + cents / 100)
        phase = rng.uniform(0, 2 * np.pi)
        for k in range(1, bright + 1):
            if f * k > 15000: break
            out += np.sin(2 * np.pi * f * k * t + phase * k) / k ** rolloff
    return out / len(detune)


def env(n, attack, release, curve=None):
    e = np.ones(n)
    a, r = min(n, int(attack * SR)), min(n, int(release * SR))
    if a: e[:a] = np.linspace(0, 1, a)
    if curve: e *= np.exp(-np.arange(n) / SR * curve)
    if r: e[-r:] *= np.linspace(1, 0, r)
    return e


def band(noise, low, high):
    f = np.fft.rfft(noise)
    freq = np.fft.rfftfreq(len(noise), 1 / SR)
    shape = 1 / (1 + (low / np.maximum(freq, 1)) ** 6) / (1 + (freq / high) ** 6)
    return np.fft.irfft(f * shape, len(noise))


def noise(seconds, low, high, decay):
    n = int(seconds * SR)
    x = band(rng.standard_normal(n), low, high)
    return x / np.abs(x).max() * np.exp(-np.arange(n) / SR * decay)


def kick_sound():
    t = np.arange(int(.32 * SR)) / SR
    body = np.sin(2 * np.pi * (48 * t + 110 / 38 * (1 - np.exp(-38 * t)))) * np.exp(-9 * t)
    click = noise(.02, 1500, 9000, 300)
    body[:len(click)] += .25 * click
    return np.tanh(1.6 * body) * env(len(t), .001, .05)


def clap_sound():
    out = np.zeros(int(.3 * SR))
    for delay, level in ((0, .6), (.011, .7), (.023, 1)):
        n = noise(.25, 900, 7000, 22)
        at = int(delay * SR)
        out[at:at + len(n)] += level * n[:len(out) - at]
    return out / np.abs(out).max()


KICK, CLAP = kick_sound(), clap_sound()
HATS = [noise(.06, 7000, 16000, 70) for _ in range(6)]
OPEN_HAT = noise(.22, 6000, 15000, 16)
TICK = noise(.03, 2500, 6000, 160)


class Mix:
    def __init__(self, seconds): self.data = np.zeros((int(seconds * SR), 2))
    def add(self, sound, at, level=1., pan=0.):
        at = int(at)
        end = min(len(self.data), at + len(sound))
        if at < 0 or end <= at: return
        part = sound[:end - at] * level
        angle = (pan + 1) * np.pi / 4
        self.data[at:end, 0] += part * np.cos(angle) * 1.414
        self.data[at:end, 1] += part * np.sin(angle) * 1.414


def reverb(x, seconds=1.8, level=.2):
    n = int(seconds * SR)
    size = 2 ** int(np.ceil(np.log2(len(x) + n)))
    out = np.zeros_like(x)
    for c in range(2):
        ir = band(rng.standard_normal(n), 250, 6500) * np.exp(-np.arange(n) / SR * 3.6)
        ir /= np.sqrt((ir ** 2).sum())
        out[:, c] = np.fft.irfft(np.fft.rfft(x[:, c], size) * np.fft.rfft(ir, size), size)[:len(x)]
    return x + level * out


def riser(beats):
    n = int(beats * BEAT)
    t = np.arange(n) / SR
    sweep = np.sin(2 * np.pi * np.cumsum(220 * 2 ** (2.2 * np.arange(n) / n)) / SR) * .12
    hiss = band(rng.standard_normal(n), 1200, 9000)
    return (hiss / np.abs(hiss).max() * .7 + sweep) * (np.arange(n) / n) ** 2.2


def impact():
    t = np.arange(int(1.6 * SR)) / SR
    boom = np.sin(2 * np.pi * (36 * t + 2.2 * (1 - np.exp(-14 * t)))) * np.exp(-2.6 * t)
    crash = noise(1.6, 1500, 12000, 3.4) * .45
    return np.tanh(1.4 * (boom + crash)) * env(len(t), .001, .3)


def compose(sections):
    bars = sum(s['bars'] for s in sections)
    total = bars * BAR / SR
    musical, drums, low = Mix(total + 3), Mix(total + 3), Mix(total + 3)
    plucks = {}
    def pluck(m):
        if m not in plucks:
            s = tone(m, .42, bright=7, rolloff=1.25, detune=(-5, 5))
            plucks[m] = s * env(len(s), .003, .08, curve=8)
        return plucks[m]
    bar = 0
    for index, section in enumerate(sections):
        parts = LAYERS[section['energy']]
        g = lambda name: parts.get(name, 0)
        if index and section['energy'] in ('drive', 'lift', 'close'): drums.add(impact(), bar * BAR, .55)
        for b in range(section['bars']):
            at = (bar + b) * BAR
            notes, root = CHORDS[(bar + b) % 4]
            grow = (b + 1) / section['bars'] if section['energy'] in ('open', 'build') else 1
            final = section['energy'] == 'close' and b >= section['bars'] - 2   # the last two bars ring out
            ring = section['energy'] == 'close' and b == section['bars'] - 2
            if final and not ring: continue
            for k, m in enumerate(notes):
                s = tone(m, (BAR / SR) * (2.2 if ring else 1.02), bright=3 + int(5 * grow), rolloff=1.35, detune=(-11, -4, 5, 12))
                musical.add(s * env(len(s), .05, 1.6 if ring else .12), at, .052 * g('pad'), (-.6, .5, -.3, .6)[k])
            if ring:
                s = tone(root, 2.4, bright=6, rolloff=1.3); low.add(s * env(len(s), .005, 1.4, 1), at, .22)
                drums.add(impact(), at, .8)
                continue
            arp = [notes[0] + 12, notes[2] + 12, notes[1] + 12, notes[3] + 12, notes[2] + 12, notes[0] + 24, notes[3] + 12, notes[1] + 12]
            for s16 in range(16):
                if s16 % 8 in (2, 5) and section['energy'] != 'calm': continue
                musical.add(pluck(arp[(s16 + b) % 8]), at + s16 * BEAT // 4, .10 * g('pluck') * (.55 + .45 * grow) * (1 if s16 % 4 == 0 else .7), .55 if s16 % 2 else -.55)
            for beat in range(4):
                now = at + beat * BEAT
                last = b == section['bars'] - 1 and beat == 3 and section['energy'] in ('drive', 'lift')
                if g('kick') and not last: drums.add(KICK, now, .62 * g('kick'))
                if g('clap') and beat % 2: drums.add(CLAP, now, .26 * g('clap'), .05)
                if g('tick'): drums.add(TICK, now, .22 * g('tick') * (1.4 if beat == 0 else 1), -.2)
                for q in range(4):
                    drums.add(HATS[rng.integers(6)], now + q * BEAT // 4 + int(rng.integers(0, 60)), g('hat') * (.05, .07, .10, .06)[q], .25)
                if g('kick'): drums.add(OPEN_HAT, now + BEAT // 2, .07 * g('hat'), -.2)
                for q in (1, 2, 3) if g('bass') else ():
                    s = tone(root + (12 if q == 3 else 0), .13, bright=7, rolloff=1.2)
                    low.add(s * env(len(s), .004, .04, 4), now + q * BEAT // 4, .20 * g('bass'))
            if g('roll') and b == section['bars'] - 1:     # a clap roll into the drop
                for k in range(16): drums.add(CLAP, at + k * BEAT // 4, .05 + .016 * k)
            if g('hook'):
                for beat, m, length in HOOK:
                    if int(beat // 4) != b % 4: continue
                    s = tone(m, length * BEAT / SR * .95, bright=6, rolloff=1.1, detune=(-8, 0, 8))
                    musical.add(s * env(len(s), .01, .07, 1.6), at + (beat % 4) * BEAT, .085 * g('hook'))
        bar += section['bars']
        if index + 1 < len(sections) and sections[index + 1]['energy'] in ('drive', 'lift', 'close') :
            drums.add(riser(4), bar * BAR - 4 * BEAT, .22)
    # The pads, plucks and bass duck under each kick, which is what makes the beat pump.
    duck = np.ones(len(musical.data))
    at_bar = 0
    shape = 1 - .62 * np.exp(-np.arange(BEAT) / SR * 9)
    for s in sections:
        if LAYERS[s['energy']].get('kick'):
            for beat in range((s['bars'] - (2 if s['energy'] == 'close' else 0)) * 4):
                a = at_bar * BAR + beat * BEAT; duck[a:a + BEAT] = shape
        at_bar += s['bars']
    mix = reverb(musical.data, level=.55) * duck[:, None] + low.data * duck[:, None] + reverb(drums.data, .7, .06)
    return mix[:bars * BAR], bars


def save(name, x, peak):
    x = np.asarray(x)
    if x.ndim == 1: x = np.stack([x, x], 1)
    x = x / np.abs(x).max() * peak
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(str(ROOT / 'audio' / name), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())


def whoosh():
    n = int(.6 * SR); t = np.arange(n) / n
    out = np.zeros((n, 2))
    for c, centre in enumerate((.42, .56)):
        x = band(rng.standard_normal(n), 500, 5200)
        out[:, c] = x / np.abs(x).max() * np.exp(-((t - centre) / .17) ** 2)
    return out


def main():
    timeline = json.loads((ROOT / 'timeline.json').read_text(encoding='utf-8'))
    (ROOT / 'audio').mkdir(exist_ok=True)
    style = timeline.get('music', 'bright')
    sections = []
    for s in timeline['sections']:
        starts = np.cumsum([0] + [i['beats'] for i in s['items']])
        # All but the bright track land a chord on each title of the opening.
        hits = [int(t) for t, i in zip(starts, s['items']) if i['type'] == 'title'] if s['energy'] == 'open' else []
        sections.append({'bars': s['bars'], 'energy': s['energy'], 'hits': hits})
    if style == 'haze': from music_haze import compose as arrange
    else: arrange = compose
    mix, bars = arrange(sections)
    rms = np.sqrt((mix ** 2).mean())
    drive = .21 if style == 'haze' else .30
    mix = np.tanh(mix / rms * drive)     # gentle limiting; the softer tracks keep more of their dynamics
    fade = int(.02 * SR); mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
    save('music.wav', mix, .64)
    save('whoosh.wav', whoosh(), .22)
    click = noise(.05, 1800, 6500, 130); click[:40] *= np.linspace(0, 1, 40)
    save('click.wav', click, .16)
    sweep = (380, 520) if style == 'haze' else (420, 900)
    pop = np.sin(2 * np.pi * np.cumsum(np.linspace(*sweep, int(.09 * SR))) / SR) * env(int(.09 * SR), .004, .05)
    save('pop.wav', pop, .14)
    print(f'{bars} bars, {bars * BAR / SR:.2f} s')


if __name__ == '__main__': main()
