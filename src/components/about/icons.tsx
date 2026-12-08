import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { iconPaths } from './icon-paths';
import { colors } from './theme';

export type IconName = keyof typeof iconPaths;

// Icons only decorate text that already says the same thing, so they are hidden from assistive technology.
export function Icon({ name, size = 18, color = colors.accent, filled = false }: { name: IconName; size?: number; color?: string; filled?: boolean }) {
  return <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? color : 'none'} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Path d={iconPaths[name]} />
    </Svg>
  </View>;
}
