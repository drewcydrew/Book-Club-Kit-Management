import React from 'react';
import type { TextProps } from 'react-native';
import { useTheme } from '../theme/theme-provider';
import { Text } from './text';

export type MessageTone = 'error' | 'warning' | 'success' | 'info';

// A line of status text. The wording always carries the meaning; the colour only supports it.
export function Message({ tone = 'error', style, ...props }: TextProps & { tone?: MessageTone }) {
  const { colors } = useTheme();
  const color = { error: colors.dangerText, warning: colors.warningText, success: colors.successText, info: colors.muted }[tone];
  return <Text {...props} style={[{ color, fontWeight: tone === 'info' ? '400' : '500', lineHeight: 21 }, style]} />;
}
