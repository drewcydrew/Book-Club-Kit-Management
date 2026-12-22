import React from 'react';
import { Image } from 'react-native';

// The app's logo: an open book holding two speech bubbles. The outlines around the bubbles are transparent, so the
// surface behind shows through on light and dark themes alike.
export function BrandMark({ size = 32 }: { size?: number }) {
  return <Image aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    source={require('../../assets/brand-mark.png')} resizeMode="contain" style={{ width: size, height: size }} />;
}
