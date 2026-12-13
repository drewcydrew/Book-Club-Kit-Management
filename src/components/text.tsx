import React, { createContext, useContext } from 'react';
import { StyleSheet, Text as NativeText, type TextProps } from 'react-native';
import { fontForWeight, fonts } from '../theme/fonts';
import { useTheme } from '../theme/theme-provider';

const Nested = createContext(false);

// The app's text: it supplies the theme colour and picks the DM Sans file that matches the requested weight.
// Text nested inside other text keeps inheriting whatever it does not set itself.
export function Text({ style, children, ...props }: TextProps) {
  const nested = useContext(Nested);
  const { colors } = useTheme();
  const { fontWeight, ...rest } = StyleSheet.flatten(style) ?? {};
  const family = rest.fontFamily ?? (nested && fontWeight === undefined ? undefined : fontForWeight(fontWeight));
  return <NativeText {...props} style={[!nested && { color: colors.text }, rest, family !== undefined && { fontFamily: family }]}>
    <Nested.Provider value>{children}</Nested.Provider>
  </NativeText>;
}

export function Heading({ style, ...props }: TextProps) {
  return <Text accessibilityRole="header" {...props} style={[{ fontFamily: fonts.serif, fontSize: 30, lineHeight: 37 }, style]} />;
}
