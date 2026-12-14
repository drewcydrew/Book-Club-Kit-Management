import { Children, type ReactNode } from 'react';
import { View } from 'react-native';
import { useContentWidth } from '../../theme/layout';

// A wide main column beside a narrower one, stacked where there is no room.
export function Columns({ children }: { children: ReactNode }) {
  const beside = useContentWidth() >= 760;
  return <View style={beside ? { flexDirection: 'row', alignItems: 'flex-start', gap: 32, maxWidth: 1200 } : { gap: 24 }}>
    {Children.map(children, (child, index) => <View style={beside ? { flex: index ? 2 : 3, minWidth: 0 } : undefined}>{child}</View>)}
  </View>;
}
