import React, { useEffect, useRef } from 'react';
import { View, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/theme-provider';
import type { StickyGridProps } from './sticky-grid-types';
import type { ViewRef } from './ui';

// Browser styles that React Native's types leave out.
const sticky = 'sticky' as unknown as ViewStyle['position'];
const auto = 'auto' as unknown as ViewStyle['overflow'];
const asElement = (view: ViewRef | null) => view as unknown as HTMLElement | null;

export function StickyGrid({ firstWidth, contentWidth, headerHeight, corner, header, rows, overlay, target, onViewportWidth }: StickyGridProps) {
  const { colors } = useTheme();
  const scroller = useRef<ViewRef>(null);
  const targetKey = target?.key;
  useEffect(() => {
    const element = asElement(scroller.current);
    if (!element || !target) return;
    element.scrollTo({ left: Math.max(0, target.x - (element.clientWidth - firstWidth) / 2), top: Math.max(0, target.y - (element.clientHeight - headerHeight) / 2),
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  // Scrolls once per key; later size changes must not move the grid under the reader.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);
  // The zero z-index keeps the pinned cells below menus and sheets drawn over the page.
  return <View ref={scroller} style={{ flex: 1, minHeight: 0, overflow: auto, zIndex: 0 }}
    onLayout={(event) => onViewportWidth?.(asElement(scroller.current)?.clientWidth || event.nativeEvent.layout.width)}>
    <View style={{ width: firstWidth + contentWidth, flexShrink: 0 }}>
      <View style={{ position: sticky, top: 0, zIndex: 3, height: headerHeight, flexDirection: 'row', backgroundColor: colors.background }}>
        <View style={{ position: sticky, left: 0, zIndex: 1, width: firstWidth, height: headerHeight, backgroundColor: colors.background }}>{corner}</View>
        <View style={{ width: contentWidth, flexDirection: 'row' }}>{header}</View>
      </View>
      <View>
        {rows.map((row) => <View key={row.key} style={{ flexDirection: 'row', height: row.height, zIndex: 'auto' as unknown as number }}>
          <View style={{ position: sticky, left: 0, zIndex: 2, width: firstWidth, height: row.height, backgroundColor: colors.background }}>{row.first}</View>
          <View style={{ width: contentWidth, flexDirection: 'row' }}>{row.cells}</View>
        </View>)}
        {overlay && <View pointerEvents="none" style={{ position: 'absolute', zIndex: 1, left: firstWidth, top: 0 }}>{overlay}</View>}
      </View>
    </View>
  </View>;
}
