// Scene 1, "Questions": every club has a question, and the spreadsheet can't answer them; then the sheet folds up
// into the app, and the librarian holds one clear schedule, with the same schedule in the app on a phone beside it.
// Times come from timeline.json (K: flip, logo, page, phone, hop).
const QUESTIONS = ['Why did they get it first?', "Where's our kit?", 'When do we meet?', "Didn't we read this?", 'Who has it now?']
scenes.opening = (t, { dur, screens: shots = {}, K = {} }) => {
  // ---- the problem: questions pile up around a spreadsheet, and its cells turn red
  const sheet = [1270, 440], logo = [960, 150], feet = 850
  const off = span(t, K.flip, K.flip + 0.5), gone = off * off
  const tints = [PAL.teal, PAL.coral, PAL.pink, '#8f6fd6', '#4fb3c9']
  const spots = [[-330, -250], [230, -290], [-420, 20], [330, -40], [-120, 250]]
  const starts = [[-300, 200], [2200, 60], [-300, 700], [2200, 500], [900, 1200]]
  let asks = '', red = 0
  spots.forEach((spot, k) => {                                                // a question every 0.6 s, each turning more cells red
    const land = 0.7 + k * 0.6, f = span(t, land - 0.5, land), at = [sheet[0] + spot[0], sheet[1] + spot[1]]
    if (f <= 0) return
    const [x, y] = arcAt(starts[k], at, easeOut(f), 100), drop = span(t, K.flip - 0.1 + k * 0.04, K.flip + 0.3 + k * 0.04)
    asks += bubble(tints[k], x, y + 260 * drop * drop, QUESTIONS[k], { rot: ((k * 37) % 9) - 4 + (1 - f) * 20, scale: 1.15 * (0.9 + 0.1 * settle(span(t, land - 0.1, land + 0.3))), opacity: 1 - drop, tail: k % 2 ? 1 : -1 })
    red += 8 * span(t, land - 0.05, land + 0.2)
  })
  const worry = ease(span(t, 1.2, 3.4)), shake = Math.sin(t * 34) * 0.5 * red / 40
  const S = 1.25, seat = [400, feet]
  const staff = `<g transform="translate(${seat[0]} ${seat[1]}) scale(${S})">` + shadow(40, 4, 190)
    + `<rect x="-96" y="-400" width="70" height="250" rx="30" fill="#2a2158"/><rect x="-80" y="-190" width="190" height="34" rx="17" fill="#2a2158"/><rect x="-8" y="-160" width="16" height="150" fill="#1d1740"/><rect x="-70" y="-14" width="140" height="14" rx="7" fill="#1d1740"/>`
    + person('gold', { pose: 'sit', lean: 4 + 5 * worry, nod: 4 - 16 * (1 - worry) * glance(t, 0.5, 1.6) + 12 * worry, far: [104, -205], near: [lerp(142, 64, worry), lerp(-202, -318, worry)] })
    + `<rect x="115" y="-284" width="340" height="24" rx="8" fill="${PAL.cream}"/><rect x="345" y="-260" width="22" height="260" fill="#d9cfbd"/><rect x="141" y="-294" width="96" height="10" rx="5" fill="#c9d0ce"/></g>`
  // ---- the answer: the sheet folds up and becomes the app, and one clear schedule comes down to the librarian
  const fold = ease(span(t, K.flip - 0.1, K.logo)), [sx, sy] = arcAt(sheet, logo, fold, 80)
  const page_ = spreadsheet(sx, sy, { red, rot: -3 + shake + fold * 24, scale: lerp(1, 0.2, fold), opacity: 1 - span(t, K.logo - 0.12, K.logo + 0.05) })
  const X = 700, a = ease(span(t, K.flip - 0.05, K.flip + 0.45)), slide = (1 - easeOut(span(t, K.flip - 0.05, K.flip + 0.55))) * 260
  const down = ease(span(t, K.logo + 0.15, K.page)), got = span(t, K.page - 0.15, K.page + 0.15), hop = hopAt(t, K.hop, 22)
  const hold = [1140, 530], at = arcAt([logo[0], logo[1] + 60], hold, down, -60)
  const librarian = a <= 0 ? '' : `<g transform="translate(${slide.toFixed(2)} 0)" opacity="${a.toFixed(3)}">` + shadow(X + 10, feet + 4, 150)
    + person('gold', { x: X, y: feet, scale: 1.3, lean: 2, hop, nod: -12 * got + 6 * glance(t, K.hop + 0.4, 1.2), near: [lerp(70, 150, got), lerp(-230, -300, got)], far: [lerp(40, 120, got), lerp(-220, -250, got)] }) + '</g>'
  const sheetOut = down <= 0 ? '' : pdfPage(0, at[0], at[1] - hop * 0.5, { scale: lerp(0.15, 1, settle(down)), rot: lerp(-16, 3, down), opacity: Math.min(1, down * 4), h: 540 })
  // the same schedule, in the app on a phone
  const ph = { x: 1440, y: 262, scale: 0.6 }, up = settle(span(t, K.phone, K.phone + 0.5))
  const phone = up <= 0 ? '' : group(device('phone', 'phone', { ...ph, glow: PAL.teal, src: shots.phone }), { opacity: Math.min(1, up * 3), dy: (1 - Math.min(1, up)) * 70 - hop * 0.3 })
  const pop = settle(span(t, K.logo, K.logo + 0.5)), swap = ease(span(t, K.flip - 0.3, K.flip))
  return group(svg(staff), { opacity: Math.min(ease(t / 0.5), 1 - off), dx: -PUSH * gone })
    + group(svg(page_ + asks), { opacity: ease(t / 0.5) })
    + group(svg(librarian + layerG('extras', sheetOut)) + phone + logoTile(logo[0], logo[1], 170, { scale: 0.6 + 0.4 * pop, opacity: Math.min(1, pop * 2) }), pass(t, dur, { enter: false }))
    + headline('Managing book clubs. *One complicated spreadsheet?*', { opacity: Math.min(ease(span(t, 0.4, 1.0)), 1 - swap), bandOpacity: ease(t / 0.6) })
    + headline('Or a clear, fair schedule *you can stand behind.*', { opacity: Math.min(ease(span(t, K.flip + 0.1, K.flip + 0.5)), span(dur - t, 0, 0.25)), band: false })
}
