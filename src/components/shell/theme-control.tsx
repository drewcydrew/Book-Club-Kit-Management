import React from 'react';
import { Pressable, View } from 'react-native';
import { makeStyles } from '../../theme/make-styles';
import { useTheme, type ThemeMode } from '../../theme/theme-provider';
import { radius } from '../../theme/tokens';
import { Icon, type IconName } from '../icon';

const modes: { mode: ThemeMode; label: string; icon: IconName }[] = [
  { mode: 'system', label: 'Match device', icon: 'system' },
  { mode: 'light', label: 'Light', icon: 'sun' },
  { mode: 'dark', label: 'Dark', icon: 'moon' },
];

// Wide screens show all three choices; phones get one button that steps through them.
export function ThemeControl({ compact = false }: { compact?: boolean }) {
  const { mode, setMode, colors } = useTheme();
  const styles = useStyles();
  if (compact) {
    const index = modes.findIndex((item) => item.mode === mode);
    const next = modes[(index + 1) % modes.length];
    return <Pressable accessibilityRole="button" accessibilityLabel={`Theme: ${modes[index].label}`} accessibilityHint={`Changes to ${next.label}`}
      onPress={() => setMode(next.mode)} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <Icon name={modes[index].icon} size={21} color={colors.muted} />
    </Pressable>;
  }
  return <View accessibilityRole="radiogroup" accessibilityLabel="Theme" style={styles.group}>
    {modes.map((item) => {
      const checked = item.mode === mode;
      const button = <Pressable key={item.mode} accessibilityRole="radio" accessibilityLabel={`${item.label} theme`} accessibilityState={{ checked }} aria-checked={checked}
        onPress={() => setMode(item.mode)} style={({ pressed }) => [styles.option, checked && styles.checked, pressed && styles.pressed]}>
        <Icon name={item.icon} size={18} color={checked ? colors.primaryText : colors.muted} />
      </Pressable>;
      return button;
    })}
  </View>;
}

const useStyles = makeStyles((colors) => ({
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.control },
  group: { flexDirection: 'row', padding: 3, gap: 2, borderRadius: radius.control, backgroundColor: colors.sunken, borderWidth: 1, borderColor: colors.border },
  option: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.media, borderWidth: 1, borderColor: 'transparent' },
  checked: { backgroundColor: colors.raised, borderColor: colors.controlBorder },
  pressed: { opacity: 0.7 },
}));
