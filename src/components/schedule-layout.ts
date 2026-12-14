// Measured beside the navigation rail, so the desktop layout starts at a 1200px window.
export const SCHEDULE_DESKTOP_WIDTH = 1020;
export const SCHEDULE_CLUB_WIDTH = 168;
export const SCHEDULE_HEADER_HEIGHT = 32;

// Covers shows each book's cover; compact fits several times as many clubs on a screen.
export type ScheduleDensity = 'covers' | 'compact';

// The narrower club column on a phone leaves room for two or three months.
export function scheduleClubWidth(wide: boolean) {
  return wide ? SCHEDULE_CLUB_WIDTH : 128;
}

const compactCoverHeight = 42;

// Narrow compact cells show the title alone, so a year still fits across a laptop.
export function scheduleShowsCover(cellWidth: number, density: ScheduleDensity) {
  return density === 'covers' || cellWidth >= 108;
}

export function scheduleCoverHeight(cellWidth: number, density: ScheduleDensity = 'covers') {
  return density === 'compact' ? compactCoverHeight : cellWidth * 1.5;
}

// Fixed so the club column and the scrolling rows stay aligned, and highlight path stops can be computed.
export function scheduleRowHeight(cellWidth: number, density: ScheduleDensity = 'covers') {
  return density === 'compact' ? 50 : scheduleCoverHeight(cellWidth) + 34;
}

export function scheduleRowGap(density: ScheduleDensity) {
  return density === 'compact' ? 6 : 12;
}

// The middle of a meeting's cover, measured from the top left meeting of the grid.
export function scheduleStop(column: number, row: number, cellWidth: number, gap: number, density: ScheduleDensity) {
  return {
    x: column * (cellWidth + gap) + (density === 'compact' ? 18 : cellWidth / 2),
    y: row * (scheduleRowHeight(cellWidth, density) + scheduleRowGap(density)) + (density === 'compact' ? scheduleRowHeight(cellWidth, density) : scheduleCoverHeight(cellWidth)) / 2,
  };
}

// Twelve months fit beside the club column on a desktop; a phone scrolls sideways.
export function scheduleGridSizing(containerWidth: number, wide: boolean, density: ScheduleDensity = 'covers') {
  const compact = density === 'compact';
  if (!wide) return { cellWidth: compact ? 116 : 96, gap: 8 };
  const gap = 6;
  const [min, max, unmeasured] = compact ? [78, 190, 110] : [72, 112, 84];
  const cellWidth = containerWidth > 0
    ? Math.max(min, Math.min(max, Math.floor((containerWidth - SCHEDULE_CLUB_WIDTH - 12 * gap) / 12)))
    : unmeasured;
  return { cellWidth, gap };
}
