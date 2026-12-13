import React from 'react';
import { View } from 'react-native';
import { useContentWidth } from '../theme/layout';

const gap = 18;

// Lays cards out side by side where there is room. `breakpoints` are the page widths at which a second, third… column fits.
// Cards in a row share one height, until one is opened: then each keeps its own so its neighbours do not stretch.
export function CardGrid({ breakpoints, anyOpen, children }: { breakpoints: number[]; anyOpen: boolean; children: React.ReactNode }) {
  const contentWidth = useContentWidth();
  const columns = 1 + breakpoints.filter((breakpoint) => contentWidth >= breakpoint).length;
  const width = `${Math.floor(10000 / columns) / 100}%` as const;
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -gap / 2, alignItems: anyOpen ? 'flex-start' : 'stretch' }}>
    {React.Children.map(children, (child) => <View style={{ width, padding: gap / 2 }}>{child}</View>)}
  </View>;
}
