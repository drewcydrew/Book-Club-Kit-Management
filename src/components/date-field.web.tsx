import React from 'react';
import { View } from 'react-native';
import { Action, Actions, Label } from './ui';
import type { DateFieldProps } from './date-field';
import { useTheme } from '../theme/theme-provider';
import { webInputStyle } from './web-input-style';

export function DateField({ label, value, onChange, editable = true, optional = false }: DateFieldProps) {
  const { colors } = useTheme();
  return <View style={{ gap: 5 }}>
    <Label>{label}</Label>
    <input
      type="date"
      aria-label={label}
      value={value}
      disabled={!editable}
      onChange={(event) => onChange(event.currentTarget.value)}
      style={webInputStyle(colors, editable)}
    />
    {optional && !!value && <Actions><Action title="Clear date" accessibilityLabel={`Clear ${label}`} disabled={!editable} onPress={() => onChange('')} /></Actions>}
  </View>;
}
