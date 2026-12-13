import type { CSSProperties } from 'react';
import { fonts } from '../theme/fonts';
import { radius, type ThemeColors } from '../theme/tokens';

// Browser date and month inputs, styled to match the app's own text boxes.
export function webInputStyle(colors: ThemeColors, editable: boolean): CSSProperties {
  return {
    border: `1px solid ${colors.controlBorder}`, borderRadius: radius.control, padding: '9px 12px', minHeight: 44, boxSizing: 'border-box',
    fontFamily: fonts.body, fontSize: 16, color: editable ? colors.text : colors.muted, background: editable ? colors.surface : colors.sunken,
  };
}
