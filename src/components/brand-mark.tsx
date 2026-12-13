import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { brand } from '../theme/tokens';

// The app icon as vector shapes, so it stays crisp on light and dark surfaces.
export function BrandMark({ size = 32 }: { size?: number }) {
  return <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Svg width={size} height={size} viewBox="200 200 624 624">
      <Path fill={brand.purple} d="M310 205H507a38 40 0 0 1 38 40V299H526c-36 0-63 28-63 64V418H435L455 478a3 3 0 0 1-5 3L374 420a10 10 0 0 0-5-2H310a55 52 0 0 1-55-52V260a55 55 0 0 1 55-55Z" />
      <Path fill={brand.red} d="M530 312H718a51 52 0 0 1 51 52V424a50 50 0 0 1-50 50H597L516 524a3 3 0 0 1-4-3L531 474H514a36 37 0 0 1-36-37V364a52 52 0 0 1 52-52Z" />
      <Path fill={brand.teal} d="M242 473L498 556a8 8 0 0 1 6 8V815a4 4 0 0 1-5 4Q370 780 235 745a34 34 0 0 1-28-33L208 495a25 25 0 0 1 34-22Z" />
      <Path fill={brand.yellow} d="M782 473L527 556a8 8 0 0 0-6 8V815a4 4 0 0 0 5 4Q655 778 790 745a34 34 0 0 0 27-33L816 495a25 25 0 0 0-34-22Z" />
    </Svg>
  </View>;
}
