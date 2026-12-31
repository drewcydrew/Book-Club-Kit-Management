// Scene 2, "Define": the year and the kits are set up (the months on the wall, the kits on the shelf), and the
// person who runs the clubs sends each club its link.
// Every time here comes from timeline.json (K), and `rec` turns a time in the recording into a time in this scene.
scenes.define = (t, { dur, screens: shots = {}, segs = {}, K = {} }) => {
  const who = 'gold', c = PEOPLE[who].colour, d = BIG
  const rec = take => r => recAt(segs.monitor, r, take)
  // The pointer in the recording (1600 x 1000 points): a club, then Copy link.
  const ptr = pointerAt([[0, 700, 420], [1.4, 700, 420], [1.9, 450, 333], [3.4, 450, 333], [4.4, 1310, 445], [40, 1310, 445]], t, rec('invite'))
  const CLICKS = [K.open, K.copy]
  const look = glance(t, K.copy + 0.2, 1.3)
  // On the wall: the year, month by month, and the shelf of kits.
  const X = 292, Y = 36, W = 330
  const months = 'JFMAMJJASOND'.split('').map((m, i) => {
    const x = X + 2 + (i % 6) * 55, y = Y + Math.floor(i / 6) * 50
    return `<g transform="translate(${x + 25} ${y + 21})"><rect x="-25" y="-21" width="50" height="42" rx="8" fill="${PAL.cream}"/><rect x="-25" y="-21" width="50" height="13" rx="6" fill="${c}"/>
      <text x="0" y="13" text-anchor="middle" font-family="Schibsted Grotesk" font-weight="700" font-size="19" fill="#2a2158">${m}</text></g>`
  }).join('')
  const shelf = kitShelf(X, Y + 112, W, 1, 3, 0, 0.72)
  const desk = deskRoom(who, t, { src: shots.monitor, ptr, click: taps(t, CLICKS), look, lean: Math.max(...CLICKS.map(m => glance(t, m - 0.5, 0.9))), hop: hopAt(t, K.copy + 0.5, 12), back: months + shelf })
  // The link goes out to each club's members: three of them leave the screen for the next scene.
  const from = [d.x + 1310 * d.scale, d.y + 445 * d.scale]
  const links = ['teal', 'coral', 'pink'].map((name, i) => {
    const at = K.copy + 0.25 + i * 0.22, f = span(t, at, at + 1.2)
    if (f <= 0 || f >= 1) return ''
    const p = arcAt(from, [2050, 180 + i * 190], ease(f), 170 - i * 60), col = PEOPLE[name].colour, k = settle(span(f, 0, 0.3))
    return linkPill(col, p[0], p[1], { scale: k, rot: -8 + 10 * f })
  }).join('')
  const main = pass(t, dur), late = pass(t, dur, { late: LATE.device }), leave = pass(t, dur, { enter: false })
  const lens = (rect, from, to, o) => svg(loupe(shots.monitor, 'desk', d, rect, { colour: c, k: win(t, from, to), ...o }))
  return group(svg(desk.room), main)
    + group(svg(beam(desk.from, bigEdge(d), c)), { opacity: Math.min(leave.opacity, ease(span(t, 0.7, 1.1))), dx: leave.dx })
    + group(device('desk', 'monitor', { ...d, glow: c, src: shots.monitor })
      + lens([1240, 296, 352, 186], K.copy + 0.3, dur - 0.3, { mag: 1.5, dx: -90, dy: 60 }), late) + svg(layerG('extras', links))
    + steps(0, ease(span(t, 0.3, 0.8)))
    + headline('Set up your kits, add your clubs, *then send them an invite.*', { opacity: wordsIn(t, dur) })
}
