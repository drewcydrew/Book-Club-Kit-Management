import type { ReactNode } from 'react';

export type StickyRow = { key: string; height: number; first: ReactNode; cells: ReactNode };

// A table whose header row and first column stay in view. It scrolls itself, so it needs a parent with a set height.
export type StickyGridProps = {
  firstWidth: number; contentWidth: number; headerHeight: number;
  corner: ReactNode; header: ReactNode; rows: StickyRow[];
  // Drawn over the cells, measured from the top left cell.
  overlay?: ReactNode;
  // Scrolls so this point of the cells is in view. Change `key` to scroll again.
  target?: { key: string; x: number; y: number } | null;
  onViewportWidth?: (width: number) => void;
};
