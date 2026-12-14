import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import type { CatalogRow } from '../../domain/catalog-list';

// With a title open, the arrow keys step through the titles. In a gallery, up and down move by a whole row.
export function useArrowSelect({ rows, selectedId, columns = 1, onSelect, onMove }: {
  rows: CatalogRow[]; selectedId: string | null; columns?: number; onSelect: (titleId: string) => void; onMove: (index: number) => void;
}) {
  const latest = useRef({ rows, selectedId, columns, onSelect, onMove });
  useEffect(() => { latest.current = { rows, selectedId, columns, onSelect, onMove }; });
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (event: KeyboardEvent) => {
      const { rows: current, selectedId: open, columns: across, onSelect: select, onMove: move } = latest.current;
      const steps: Record<string, number> = { ArrowDown: across, ArrowUp: -across, ...(across > 1 ? { ArrowRight: 1, ArrowLeft: -1 } : null) };
      const step = steps[event.key];
      const focus = document.activeElement;
      if (!step || !open || event.defaultPrevented || document.querySelector('[role="dialog"],[role="menu"]')) return;
      if (focus?.matches('input,textarea') || focus?.closest('[role="region"] [role="button"]')) return;
      const index = current.findIndex((row) => row.title.id === open);
      const next = index + step;
      if (index < 0 || next < 0 || next >= current.length) return;
      event.preventDefault();
      select(current[next].title.id);
      move(next);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}
