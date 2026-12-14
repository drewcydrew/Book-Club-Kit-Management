import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useHasRail } from '../theme/layout';
import { makeStyles } from '../theme/make-styles';
import { useTheme } from '../theme/theme-provider';
import { radius } from '../theme/tokens';
import { Icon, type IconName } from './icon';
import { Input, useCompactControls, useUiStyles } from './ui';
import { Text } from './text';

// One row of controls. On a phone it scrolls sideways instead of wrapping, so it never pushes the content down.
export function Toolbar({ children }: { children: React.ReactNode }) {
  const styles = useStyles();
  if (useHasRail()) return <View style={[styles.toolbar, styles.wrap]}>{children}</View>;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.scroller} contentContainerStyle={styles.toolbar}>{children}</ScrollView>;
}

// Switches between views of the same content.
export function Segmented<T extends string>({ label, options, value, onChange, disabled = false }: {
  label: string; options: readonly { value: T; title: string }[]; value: T; onChange: (value: T) => void; disabled?: boolean;
}) {
  const styles = useStyles();
  const compact = useCompactControls();
  return <View role="group" accessibilityLabel={label} style={styles.segments}>
    {options.map((option) => {
      const selected = option.value === value;
      return <Pressable key={option.value} accessibilityRole="button" accessibilityLabel={`${option.title}, ${selected ? 'selected' : 'not selected'}`} accessibilityState={{ selected, disabled }}
        disabled={disabled} onPress={() => onChange(option.value)}
        style={({ pressed }) => [styles.segment, compact && styles.compactSegment, selected && styles.segmentSelected, (pressed || disabled) && styles.dim]}>
        <Text numberOfLines={1} style={[styles.segmentText, selected && styles.segmentTextSelected]}>{option.title}</Text>
      </Pressable>;
    })}
  </View>;
}

// Opens a panel or turns on a filter. `active` marks a filter that is narrowing the content.
export function ToolButton({ title, onPress, icon, count, active = false, open, tone = 'default', disabled = false, label }: {
  title: string; onPress: () => void; icon?: IconName; count?: string | number; active?: boolean; open?: boolean;
  tone?: 'default' | 'danger'; disabled?: boolean; label?: string;
}) {
  const styles = useStyles();
  const uiStyles = useUiStyles();
  const compact = useCompactControls();
  const { colors } = useTheme();
  const [hovered, setHovered] = useState(false);
  const color = tone === 'danger' ? colors.dangerText : active || open ? colors.primaryText : colors.text;
  return <Pressable accessibilityRole="button" accessibilityLabel={label ?? (count === undefined ? title : `${title}, ${count}`)}
    accessibilityState={{ disabled, ...(open === undefined ? { selected: active } : { expanded: open }) }} disabled={disabled} onPress={onPress}
    onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
    style={({ pressed }) => [uiStyles.button, compact && uiStyles.compactButton, styles.tool, hovered && !disabled && uiStyles.hoveredButton, (active || open) && uiStyles.selectedButton,
      tone === 'danger' && styles.danger, pressed && uiStyles.pressed, disabled && uiStyles.disabled]}>
    {icon && <Icon name={icon} size={16} color={color} />}
    <Text numberOfLines={1} style={[uiStyles.buttonText, { color }]}>{title}</Text>
    {count !== undefined && <Text numberOfLines={1} style={[styles.count, { color }]}>{count}</Text>}
  </Pressable>;
}

export type ChipTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export function StatusChip({ children, tone = 'neutral', live = false }: { children: React.ReactNode; tone?: ChipTone; live?: boolean }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [color, backgroundColor] = { neutral: [colors.muted, colors.sunken], info: [colors.primaryText, colors.primarySoft], success: [colors.successText, colors.successSoft],
    warning: [colors.warningText, colors.warningSoft], danger: [colors.dangerText, colors.dangerSoft] }[tone];
  return <View style={[styles.chip, { backgroundColor }]}><Text numberOfLines={1} accessibilityLiveRegion={live ? 'polite' : undefined} style={[styles.chipText, { color }]}>{children}</Text></View>;
}

export function SearchInput({ label, value, onChangeText, placeholder }: { label: string; value: string; onChangeText: (value: string) => void; placeholder: string }) {
  const styles = useStyles();
  const compact = useCompactControls();
  const { colors } = useTheme();
  return <View style={styles.search}>
    <View pointerEvents="none" style={styles.searchIcon}><Icon name="search" size={16} color={colors.muted} /></View>
    <Input accessibilityLabel={label} value={value} onChangeText={onChangeText} placeholder={placeholder} autoCapitalize="none" autoCorrect={false}
      style={[styles.searchInput, compact && styles.compactSearch]} />
  </View>;
}

const useStyles = makeStyles((colors) => ({
  scroller: { flexGrow: 0, flexShrink: 0, marginHorizontal: -16 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16 },
  wrap: { flexWrap: 'wrap', paddingHorizontal: 0 },
  segments: { flexDirection: 'row', backgroundColor: colors.sunken, borderRadius: radius.control, padding: 3, gap: 2, alignSelf: 'center' },
  segment: { minHeight: 38, paddingHorizontal: 14, borderRadius: radius.control - 3, alignItems: 'center', justifyContent: 'center' },
  compactSegment: { minHeight: 30, paddingHorizontal: 12 },
  segmentSelected: { backgroundColor: colors.raised, boxShadow: colors.shadowCard },
  segmentText: { fontSize: 14, lineHeight: 19, fontWeight: '500', color: colors.muted },
  segmentTextSelected: { color: colors.primaryText, fontWeight: '700' },
  dim: { opacity: 0.6 },
  tool: { flexShrink: 0 },
  danger: { borderColor: colors.dangerText },
  count: { fontSize: 13, lineHeight: 18, fontWeight: '700' },
  chip: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, flexShrink: 1 },
  chipText: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  search: { minWidth: 220, flexGrow: 1, flexShrink: 1, maxWidth: 420, justifyContent: 'center' },
  searchIcon: { position: 'absolute', left: 11, zIndex: 1 },
  searchInput: { paddingLeft: 34, paddingVertical: 8 },
  compactSearch: { minHeight: 36, paddingVertical: 6, fontSize: 14 },
}));
