import { createContext, useContext, useEffect, useMemo, useRef, type ComponentRef } from 'react';
import { ScrollView, type ScrollViewProps } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { edgeScrollStep } from './ranking-layout';

type EdgeScroll = {
  // Begins watching a drag. `onScroll` hears how far the list has scrolled since then.
  start: (onScroll: (distance: number) => void) => void;
  // Where the finger is in the window. Near an edge, the list keeps scrolling until it moves away.
  moveTo: (y: number) => void;
  stop: () => void;
};

const none: EdgeScroll = { start: () => undefined, moveTo: () => undefined, stop: () => undefined };
const Context = createContext<EdgeScroll>(none);
export const useEdgeScroll = () => useContext(Context);

// The scrolling area around the ranking. Native: it also scrolls while a title is dragged to its top or bottom edge, so
// a long ranking can be reordered in one go. Gestures need their root view around the scrolling area they compete with.
export function RankingScroll({ children, ...props }: ScrollViewProps) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  const viewHeight = useRef(0);
  const contentHeight = useRef(0);
  const frame = useRef<number | null>(null);
  const watch = useRef<{ top: number | null; finger: number | null; started: number; position: number; onScroll: (distance: number) => void } | null>(null);
  const edge = useMemo<EdgeScroll>(() => {
    const step = () => {
      frame.current = null;
      const drag = watch.current;
      if (!drag || drag.top === null || drag.finger === null) return;
      const end = Math.max(0, contentHeight.current - viewHeight.current);
      const next = Math.max(0, Math.min(end, drag.position + edgeScrollStep(drag.finger, drag.top, drag.top + viewHeight.current)));
      if (next === drag.position) return;
      drag.position = next;
      scroll.current?.scrollTo({ y: next, animated: false });
      drag.onScroll(next - drag.started);
      frame.current = requestAnimationFrame(step);
    };
    return {
      start(onScroll) {
        const drag = { top: null as number | null, finger: null, started: offset.current, position: offset.current, onScroll };
        watch.current = drag;
        scroll.current?.measureInWindow((_x: number, y: number) => { drag.top = y; });
      },
      moveTo(y) {
        if (!watch.current) return;
        watch.current.finger = y;
        frame.current ??= requestAnimationFrame(step);
      },
      stop() {
        watch.current = null;
        if (frame.current !== null) cancelAnimationFrame(frame.current);
        frame.current = null;
      },
    };
  }, []);
  useEffect(() => () => edge.stop(), [edge]);

  return <GestureHandlerRootView style={{ flex: 1, minHeight: 0 }}>
    <ScrollView {...props} ref={scroll} scrollEventThrottle={16} onScroll={(event) => { offset.current = event.nativeEvent.contentOffset.y; }}
      onLayout={(event) => { viewHeight.current = event.nativeEvent.layout.height; }} onContentSizeChange={(_width, height) => { contentHeight.current = height; }}>
      <Context value={edge}>{children}</Context>
    </ScrollView>
  </GestureHandlerRootView>;
}
