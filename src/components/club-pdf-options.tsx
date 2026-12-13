import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { clubPdfOptionChoices, defaultClubPdfOptions, type ClubPdfOptions } from '../domain/club-overview-pdf';
import { Label } from './ui';
import { useTheme } from '../theme/theme-provider';
import { Text } from './text';

export function useClubPdfOptions() {
  const [options, setOptions] = useState<ClubPdfOptions>(defaultClubPdfOptions);
  const toggle = (key: keyof ClubPdfOptions) => setOptions((current) => ({ ...current, [key]: !current[key] }));
  return { options, toggle };
}

export function ClubPdfOptionsPicker({ options, onToggle }: { options: ClubPdfOptions; onToggle: (key: keyof ClubPdfOptions) => void }) {
  const { colors } = useTheme();
  return <View style={{ gap: 8 }}>
    <Label>PDF includes</Label>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
      {clubPdfOptionChoices.map((choice) => {
        const checked = options[choice.key];
        return <Pressable key={choice.key} accessibilityRole="checkbox" accessibilityState={{ checked }}
          accessibilityLabel={`Include ${choice.label.toLowerCase()} in PDF`} onPress={() => onToggle(choice.key)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 16, height: 16, borderWidth: 1, borderColor: colors.primaryText, borderRadius: 3, backgroundColor: checked ? colors.primary : 'transparent' }} />
          <Text style={{ fontSize: 13, color: colors.muted }}>{choice.label}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}
