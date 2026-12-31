// Scene 4, "Generate": the long one, in three parts at one desk. Compare: every club's ranking, side by side.
// Generate: one press fills the year. Maintain: a meeting is changed, the app says which copy would clash, and a
// free one is saved.
// Every time here comes from timeline.json (K), and `rec` turns a time in a recording into a time in this scene.
scenes.generate = (t, { dur, screens: shots = {}, segs = {}, K = {} }) => {
  const who = 'gold', c = PEOPLE[who].colour, d = BIG
  const rec = take => r => recAt(segs.monitor, r, take)
  // The pointer in each recording (1600 x 1000 points).
  const ptr = t < K.part2 ? pointerAt([[0, 950, 700], [5.0, 950, 700], [5.6, 725, 245], [6.6, 725, 245], [7.1, 733, 293], [40, 733, 293]], t, rec('compare'))
    : t < K.part3 ? pointerAt([[0, 1100, 640], [2.1, 1100, 640], [2.7, 792, 133], [4.0, 792, 133], [4.6, 1427, 419], [5.9, 1427, 419], [6.5, 1427, 318], [7.7, 1427, 318], [8.3, 1293, 491],
      [9.5, 1293, 491], [10.1, 576, 558], [10.6, 576, 558], [12.95, 1100, 600], [19.0, 1100, 600], [19.7, 624, 563], [40, 624, 563]], t, rec('generate'))
      : pointerAt([[0, 900, 480], [1.4, 900, 480], [1.9, 480, 270], [2.9, 480, 270], [5.7, 1250, 366], [6.1, 800, 135], [7.6, 800, 135], [8.3, 580, 285], [11.8, 580, 285], [12.6, 820, 495], [13.9, 820, 495], [14.7, 550, 466], [40, 550, 466]], t, rec('adjust'))
  const CLICKS = [K.menu, K.sort, K.open, K.pickKits, K.pickClubs, K.press, K.confirm, K.meeting, K.edit, K.pick, K.book, K.kit, K.save]
  const look = Math.max(glance(t, K.tealLands - 0.2, 1.4), glance(t, K.sort + 0.2, 1.3), glance(t, K.filled - 0.1, 2.6), glance(t, K.meeting + 0.2, 1.4), glance(t, K.fair, 1.6), glance(t, K.warn - 0.2, 3.4), glance(t, K.fixed, 1.3))
  // On the wall: the kits wait on their shelf, and light up one after another as the year fills.
  const SH = { x: 292, y: 36, w: 330, s: 0.72 }, lit = 6 * ease(span(t, K.filled - 0.1, K.filled + 2.3))
  const back = kitShelf(SH.x, SH.y, SH.w, 2, 3, lit, SH.s)
  const desk = deskRoom(who, t, { src: shots.monitor, ptr, click: taps(t, CLICKS), look, lean: Math.max(...CLICKS.map(m => glance(t, m - 0.5, 0.9))),
    hop: hopAt(t, K.hop, 12) + hopAt(t, K.fixed + 0.1, 9), back, wall: '#0f4a52', floor: PAL.night })
  // Part 1: the members' rankings arrive from the last scene and land in the grid.
  const landing = (name, to, at, tiltBy) => {
    const pos = time => { const f = span(time, at - 0.9, at); return arcAt([-180, 120], to, ease(f), 150) }
    const f = span(t, at - 0.9, at), sink = span(t, at, at + 0.3), p = pos(t)
    const ring = sink > 0 && sink < 1 ? `<circle cx="${to[0]}" cy="${to[1]}" r="${30 + 110 * sink}" fill="none" stroke="${PEOPLE[name].colour}" stroke-width="${8 * (1 - sink)}" opacity="${1 - sink}"/>` : ''
    return (f <= 0 || sink >= 1 ? '' : stretch(listCard(name, p[0], p[1], { scale: 0.95 * (1 - 0.6 * sink), rot: tiltBy * (1 - f), opacity: 1 - sink }), p, pos(t - 0.04))) + ring
  }
  const cards = landing('teal', [d.x + 420 * d.scale, d.y + 330 * d.scale], K.tealLands, -30) + landing('coral', [d.x + 640 * d.scale, d.y + 470 * d.scale], K.coralLands, 30)
  // Part 2: the flash as the year fills.
  const flash = span(t, K.filled - 0.05, K.filled + 0.1) * (1 - span(t, K.filled + 0.1, K.filled + 0.7))
  const burst = flash <= 0 ? '' : `<rect x="${d.x - 20}" y="${d.y - 46}" width="${1600 * d.scale + 40}" height="${1000 * d.scale + 66}" rx="22" fill="none" stroke="${c}" stroke-width="${10 + 30 * span(t, K.filled, K.filled + 0.7)}" opacity="${(0.8 * flash).toFixed(3)}"/>`
  // Part 3: what the picker's warning means, as a mark beside it: one copy would clash, the other is free.
  const warn = win(t, K.warn - 0.25, K.kit + 0.1), ok = span(t, K.kit, K.kit + 0.3) * (1 - span(t, K.fixed + 1.6, K.fixed + 1.9))
  const lenses = loupe(shots.monitor, 'desk', d, [190, 165, 760, 370], { mag: 1.3, colour: c, dx: 110, dy: 70, k: win(t, K.sort + 1.0, K.part2 - 0.5) })
    + loupe(shots.monitor, 'desk', d, [186, 165, 330, 290], { mag: 1.7, colour: c, dx: 150, dy: 70, k: win(t, K.fair - 0.3, K.fair + 1.5) })
    + loupe(shots.monitor, 'desk', d, [1108, 96, 486, 250], { mag: 1.45, colour: c, dx: -120, dy: 150, k: win(t, K.meeting + 0.5, K.part3 - 0.4) })
    + loupe(shots.monitor, 'desk', d, [500, 350, 620, 104], { mag: 1.5, colour: PAL.coral, dx: 0, dy: -60, k: warn })
    + loupe(shots.monitor, 'desk', d, [500, 462, 620, 56], { mag: 1.5, colour: PAL.teal, dx: 0, dy: 60, k: win(t, K.warn + 1.8, K.kit + 0.12) })
    + loupe(shots.monitor, 'desk', d, [470, 112, 400, 46], { mag: 2.1, colour: PAL.teal, dx: 60, dy: 90, k: win(t, K.fixed + 0.3, dur - 0.3) })
    + layerG('extras', mark('bang', d.x + 810 * d.scale - 296, d.y + 402 * d.scale - 60, { scale: 0.8 * settle(warn), opacity: Math.min(1, warn * 3) })
    + mark('tick', d.x + 870 * d.scale * 1.0 + 250, d.y + 135 * d.scale + 90, { scale: 0.8 * settle(span(t, K.fixed + 0.4, K.fixed + 0.8)), opacity: Math.min(1, ok * 3) }))
  const cam = track([[0, 1, 960, 540], [1.6, 1, 960, 540], [2.8, 1.08, 1040, 480], [dur - 1.4, 1.08, 1040, 480], [dur - 0.4, 1, 960, 540]], t)
  const main = pass(t, dur), late = pass(t, dur, { late: LATE.device }), leave = pass(t, dur, { enter: false })
  const words = (text, a, b, band) => headline(text, { band, opacity: Math.min(ease(span(t, a, a + 0.4)), 1 - span(t, b - 0.3, b - 0.05)) })
  return camera(cam, group(svg(desk.room), main)
    + group(svg(beam(desk.from, bigEdge(d), c)), { opacity: Math.min(leave.opacity, ease(span(t, 0.7, 1.1))), dx: leave.dx })
    + group(device('desk', 'monitor', { ...d, glow: c, src: shots.monitor }) + svg(layerG('device', burst) + lenses), late)
    + svg(layerG('extras', cards)))
    + steps(2)
    + words('See every club’s preferences, *side by side.*', LATE.words, K.part2, true)
    + words('Find the perfect schedule *in one click.*', K.part2 + 0.1, K.part3, false)
    + words('Change and update your schedule *on the fly.*', K.part3 + 0.1, dur + 0.1, false)
}
