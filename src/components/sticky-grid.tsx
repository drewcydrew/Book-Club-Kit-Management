import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, ScrollView, View } from 'react-native';
import { useTheme } from '../theme/theme-provider';
import type { StickyGridProps } from './sticky-grid-types';

// The rows scroll sideways together, and the header follows them by the same distance.
export function StickyGrid({ firstWidth, contentWidth, headerHeight, corner, header, rows, overlay, target, onViewportWidth }: StickyGridProps) {
  const { colors } = useTheme();
  const vertical = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const horizontal = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [scrollX] = useState(() => new Animated.Value(0));
  const onScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true }), [scrollX]);
  const headerOffset = useMemo(() => Animated.multiply(scrollX, -1), [scrollX]);
  const targetKey = target?.key;
  useEffect(() => {
    if (!target) return;
    horizontal.current?.scrollTo({ x: Math.max(0, target.x - (size.width - firstWidth) / 2) });
    vertical.current?.scrollTo({ y: Math.max(0, target.y - (size.height - headerHeight) / 2) });
  // Scrolls once per key; later size changes must not move the grid under the reader.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey]);
  return <ScrollView ref={vertical} style={{ flex: 1 }} stickyHeaderIndices={[0]} onLayout={(event) => {
    setSize(event.nativeEvent.layout);
    onViewportWidth?.(event.nativeEvent.layout.width);
  }}>
    <View style={{ height: headerHeight, flexDirection: 'row', backgroundColor: colors.background }}>
      <View style={{ width: firstWidth, height: headerHeight, zIndex: 1, backgroundColor: colors.background }}>{corner}</View>
      <View style={{ flex: 1, overflow: 'hidden' }}>
        <Animated.View style={{ width: contentWidth, flexDirection: 'row', transform: [{ translateX: headerOffset }] }}>{header}</Animated.View>
      </View>
    </View>
    <View style={{ flexDirection: 'row' }}>
      <View style={{ width: firstWidth }}>{rows.map((row) => <View key={row.key} style={{ height: row.height }}>{row.first}</View>)}</View>
      <Animated.ScrollView ref={horizontal} horizontal showsHorizontalScrollIndicator scrollEventThrottle={16} onScroll={onScroll} style={{ flex: 1 }}>
        <View style={{ width: contentWidth }}>
          {rows.map((row) => <View key={row.key} style={{ height: row.height, flexDirection: 'row' }}>{row.cells}</View>)}
          {overlay && <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>{overlay}</View>}
        </View>
      </Animated.ScrollView>
    </View>
  </ScrollView>;
}
