// Post-processing for the marketing promo: eased zooms on the moments that matter, and crossfades where the picture changes.

export const promoFps = 25;
export const crossfadeSeconds = 0.6;
const transitions = ['slideleft', 'wipeup', 'circleopen', 'smoothright', 'slideup', 'fade'];

// A zoom pushes in on a point of the footage and back out: `in`/`out` are frames of the video it applies to, `x`/`y` the
// point in that video's pixels, and `scale` the magnification at its height.
export type Zoom = { in: number; out: number; x: number; y: number; scale: number };
// Frames spent easing in and out of each zoom; a short zoom eases over half its length.
const zoomRamp = 20;
// zoompan places its window on whole pixels, which judders on slow moves; working at twice the size halves the steps.
const zoomOversample = 2;

// Overlapping zooms keep the earlier one, so the camera never jumps between two points mid-zoom.
export function keptZooms(zooms: Zoom[]): Zoom[] {
  const kept: Zoom[] = [];
  for (const zoom of [...zooms].sort((a, b) => a.in - b.in)) {
    if (zoom.out - zoom.in >= 2 && zoom.scale > 1 && (!kept.length || zoom.in >= kept[kept.length - 1].out)) kept.push(zoom);
  }
  return kept;
}

// A filter that eases into each zoom, holds, and eases out, panning from the centre toward the zoom's point as it goes.
// Returns null when there is nothing to zoom, so the video can be copied as it is.
export function zoomGraph(zooms: Zoom[], width: number, height: number): string | null {
  const kept = keptZooms(zooms);
  if (!kept.length) return null;
  const k = zoomOversample;
  // Smootherstep (6u⁵ − 15u⁴ + 10u³) of the distance into the zoom from its nearer end: it starts and settles gently,
  // so a push in reads as a camera move rather than a snap.
  const ease = (zoom: Zoom) => {
    const ramp = Math.max(1, Math.min(zoomRamp, Math.floor((zoom.out - zoom.in) / 2)));
    const u = `clip(min(on-${zoom.in},${zoom.out}-on)/${ramp},0,1)`;
    return `(${u}*${u}*${u}*(${u}*(6*${u}-15)+10))`;
  };
  const pick = (fallback: string, value: (zoom: Zoom) => string) =>
    kept.reduceRight((rest, zoom) => `if(between(on,${zoom.in},${zoom.out}),${value(zoom)},${rest})`, fallback);
  const z = pick('1', (zoom) => `1+${(zoom.scale - 1).toFixed(4)}*${ease(zoom)}`);
  const cx = pick(String((width * k) / 2), (zoom) => `${(width * k) / 2}+${((zoom.x - width / 2) * k).toFixed(1)}*${ease(zoom)}`);
  const cy = pick(String((height * k) / 2), (zoom) => `${(height * k) / 2}+${((zoom.y - height / 2) * k).toFixed(1)}*${ease(zoom)}`);
  return `scale=${width * k}:${height * k}:flags=lanczos,zoompan=z='${z}':x='clip(${cx}-iw/zoom/2,0,iw-iw/zoom)':y='clip(${cy}-ih/zoom/2,0,ih-ih/zoom)':d=1:s=${width}x${height}:fps=${promoFps}`;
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
