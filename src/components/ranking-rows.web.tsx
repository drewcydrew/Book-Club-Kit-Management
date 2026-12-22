/// <reference types="expo/types" />
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { rankingGridTarget } from './ranking-layout';
import { RankingRow } from './ranking-row';
import type { RankingListProps } from './ranking-types';
import { useTheme } from '../theme/theme-provider';

type Drag = { from: number; to: number; dy: number };

// The ranking as a compact list, for narrow screens. Web: rows move with their buttons, or by dragging the handle,
// with a mouse or a finger (the handle turns off scrolling under it).
export function RankingRows({ items, disabled, onReorder, onRemove, onShowDetails }: RankingListProps) {
  const { colors } = useTheme();
  const [drag, setDrag] = useState<Drag | null>(null);
  const rows = useRef<(HTMLDivElement | null)[]>([]);
  const latest = useRef({ items, disabled, onReorder });
  const stopDrag = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    latest.current = { items, disabled, onReorder };
  }, [items, disabled, onReorder]);
  useEffect(() => () => stopDrag.current?.(), []);

  function startDrag(index: number, event: ReactPointerEvent) {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    const startY = event.clientY;
    const order = items.map((item) => item.id);
    // Measured once, before the dragged row is moved by its transform.
    const rects = order.map((_id, i) => rows.current[i]?.getBoundingClientRect());
    const x = rects[index] ? rects[index]!.left + rects[index]!.width / 2 : event.clientX;
    const targetAt = (y: number) => rankingGridTarget(rects, index, x, y);
    const move = (moveEvent: PointerEvent) => setDrag({ from: index, to: targetAt(moveEvent.clientY), dy: moveEvent.clientY - startY });
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', cancel);
      stopDrag.current = null;
    };
    function finish(endEvent: PointerEvent) {
      stop();
      setDrag(null);
      const current = latest.current;
      const currentOrder = current.items.map((item) => item.id);
      if (current.disabled || currentOrder.length !== order.length || currentOrder.some((id, i) => id !== order[i])) return;
      const to = targetAt(endEvent.clientY);
      if (to !== index) current.onReorder(index, to);
    }
    function cancel() {
      stop();
      setDrag(null);
    }
    stopDrag.current = stop;
    setDrag({ from: index, to: index, dy: 0 });
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', cancel);
  }

  return <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    {items.map((item, index) => {
      const dragging = drag?.from === index;
      const target = !!drag && drag.to === index && drag.to !== drag.from;
      return <div key={item.id} ref={(node) => { rows.current[index] = node; }}
        style={{ position: 'relative', zIndex: dragging ? 40 : 0, transform: dragging ? `translateY(${drag.dy}px) scale(1.02)` : undefined }}>
        <RankingRow item={item} index={index} count={items.length} disabled={disabled} active={dragging} target={target}
          handle={disabled ? undefined : <div role="img" aria-label={`Drag ${item.label} to reorder`} title="Drag to reorder" onPointerDown={(event) => startDrag(index, event)}
            style={{ alignSelf: 'stretch', width: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', color: colors.muted, fontSize: 20,
              cursor: dragging ? 'grabbing' : 'grab', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}>⠿</div>}
          onMove={(to) => onReorder(index, to)} onRemove={() => onRemove(item.id)} onShowDetails={() => onShowDetails(item.id)} />
      </div>;
    })}
  </div>;
}
