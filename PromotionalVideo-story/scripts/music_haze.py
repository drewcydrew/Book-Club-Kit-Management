"""The hazy soundtrack: warbling detuned synths, echoing bells, dusty half-time drums and tape hiss, in E minor / G major.
Used by music.py when timeline.json has "music": "haze". Same tempo, sections and energies as the others, but the drums
play at half speed, so it feels like 62 BPM while the cuts still land on the beat.
"""
import numpy as np
from music import SR, BEAT, BAR, Mix, band, noise, env, hz, reverb, rng

S16 = BEAT // 4
SWING = int(.16 * BEAT / 2)                # how late the off-beat eighths fall
# Chords last two bars: the notes of the pad, and the bass note.
VERSE = [([55, 59, 62, 66], 40), ([55, 59, 64, 67], 36), ([57, 59, 62, 64], 43), ([57, 62, 66, 69], 42)]
CHORUS = [([55, 59, 62, 64], 36), ([57, 59, 62, 66], 38), ([55, 59, 62, 67], 40), ([57, 59, 62, 67], 43)]
# Tunes: for each chord, (beat within its two bars, midi note, beats).
VERSE_TUNE = [[(0, 71, 2.5), (3, 74, 1), (4, 76, 3)], [(0, 74, 2.5), (3, 71, 1), (4, 67, 3)],
              [(0, 69, 2.5), (3, 71, 1), (4, 74, 3)], [(0, 69, 2.5), (3, 66, 1), (4, 74, 3)]]
CHORUS_TUNE = [[(0, 79, 2), (2.5, 74, 1.5), (4, 76, 3)], [(0, 78, 2.5), (3, 76, 1), (4, 74, 3)],
               [(0, 71, 1.5), (2, 74, 1.5), (4, 79, 2), (6, 76, 1.5)], [(0, 74, 4), (5, 71, 2.5)]]
BELLS = [(0, 0), (1.5, 2), (3, 1), (4, 3), (5.5, 2), (7, 1)]             # (beat within two bars, which chord note)
LAYERS = {
    'open':  dict(pad=1, bells=.8, hiss=1),
    'build': dict(pad=.9, bells=1, hiss=1, kick=.7, hat=.6, bass=.7),
    'drive': dict(pad=.8, bells=.75, hiss=.8, kick=1, snare=.9, hat=.8, bass=.9, tune=.8),
    'lift':  dict(pad=1, bells=.9, hiss=.8, kick=1, snare=1, hat=1, bass=1, tune=1, high=1),
    'calm':  dict(pad=1, bells=.9, hiss=1, bass=.5),
    'close': dict(pad=1, bells=.7, hiss=1, kick=.9, snare=.8, hat=.6, bass=.9),
}


def synth(midi, seconds, cutoff, detune=(-9, 0, 8), vibrato=0., slope=2.2):
    """A soft analogue-style tone: saw partials under a gentle low-pass whose cutoff, in Hz, may move over the note."""
    n = int(seconds * SR); t = np.arange(n) / SR
    fc = np.broadcast_to(np.asarray(cutoff(t) if callable(cutoff) else cutoff, float), (n,))
    bend = vibrato * np.minimum(t / .8, 1) * np.sin(2 * np.pi * 4.6 * t) / 4.6 / (2 * np.pi) if vibrato else 0
    out = np.zeros(n)
    for cents in detune:
        f = hz(midi + cents / 100); start = rng.uniform(0, 1)
        for k in range(1, 15):
            if f * k > min(7000, fc.max() * 3.5): break
            out += np.sin(2 * np.pi * k * (f * (t + bend) + start)) / k / (1 + (f * k / fc) ** slope)
    return out / len(detune)


def bell(midi):
    t = np.arange(int(1.6 * SR)) / SR; f = hz(midi)
    x = np.sin(2 * np.pi * f * t + 1.5 * np.exp(-7 * t) * np.sin(2 * np.pi * f * 2.005 * t)) * np.exp(-3.2 * t)
    return x * env(len(t), .004, .2)


def dusty(x, low=70, high=5200, drive=1.8):
    """Roll off both ends and push it into soft saturation, like a worn sample."""
    x = band(np.concatenate([x, np.zeros(1200)]), low, high)
    return np.tanh(drive * x / np.abs(x).max()) / np.tanh(drive)


def kick():
    t = np.arange(int(.34 * SR)) / SR
    x = np.sin(2 * np.pi * (49 * t + 95 / 36 * (1 - np.exp(-36 * t)))) * np.exp(-9 * t)
    tap = noise(.02, 500, 4000, 180); x[:len(tap)] += .22 * tap
    return dusty(x * env(len(t), .001, .06), 34, 4200, 1.6)


def snare():
    n = int(.34 * SR); t = np.arange(n) / SR
    x = band(rng.standard_normal(n), 700, 6500); x = x / np.abs(x).max() * np.exp(-15 * t)
    x += .75 * np.sin(2 * np.pi * (188 * t + .9 * (1 - np.exp(-40 * t)))) * np.exp(-22 * t)
    return dusty(x * env(n, .001, .05), 120, 5600, 2.2)


def tape(x):
    """Tape wow and flutter: the pitch drifts by a few cents, differently in each channel."""
    n = len(x); t = np.arange(n) / SR; out = np.zeros_like(x)
    for c in range(2):
        shift = 260 + sum(SR * (2 ** (cents / 1200) - 1) / (2 * np.pi * f) * np.sin(2 * np.pi * f * t + p + .35 * c)
                          for f, cents, p in ((.13, 5, 0), (.47, 8, 1.3), (.83, 4, 4.1), (5.7, 2.2, 2)))
        out[:, c] = np.interp(np.arange(n) - shift + 260, np.arange(n), x[:, c])
    return out


def echo(x, gap, feedback=.45, repeats=5):
    """A tape echo: each repeat is duller and crosses to the other side."""
    out, part = x.copy(), x
    for i in range(1, repeats + 1):
        part = np.stack([band(part[:, 1 - c], 180, 3800 - 420 * i) for c in range(2)], 1)
        at = int(gap * i)
        if at < len(x): out[at:] += part[:len(x) - at] * feedback ** i
    return out


def compose(sections):
    bars = sum(s['bars'] for s in sections)
    seconds = bars * BAR / SR + 3
    pads, sparks, drums, low = (Mix(seconds) for _ in range(4))
    KICK, SNARE = kick(), snare()
    HATS = [dusty(noise(.07, 4200, 9500, 60), 2500, 8200, 1.2) for _ in range(5)]
    OPEN_HAT = dusty(noise(.26, 3800, 9000, 15), 2500, 7800, 1.2)
    cache = {}
    def once(key, make):
        if key not in cache: cache[key] = make()
        return cache[key]
    hiss = np.zeros(len(pads.data))

    bar = 0
    for index, section in enumerate(sections):
        energy, length = section['energy'], section['bars']
        g = lambda k: LAYERS[energy].get(k, 0)
        ending, start = energy == 'close', bar * BAR
        chords, tune = (CHORUS, CHORUS_TUNE) if energy == 'lift' else (VERSE, VERSE_TUNE)
        hiss[start:start + length * BAR] = g('hiss')
        for beat in section.get('hits', []):                        # a low bell under each opening title
            for m, level in ((52, 1), (59, .6), (66, .5)): sparks.add(once(('b', m), lambda: bell(m)), start + beat * BEAT, .16 * level)
        b = 0
        while b < length:
            at, span = start + b * BAR, min(2, length - b)
            notes, root = chords[(b // 2) % 4]
            final = ending and b > 0
            if ending: span, (notes, root) = (1, VERSE[3]) if b == 0 else (2, ([55, 59, 62, 69], 43))
            hold = span * BAR / SR
            # Pads: two layers that open slowly, spread wide.
            for k, m in enumerate(notes + [notes[1] + 12]):
                x = once(('p', m, span, final), lambda: synth(m, hold * (1.25 if not final else 1), lambda t: 560 + 1500 * np.sin(np.pi * np.minimum(t / (hold * 1.15), 1)) ** 2, (-12, -3, 4, 13)) )
                pads.add(x * env(len(x), .10 if b == 0 or final else .45, hold * (.7 if final else .28)), at, .105 * g('pad') * (.5 if k == 4 else 1), (-.7, .5, -.35, .7, .1)[k])
            x = once(('r', root, span, final), lambda: synth(root, hold * .98, lambda t: 190 + 330 * np.exp(-2.2 * t), (-3, 3)))
            if final: low.add(x * env(len(x), .01, hold * .8), at, .27)
            elif g('bass'):
                for beat, beats, level in ((0, 2.3, 1), (2.5, 1.3, .75), (4, 2.3, .95), (6.5, 1.3, .75)):
                    if beat >= span * 4: continue
                    note = once(('s', root, beats), lambda: synth(root, beats * BEAT / SR, lambda t: 240 + 700 * np.exp(-6 * t), (-3, 3)))
                    low.add(note * env(len(note), .008, .09, .9), at + int(beat * BEAT), .25 * g('bass') * level)
            for beat, which in BELLS if g('bells') else ():
                if beat >= span * 4 or (final and beat > 4): continue
                m = notes[which] + 24 if g('high') and which == 3 else notes[which] + 12
                sparks.add(once(('b', m), lambda: bell(m)), at + int(beat * BEAT), .12 * g('bells') * rng.uniform(.8, 1.1), (-.45, .4, -.15, .55)[which])
            if g('tune') and (energy == 'lift' or b >= 4):
                for beat, m, beats in tune[(b // 2) % 4]:
                    if beat >= span * 4: continue
                    x = once(('t', m, beats), lambda: synth(m, beats * BEAT / SR + .25, lambda t: 1000 + 2000 * np.exp(-1.6 * t), (-7, 6), vibrato=.006))
                    sparks.add(x * env(len(x), .035, .3, .25), at + int(beat * BEAT), .15 * g('tune'), .08)
            for i in range(0 if final else span):
                here, n = at + i * BAR, b + i
                breath = n == length - 1 and energy in ('drive', 'lift')      # the drums step back before a new section
                light = energy == 'drive' and length > 4 and n < 2            # long sections ease in
                if g('kick'):
                    drums.add(KICK, here, .36 * g('kick'))
                    if not light: drums.add(KICK, here + int(1.5 * BEAT) + SWING, .23 * g('kick'))
                    if n % 2 and not breath: drums.add(KICK, here + int(2.5 * BEAT) + SWING, .25 * g('kick'))
                if g('snare') and not light:
                    drums.add(SNARE, here + 2 * BEAT + 250, .34 * g('snare'), .05)
                    if n % 2 and not breath: drums.add(SNARE, here + int(3.75 * BEAT), .07 * g('snare'), .05)
                for e in range(8) if g('hat') else ():
                    if breath and e > 4: continue
                    drums.add(HATS[rng.integers(5)], here + e * BEAT // 2 + (SWING if e % 2 else 0) + int(rng.integers(0, 260)), g('hat') * (.12 if e % 2 == 0 else .18) * rng.uniform(.75, 1.1) * (.6 if light else 1), -.25)
                if g('hat') and n % 4 == 3 and not breath: drums.add(OPEN_HAT, here + int(3.5 * BEAT) + SWING, .10 * g('hat'), -.25)
            b += span
        bar += length

    # Tape hiss and the odd crackle, following the sections.
    smooth = np.interp(np.arange(len(hiss)), np.arange(0, len(hiss), 4800), [hiss[max(0, i - 24000):i + 24000].mean() for i in range(0, len(hiss), 4800)])
    air = np.stack([band(rng.standard_normal(len(hiss)), 900, 7500) for _ in range(2)], 1)
    crackle = np.zeros(len(hiss)); spots = rng.integers(0, bars * BAR, int(bars * 9)); crackle[spots] = rng.uniform(-1, 1, len(spots)) ** 3
    air = air / np.abs(air).max() * .020 + band(crackle, 700, 6000)[:, None] * .5

    duck, at_bar, shape = np.ones(len(pads.data)), 0, 1 - .24 * np.exp(-np.arange(2 * BEAT) / SR * 5)
    for s in sections:
        if LAYERS[s['energy']].get('kick'):
            for k in range(0, (s['bars'] - (2 if s['energy'] == 'close' else 0)) * 2, 2):
                a = at_bar * BAR + k * 2 * BEAT; duck[a:a + 2 * BEAT] = shape
        at_bar += s['bars']
    melodic = reverb(pads.data, 3.2, .45) + reverb(echo(sparks.data, BEAT * 1.5), 2.8, .38)
    mix = tape(melodic + low.data) * duck[:, None] + reverb(drums.data, 1.1, .16) + air * smooth[:, None]
    f = np.maximum(np.fft.rfftfreq(len(mix), 1 / SR), 1)           # an old recording: no extremes, a little presence
    tone = 10 ** (4.5 * np.exp(-(np.log2(f / 2200) / 1.3) ** 2) / 20) / (1 + (28 / f) ** 4) / (1 + (f / 11500) ** 4)
    mix = np.stack([np.fft.irfft(np.fft.rfft(mix[:, c]) * tone, len(mix)) for c in range(2)], 1)
    return mix[:bars * BAR], bars
