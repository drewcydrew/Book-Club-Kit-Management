// How far to scroll each frame while something is dragged near the top or bottom of a list: faster closer to the edge.
export function edgeScrollStep(y: number, top: number, bottom: number): number {
  const zone = Math.min(80, (bottom - top) / 4);
  const inside = Math.min(y - top, bottom - y);
  if (zone <= 0 || inside >= zone) return 0;
  const speed = Math.ceil(12 * Math.min(1, (zone - inside) / zone));
  return y - top < bottom - y ? -speed : speed;
}

export type GridRect = { left: number; top: number; width: number; height: number };

// Picks the grid slot under the pointer, or the nearest slot when the pointer is between or outside cards.
export function rankingGridTarget(rects: readonly (GridRect | undefined)[], from: number, x: number, y: number): number {
  let target = from;
  let best = Infinity;
  rects.forEach((rect, index) => {
    if (!rect) return;
    if (x >= rect.left && x <= rect.left + rect.width && y >= rect.top && y <= rect.top + rect.height) {
      best = -1;
      target = index;
      return;
    }
    if (best === -1) return;
    const distance = Math.hypot(x - (rect.left + rect.width / 2), y - (rect.top + rect.height / 2));
    if (distance < best) {
      best = distance;
      target = index;
    }
  });
  return target;
}
