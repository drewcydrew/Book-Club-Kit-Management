// Scene 8, "Publish": one press and every member has their schedule on their phone; one more, and there is a page to
// print for every club. The pages are the PDF the app exported in this recording (assets/pages).
// Every time here comes from timeline.json (K), and `rec` turns a time in a recording into a time in this scene.
scenes.publish = (t, { dur, screens: shots = {}, segs = {}, K = {} }) => {
  const d = { x: 560, y: 140, scale: 0.5 }, feet = 850, c = PEOPLE.gold.colour
  const rec = take => r => recAt(segs.monitor, r, take)
  // The pointer in each recording: "Publish changes"; then Schedule actions, Export and handouts, Compact layout, Combined PDF.
  const ptr = t < K.menu - 0.7 ? pointerAt([[0, 1250, 300], [3.6, 1250, 300], [4.3, 1072, 91], [40, 1072, 91]], t, rec('publish'))
    : pointerAt([[0, 1100, 420], [1.5, 1100, 420], [1.95, 1150, 108], [3.5, 1170, 175], [6.6, 1470, 1358 - 1000 + 0], [8.3, 1320, 488], [40, 1320, 488]], t, rec('export'))
  const CLICKS = [K.publish, K.menu, K.open, K.compact, K.pdf]
  const staff = userAt('gold', 'desk', d, { src: shots.monitor, ptr, s: 0.62, click: taps(t, CLICKS), side: 'below', bob: Math.sin(t * 1.4) * 1.5,
    lean: 2 * Math.max(...CLICKS.map(m => glance(t, m - 0.5, 0.9))), nod: -10 * Math.max(glance(t, K.publish + 0.2, 1.2), glance(t, K.ready + 0.2, 2.2)), hop: hopAt(t, K.hop, 9) + hopAt(t, K.caught, 12) })
  // The pages: out of the screen, held up large, then one to each member.
  const rise = ease(span(t, K.ready, K.ready + 0.6)), go = k => ease(span(t, K.fly + k * 0.14, K.caught + k * 0.1))
  const centre = [d.x + 800 * d.scale, 400], PH = 500, PW = PH * 1191 / 1684
  const sheet = (n, from, to, f, { rot = 0, k0 = 1, k1 = 0.27, bend = 110 } = {}) => {
    const p = arcAt(from, to, f, bend), k = lerp(k0, k1, f)
    return pdfPage(n, p[0], p[1], { rot: rot * (1 - f) + (n - 1) * 4 * f, scale: k, h: PH })
  }
  // Who gets a page, and where they hold it.
  const READERS = [['teal', 250, 0.95, K.tealLit], ['coral', 1600, 0.95, K.coralLit], ['pink', 1800, 0.82, null]]
  const holdAt = (x, s, i) => i === 2 ? [x + s * 84, feet - s * 300] : [x + (i ? 30 : -10), feet - s * 525]
  let pages = ''
  if (rise > 0) {
    const order = [2, 1, 0]
    order.forEach(n => {
      const f = go(n), [, x, s] = READERS[n], to = holdAt(x, s, n)
      const fan = [centre[0] + (n - 0) * 46 * rise * (n ? 1 : 0) * (n === 1 ? -1 : 1), centre[1] + n * 8]
      const up = arcAt([centre[0], 330], fan, rise, 0)
      pages += f > 0 ? sheet(n, fan, to, f, { rot: n === 0 ? 0 : n === 1 ? -7 : 7 }) : `<g opacity="${Math.min(1, rise * 3).toFixed(3)}">` + sheet(n, up, up, 0, { rot: (n === 0 ? 0 : n === 1 ? -7 : 7) * rise, k0: lerp(0.25, 1, settle(rise)) }) + '</g>'
    })
  }
  // The members: phones light up on Publish, and each catches a page at the end.
  let members = '', pulses = ''
  READERS.forEach(([name, x, s, lit], i) => {
    const a = pass(t, dur, { late: LATE.person + i * 0.12, exit: false }), col = PEOPLE[name].colour, got = span(t, K.caught + i * 0.1 - 0.15, K.caught + i * 0.1 + 0.15)
    const on = lit == null ? 0 : ease(span(t, lit - 0.1, lit + 0.3)), dev = [x + s * 92, feet - s * 296]
    if (lit != null) {
      const from = i ? [d.x + 1600 * d.scale + 24, 300] : [d.x - 24, 360], out = ease(span(t, K.pulse, lit)), steps = 14
      for (let n = 1; n <= steps; n++) if (n / steps <= out) { const [px, py] = arcAt(from, dev, n / steps, 70); pulses += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${5 + 3 * (n / steps)}" fill="${col}" opacity="${(0.9 * (1 - span(t, lit + 0.4, lit + 1.4))).toFixed(3)}"/>` }
    }
    members += `<g transform="translate(${(a.dx * (i ? 1 : -1)).toFixed(2)} 0)" opacity="${a.opacity.toFixed(3)}">` + shadow(x + 8, feet + 4, 105 * s)
      + (lit == null ? '' : `<circle cx="${dev[0]}" cy="${dev[1]}" r="${80 + on * 26}" fill="${col}" opacity="${(0.34 * on).toFixed(3)}" filter="url(#soft)"/>`)
      + person(name, { x, y: feet, scale: s, lean: i ? 2 : 3, nod: 8 * on - 12 * got - 10 * glance(t, K.hop + 0.3, 1.0), hop: (lit == null ? 0 : hopAt(t, lit, 10) + hopAt(t, K.hop, 18)) + hopAt(t, K.caught + i * 0.1 + 0.05, 20),
        held: lit == null ? '' : handTablet(92, -296, -8, on, { src: on > 0.5 ? shots.phone : null, k: 1.25, wide: 'phone' }), near: lit == null ? [lerp(34, 84, got), lerp(-197, -286, got)] : [112, -244] }) + '</g>'
  })
  const swap = span(t, K.pdf - 0.3, K.pdf)
  const main = pass(t, dur), leave = pass(t, dur, { enter: false })
  return group(device('desk', 'monitor', { ...d, glow: c, src: shots.monitor }) + svg(layerG('extras', staff)), main)
    + group(svg(pulses + members), { opacity: leave.opacity, dx: leave.dx })
    + group(svg(layerG('extras', pages)), { opacity: leave.opacity, dx: leave.dx })
    + steps(3, 1 - span(t, dur - 0.4, dur))
    + headline('Publish, and every member *can see instantly.*', { opacity: Math.min(wordsIn(t, dur), 1 - swap) })
    + headline('Export a page to print *for every club.*', { opacity: Math.min(ease(span(t, K.pdf + 0.05, K.pdf + 0.45)), span(dur - t, 0, 0.25)), band: false })
}
