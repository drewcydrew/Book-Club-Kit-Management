// Scene 2, "Define": the person who runs the clubs sets the year up: a plan, a kit for the shelf, and a link for each club.
// Every time here comes from timeline.json (K), and `rec` turns a time in a recording into a time in this scene.
scenes.define = (t, { dur, screens: shots = {}, segs = {}, K = {} }) => {
  const who = 'gold', c = PEOPLE[who].colour, d = BIG
  const rec = take => r => recAt(segs.monitor, r, take)
  // The pointer in each recording (1600 x 1000 points): New plan, its name, Create plan; the kit's barcode and Save kit; a club and Copy link.
  const ptr = t < K.add - 0.5 ? pointerAt([[0, 1450, 670], [1.5, 1450, 670], [1.9, 1330, 160], [3.2, 1330, 160], [3.8, 800, 395], [5.8, 800, 395], [6.5, 570, 665], [40, 570, 665]], t, rec('plan'))
    : t < K.open - 0.25 ? pointerAt([[0, 1100, 420], [3.0, 1100, 420], [3.4, 1480, 130], [10.0, 580, 480], [12.3, 580, 480], [12.7, 1010, 480], [13.6, 1010, 480], [14.4, 520, 722], [40, 520, 722]], t, rec('kit'))
      : pointerAt([[0, 700, 420], [1.4, 700, 420], [1.9, 450, 333], [3.4, 450, 333], [4.4, 1310, 445], [40, 1310, 445]], t, rec('invite'))
  const CLICKS = [K.new, K.create, K.add, K.save, K.open, K.copy]
  const look = Math.max(glance(t, K.create + 0.2, 1.3), glance(t, K.save + 0.2, 1.3), glance(t, K.copy + 0.2, 1.3))
  // On the wall: the year, month by month, once the plan exists; and the shelf, which gains a kit.
  const X = 292, Y = 36, W = 330, made = span(t, K.create, K.create + 1.0)
  const months = 'JFMAMJJASOND'.split('').map((m, i) => {
    const k = settle(span(made, i / 16, i / 16 + 0.25)), x = X + 2 + (i % 6) * 55, y = Y + Math.floor(i / 6) * 50
    return k <= 0 ? '' : `<g transform="translate(${x + 25} ${y + 21}) scale(${k.toFixed(3)})" opacity="${Math.min(1, k * 3).toFixed(3)}"><rect x="-25" y="-21" width="50" height="42" rx="8" fill="${PAL.cream}"/><rect x="-25" y="-21" width="50" height="13" rx="6" fill="${c}"/>
      <text x="0" y="13" text-anchor="middle" font-family="Schibsted Grotesk" font-weight="700" font-size="19" fill="#2a2158">${m}</text></g>`
  }).join('')
  const saved = span(t, K.save, K.save + 0.45), sy = Y + 112
  const shelf = kitShelf(X, sy, W, 1, 3, saved > 0 ? 2 + saved : 0, 0.72, saved > 0 ? -1 : 2)
    + (saved > 0 && saved < 1 ? `<circle cx="${X + 2.5 * W / 3}" cy="${sy + 60}" r="${20 + 70 * saved}" fill="none" stroke="${PAL.gold}" stroke-width="${7 * (1 - saved)}" opacity="${1 - saved}"/>` : '')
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
      + lens([386, 236, 640, 196], K.create + 0.5, K.add - 0.55, { mag: 1.3, dx: 40, dy: 110 })
      + lens([1240, 396, 352, 164], K.save + 0.5, K.open - 0.3, { mag: 1.5, dx: -90, dy: 30 })
      + lens([1240, 296, 352, 186], K.copy + 0.3, dur - 0.3, { mag: 1.5, dx: -90, dy: 60 }), late) + svg(layerG('extras', links))
    + steps(0, ease(span(t, 0.3, 0.8)))
    + headline('Set up your year and your kits, *then invite every club.*', { opacity: wordsIn(t, dur) })
}
