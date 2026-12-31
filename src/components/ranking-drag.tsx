import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { rankingGridTarget, type GridRect } from './ranking-layout';
import { useEdgeScroll } from './ranking-scroll';
import type { RankedItem } from './ranking-types';

type Move = (offset: number) => void;
type Active = { id: string; from: number; to: number; order: string[]; finger: number; scrolled: number };
type Drag = {
  measure: (id: string, rect: GridRect) => void;
  // Lets a cell be moved without drawing the whole ranking again on every frame.
  register: (id: string, move: Move) => () => void;
  start: (id: string) => void;
  update: (id: string, finger: number, windowY: number) => void;
  finish: (id: string, cancelled: boolean) => void;
};

const Context = createContext<Drag | null>(null);
const useDrag = () => {
  const drag = useContext(Context);
  if (!drag) throw new Error('Ranking cells must be inside RankingDrag.');
  return drag;
};

// Native drag and drop for the ranking rows. Children get the places the dragged title came from and
// would land in. As on the web, the order changes when it is dropped.
export function RankingDrag({ items, disabled, onReorder, children }: {
  items: RankedItem[]; disabled: boolean; onReorder: (from: number, to: number) => void;
  children: (drag: { from: number; to: number } | null) => ReactNode;
}) {
  const edge = useEdgeScroll();
  const [places, setPlaces] = useState<{ from: number; to: number } | null>(null);
  const rects = useRef(new Map<string, GridRect>());
  const moves = useRef(new Map<string, Move>());
  const active = useRef<Active | null>(null);
  const latest = useRef({ items, disabled, onReorder });
  useLayoutEffect(() => { latest.current = { items, disabled, onReorder }; }, [items, disabled, onReorder]);

  const follow = useCallback((current: Active) => {
    const rect = rects.current.get(current.id);
    if (!rect) return;
    const offset = current.finger + current.scrolled;
    moves.current.get(current.id)?.(offset);
    // The middle of the moved row decides where it lands.
    const to = rankingGridTarget(current.order.map((id) => rects.current.get(id)), current.from,
      rect.left + rect.width / 2, rect.top + rect.height / 2 + offset);
    if (to !== current.to) { current.to = to; setPlaces({ from: current.from, to }); }
  }, []);
  const drag = useMemo<Drag>(() => ({
    measure: (id, rect) => { rects.current.set(id, rect); },
    register: (id, move) => { moves.current.set(id, move); return () => { moves.current.delete(id); }; },
    start(id) {
      const order = latest.current.items.map((item) => item.id);
      const from = order.indexOf(id);
      // A second finger can't pick up another title.
      if (active.current || latest.current.disabled || from < 0) return;
      const current: Active = { id, from, to: from, order, finger: 0, scrolled: 0 };
      active.current = current;
      setPlaces({ from, to: from });
      edge.start((distance) => { current.scrolled = distance; follow(current); });
    },
    update(id, finger, windowY) {
      const current = active.current;
      if (current?.id !== id) return;
      current.finger = finger;
      follow(current);
      edge.moveTo(windowY);
    },
    finish(id, cancelled) {
      const current = active.current;
      if (current?.id !== id) return;
      active.current = null;
      edge.stop();
      moves.current.get(id)?.(0);
      setPlaces(null);
      // The ranking may have changed during the drag, for example after a refresh. Then the drop no longer means anything.
      const now = latest.current;
      if (cancelled || now.disabled || current.to === current.from || now.items.length !== current.order.length ||
        now.items.some((item, index) => item.id !== current.order[index])) return;
      now.onReorder(current.from, current.to);
    },
  }), [edge, follow]);
  useEffect(() => () => edge.stop(), [edge]);
  return <Context value={drag}>{children(places)}</Context>;
}

// One place in the ranking. It moves with the finger while its title is dragged.
export function DragCell({ id, lifted, style, children }: { id: string; lifted: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { measure, register } = useDrag();
  const [offset, setOffset] = useState(0);
  useEffect(() => register(id, setOffset), [register, id]);
  return <View onLayout={({ nativeEvent: { layout } }) => measure(id, { left: layout.x, top: layout.y, width: layout.width, height: layout.height })}
    style={[style, lifted && { zIndex: 40, transform: [{ translateY: offset }, { scale: 1.02 }] }]}>
    {children}
  </View>;
}

// The part of a cell that picks it up, as soon as the finger moves. It should do nothing else.
export function DragHandle({ id, disabled, style, children }: { id: string; disabled: boolean; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { start, update, finish } = useDrag();
  const gesture = usePanGesture({
    enabled: !disabled,
    maxPointers: 1,
    minDistance: 2,
    disableReanimated: true,
    onActivate: () => start(id),
    onUpdate: (event) => update(id, event.translationY, event.absoluteY),
    onFinalize: (event) => finish(id, event.canceled),
  });
  return <GestureDetector gesture={gesture}><View collapsable={false} style={style}>{children}</View></GestureDetector>;
}
