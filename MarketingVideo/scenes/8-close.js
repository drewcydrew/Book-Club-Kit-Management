// Scene 9, "Close": the librarian with the schedule in the app; one member gets it as a printed page, another sees it
// on their phone; both hold their kits. K holds the timed moments from timeline.json (give, lit, hop, address).
scenes.close = (t, { dur, screens: shots = {}, K = {} }) => {
  const feet = 800, X = 900, S = 1.25, c = PEOPLE.gold.colour
  // the librarian, in the middle, using the app on a tablet
  const a = ease(span(t, 0, 0.4)), hop = hopAt(t, K.hop, 26), tab = [128, -300]
  const at = [X + S * tab[0], feet + S * tab[1]]
  let art = `<circle cx="${at[0]}" cy="${at[1]}" r="230" fill="${c}" opacity="${(0.3 * a).toFixed(3)}" filter="url(#soft)"/>` + shadow(X + 6, feet + 4, 140 * a)
    + person('gold', { x: X, y: feet + (1 - a) * 40, opacity: a, scale: S, lean: 2, hop, nod: 6 - 8 * glance(t, K.give - 0.2, 1.2),
      held: handTablet(tab[0], tab[1], -6, 1, { src: shots.tablet, k: 2.1, wide: true }), far: [60, -236], near: [24, -232] })
  // on the left, a member who gets a printed page; on the right, one who sees it on their phone. Both hold their kit.
  const s = 0.9, L = 380, R = 1560
  const b = i => ease(span(t, 0.12 + i * 0.12, 0.6 + i * 0.12)), jump = hopAt(t, K.hop, 20)
  const go = ease(span(t, K.give, K.give + 0.75)), got = span(t, K.give + 0.6, K.give + 0.9)
  const to = [L + s * 118, feet - s * 250], p = arcAt([at[0] - 60, at[1]], to, go, 170)
  art += shadow(L + 6, feet + 4, 96 * b(0)) + person('teal', { x: L, y: feet + (1 - b(0)) * 40, opacity: b(0), scale: s, lean: 1, hop: jump, nod: -8 * got, near: [64, lerp(-196, -236, got)] })
    + kitBag(PEOPLE.teal.colour, L - s * 78, feet - s * 150 - jump, { scale: 0.8 * b(0), rot: -5, opacity: b(0) })
  const sheet = go <= 0 ? '' : pdfPage(0, p[0], p[1] - (go >= 1 ? jump : 0), { scale: lerp(0.12, 0.42, settle(go)), rot: lerp(-18, -4, go), h: 520, opacity: Math.min(1, go * 4) })
  const on = ease(span(t, K.lit - 0.1, K.lit + 0.3)), ph = [R - s * 92, feet - s * 296], out = ease(span(t, K.give + 0.1, K.lit)), steps = 14
  let pulses = ''
  for (let n = 1; n <= steps; n++) if (n / steps <= out) { const [px, py] = arcAt([at[0] + 150, at[1] - 40], ph, n / steps, 90); pulses += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${5 + 3 * (n / steps)}" fill="${PEOPLE.coral.colour}" opacity="${(0.9 * (1 - span(t, K.lit + 0.4, K.lit + 1.4))).toFixed(3)}"/>` }
  art += shadow(R + 6, feet + 4, 96 * b(1)) + `<circle cx="${ph[0]}" cy="${ph[1]}" r="${90 + on * 30}" fill="${PEOPLE.coral.colour}" opacity="${(0.34 * on * b(1)).toFixed(3)}" filter="url(#soft)"/>`
    + `<g transform="translate(${2 * R} 0) scale(-1 1)">` + person('coral', { x: R, y: feet + (1 - b(1)) * 40, opacity: b(1), scale: s, lean: 2, hop: jump, nod: 8 * on,
      held: handTablet(92, -296, -8, on, { src: on > 0.5 ? shots.phone : null, k: 1.5, wide: 'phone' }), near: [112, -244] }) + '</g>'
    + kitBag(PEOPLE.coral.colour, R + s * 84, feet - s * 150 - jump, { scale: 0.8 * b(1), rot: 5, opacity: b(1) })
  const pop = settle(span(t, 0.24, 0.8)), pill_ = span(t, K.address, K.address + 0.45)
  return group(svg(art + layerG('extras', pulses + sheet)), pass(t, dur, { exit: false })) + logoTile(960, 130, 150, { scale: 0.6 + 0.4 * pop, opacity: Math.min(1, pop * 2) })
    + headline('A clear, fair schedule, *ready to hand out.*', { y: 902, size: 70, opacity: ease(span(t, 0.7, 1.3)), band: false })
    + pill('bookclubparadise.app', 1008, { opacity: Math.min(1, pill_ * 3), scale: 0.9 + 0.1 * settle(pill_) })
}
