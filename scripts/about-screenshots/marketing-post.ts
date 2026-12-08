// Post-processing for the marketing promo: a punch-in zoom on each click, then crossfades where the picture changes.

export const promoFps = 25;
export const zoomFrames = 30;
export const crossfadeSeconds = 0.6;
const zoomStrength = 0.15;
const transitions = ['slideleft', 'wipeup', 'circleopen', 'smoothright', 'slideup', 'fade'];

export type ZoomWindow = { from: number; to: number; x: number; y: number };

// A click inside an earlier zoom is skipped, so the camera never jumps between two focal points mid-zoom.
export function zoomFilter(windows: ZoomWindow[], frameWidth: number, frameHeight: number): string {
  const kept: ZoomWindow[] = [];
  for (const window of [...windows].sort((a, b) => a.from - b.from)) {
    if (!kept.length || window.from >= kept[kept.length - 1].to) kept.push(window);
  }
  const pick = (fallback: string, value: (window: ZoomWindow) => string) =>
    kept.reduceRight((rest, window) => `if(between(on,${window.from},${window.to}),${value(window)},${rest})`, fallback);
  const zoom = pick('1', (window) => `1+${zoomStrength}*sin(PI*(on-${window.from})/${window.to - window.from})`);
  const x = pick(String(frameWidth / 2), (window) => String(window.x));
  const y = pick(String(frameHeight / 2), (window) => String(window.y));
  return `zoompan=z='${zoom}':x='clip(${x}-iw/zoom/2,0,iw-iw/zoom)':y='clip(${y}-ih/zoom/2,0,ih-ih/zoom)':d=1:s=${frameWidth}x${frameHeight}:fps=${promoFps}`;
}

// Each cut holds the frame before it, so that frame crossfades into the frame after it. The picture therefore slides or wipes between a page and a card.
// Each cut's offset equals its own time, so the timeline is unchanged apart from the overlap.
export function crossfadeGraph(cuts: number[], total: number): { filter: string; output: string } {
  const points = [0];
  for (const cut of cuts) if (cut - points[points.length - 1] > 0.1 && total - cut > 0.1) points.push(cut);
  points.push(total);
  const pieces = points.length - 1;
  const parts: string[] = [];
  // The input can feed only one filter, so it is split once per piece.
  const sources = pieces === 1 ? ['[0:v]'] : Array.from({ length: pieces }, (_, k) => `[s${k}]`);
  if (pieces > 1) parts.push(`[0:v]split=${pieces}${sources.join('')}`);
  for (let k = 0; k < pieces; k++) {
    const last = k === pieces - 1;
    const trim = last ? `trim=start=${points[k]}` : `trim=start=${points[k]}:end=${points[k + 1]}`;
    const hold = last ? '' : `,tpad=stop_mode=clone:stop_duration=${crossfadeSeconds}`;
    parts.push(`${sources[k]}${trim},setpts=PTS-STARTPTS${hold}[p${k}]`);
  }
  let label = 'p0';
  for (let k = 1; k < pieces; k++) {
    const next = k === pieces - 1 ? 'v' : `x${k}`;
    parts.push(`[${label}][p${k}]xfade=transition=${transitions[(k - 1) % transitions.length]}:duration=${crossfadeSeconds}:offset=${points[k]}[${next}]`);
    label = next;
  }
  return { filter: parts.join(';'), output: pieces === 1 ? '[p0]' : '[v]' };
}
