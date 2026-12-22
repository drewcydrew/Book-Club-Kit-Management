// Scene 3, "Gather": a club member at home with a phone, on the Preferences screen. Each title they add joins the
// ranking tray at the bottom; then they open the ranking and drag one to first place.
// Every time here comes from timeline.json: K holds the named moments (each on a beat of the music), and `rec`
// turns any other time in the recording into a time in this scene.
scenes.gather = (t, { dur, screens: shots = {}, segs = {}, K = {} }) => {
  const P = ROOM, who = 'teal', c = PEOPLE[who].colour, s = 1.45, seat = [250, 742]
  const bob = Math.sin(t * 1.6) * 2
  // The phone in the hand shows the same recording as the big one, and the thumb follows the recording's taps.
  const rec = r => recAt(segs.phone, r)
  // Where things are in the recording, in its 414 x 896 points: the first cover, the places in the tray, the tray's
  // heading, and the drag handles of the last and first rows.
  const ADD = [112, 405], SLOT = [[40, 800], [97, 800], [152, 800], [208, 800], [264, 800]]
  const path = [[0, 207, 520], [1.9, 207, 520], [2.4, ...ADD], [6.7, ...ADD], [8.7, 207, 743], [9.6, 207, 743], [10.9, 367, 677], [11.1, 367, 677], [12.6, 362, 265], [13.9, 362, 265], [40, 362, 265]]
  const [u, v] = pointerAt(path, t, rec)
  const ADDS = [K.add1, K.add2, K.add3], PRESS = [...ADDS, K.open, K.lift, K.drop], down = Math.max(taps(t, [...ADDS, K.open]), span(t, K.lift - 0.1, K.lift) * (1 - span(t, K.drop, K.drop + 0.15)))
  const tab = [126, -250], tilt = -10, k = 1.05
  const tip = onHandTablet(tab[0], tab[1] - bob, tilt, k, u, v, 'phone'), hand = [tip[0] + 16 - 3 * down, tip[1] + 22 - 4 * down]
  // They lean in for each tap, look up at the result, and bounce in the chair when the ranking is done.
  const look = Math.max(glance(t, K.add3 + 0.3, 1.3), glance(t, K.drop + 0.3, 1.4), glance(t, K.card + 0.05, 1.3))
  const lean = Math.max(...PRESS.map(m => glance(t, m - 0.4, 0.8)))
  const arrive = easeOut(span(t, LATE.person, LATE.person + 0.5))
  const glow = `<circle cx="505" cy="250" r="190" fill="${PAL.gold}" opacity=".16" filter="url(#soft)"/>`
  const lamp = `<rect x="499" y="250" width="12" height="440" fill="#0c3a41"/><rect x="455" y="676" width="100" height="14" rx="7" fill="#0c3a41"/><path d="M455,250 L555,250 L530,160 L480,160 Z" fill="${PAL.cream}"/>`
  const chairBack = `<rect x="${seat[0] - 130}" y="${seat[1] - 440}" width="120" height="400" rx="54" fill="#6a3aa0"/><rect x="${seat[0] - 120}" y="${seat[1] - 150}" width="250" height="130" rx="30" fill="#5a2f8c"/>
    <rect x="${seat[0] - 104}" y="${seat[1] - 24}" width="24" height="24" fill="#2a2158"/><rect x="${seat[0] + 84}" y="${seat[1] - 24}" width="24" height="24" fill="#2a2158"/>`
  const armRest = `<rect x="${seat[0] - 96}" y="${seat[1] - 262}" width="200" height="70" rx="34" fill="#7b46b8"/>`
  const room = bookcase(-30, 40, 400, 330, 2, 23) + glow + lamp + `<rect x="0" y="690" width="${P.w}" height="120" fill="${PAL.night}"/>`
    + `<g transform="translate(${((1 - arrive) * -150).toFixed(2)} 0)" opacity="${span(t, LATE.person, LATE.person + 0.2).toFixed(3)}">` + shadow(seat[0] + 20, seat[1] + 4, 200) + chairBack
    + person(who, { x: seat[0], y: seat[1] - 40, scale: s, pose: 'sit', bob, lean: 2 + 2.5 * lean, nod: 8 - 16 * look, hop: hopAt(t, K.card + 0.05, 9),
      held: handTablet(tab[0], tab[1] - bob, tilt, 1, { src: shots.phone, k, wide: 'phone' }), far: [104, -196 - bob], near: hand, point: tip }) + armRest + '</g>'
  const d = { x: 1100, y: 122, scale: 0.84 }, at = ([x, y]) => [d.x + x * d.scale, d.y + y * d.scale]
  const tx = P.x + seat[0] + s * tab[0], ty = P.y + seat[1] - 40 + s * tab[1]
  // Each added title is followed down the screen, from its cover to its place in the tray.
  let marks = ''
  ADDS.forEach((m, i) => {
    const f = span(t, m + 0.05, m + 0.5), ring = span(t, m + 0.4, m + 1.0), to = at(SLOT[i + 2])
    if (f > 0 && f < 1) { const p = arcAt(at(ADD), to, ease(f), 120); marks += `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${(13 * Math.sin(Math.PI * Math.min(1, f + 0.15)) + 4).toFixed(1)}" fill="${c}"/>` }
    if (ring > 0 && ring < 1) marks += `<rect x="${to[0] - 24 - 16 * ring}" y="${to[1] - 34 - 16 * ring}" width="${48 + 32 * ring}" height="${68 + 32 * ring}" rx="10" fill="none" stroke="${c}" stroke-width="${9 * (1 - ring)}" opacity="${1 - ring}"/>`
  })
  const won = span(t, K.drop + 0.1, K.drop + 0.8), first = at([207, 265])
  if (won > 0 && won < 1) marks += `<rect x="${first[0] - 164 - 20 * won}" y="${first[1] - 40 - 20 * won}" width="${328 + 40 * won}" height="${80 + 40 * won}" rx="16" fill="none" stroke="${PAL.gold}" stroke-width="${11 * (1 - won)}" opacity="${1 - won}"/>`
  // The link from the library arrives on their phone, and they look down at it.
  const here = span(t, 0.3, 1.05), landed = span(t, 1.05, 1.7), lp = arcAt([-160, 540], [tx + 6, ty], ease(here), 30)
  const link = (here > 0 && landed < 1 ? linkPill(c, lp[0], lp[1], { scale: (0.95 - 0.5 * here) * (1 - landed), rot: -14 * (1 - here), opacity: 1 - landed }) : '')
    + (landed > 0 && landed < 1 ? `<circle cx="${tx + 6}" cy="${ty}" r="${40 + 90 * landed}" fill="none" stroke="${c}" stroke-width="${9 * (1 - landed)}" opacity="${1 - landed}"/>` : '')
  const cam = track([[0, 1, 960, 540], [0.8, 1, 960, 540], [2.0, 1.1, 930, 470], [K.card - 1.4, 1.1, 930, 470], [K.card - 0.4, 1, 960, 540]], t)
  // The finished ranking leaves the phone as a card in this person's colour; another member's card joins it,
  // and both speed away to the library.
  const cardAt = (time, from, rest, at) => {
    const b = span(time, at, at + 0.45), g = span(time, K.cardGoes, dur - 0.1) ** 2
    return [arcAt(arcAt(from, rest, easeOut(b), 60), [2060, -160], g, -120), b, g]
  }
  const card = (name, from, rest, at, tiltBy) => {
    const [p, born, go] = cardAt(t, from, rest, at), [was] = cardAt(t - 0.04, from, rest, at)
    return stretch(listCard(name, p[0], p[1], { scale: settle(born) * (1.15 - 0.3 * go), rot: tiltBy + go * 30, opacity: Math.min(1, born * 4) }), p, was)
  }
  const cards = card('coral', [915, -200], [925, 560], K.friend, 7) + card(who, [d.x + 174, 520], [915, 330], K.card, -8)
  const main = pass(t, dur), leave = pass(t, dur, { enter: false })
  return camera(cam, group(svg(panel(P.x, P.y, P.w, P.h, '#0f4a52', room)), main)
    + group(svg(beam([[tx + 44, ty - 92], [tx + 54, ty + 92]], [[d.x - 12, d.y - 34], [d.x - 12, d.y + 896 * d.scale + 12]], c)), { opacity: Math.min(leave.opacity, ease(span(t, 0.7, 1.1))), dx: leave.dx })
    + group(device('phone', 'phone', { ...d, glow: c, src: shots.phone })
      + svg(layerG('device', marks) + loupe(shots.phone, 'phone', d, [0, 726, 414, 122], { mag: 1.5, colour: c, dx: 0, dy: -60, k: win(t, K.add3 + 0.6, K.open - 0.15) })
        + loupe(shots.phone, 'phone', d, [8, 212, 398, 214], { mag: 1.4, colour: PAL.gold, dx: 0, dy: 60, k: win(t, K.drop + 0.8, K.card - 0.2) })), pass(t, dur, { late: LATE.device })) + svg(layerG('extras', cards + link)))
    + steps(1)
    + headline('Every member picks and ranks, *right from their phone.*', { opacity: wordsIn(t, dur) })
}
