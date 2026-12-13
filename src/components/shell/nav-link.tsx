import { router, usePathname } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, type GestureResponderEvent } from 'react-native';
import { makeStyles } from '../../theme/make-styles';
import { useTheme } from '../../theme/theme-provider';
import { radius } from '../../theme/tokens';
import { Icon } from '../icon';
import { useNavigationGuard } from '../navigation-guard';
import { Text } from '../text';
import type { NavItem } from './nav-items';

// Every way of changing page goes through here, so unsaved work always gets its prompt and a save is never interrupted.
export function NavLink({ item, layout, disabled, onNavigate }: { item: NavItem; layout: 'rail' | 'tab'; disabled: boolean; onNavigate?: () => void }) {
  const guard = useNavigationGuard();
  const active = usePathname() === item.href;
  const styles = useStyles();
  const { colors } = useTheme();
  const [hovered, setHovered] = useState(false);
  const color = active ? colors.primaryText : colors.muted;
  // On web, Pressable replaces the click handler Link gives an asChild child, and the browser then reloads the whole app.
  // A plain link with its own handler navigates in place on every platform.
  const follow = (event: GestureResponderEvent) => {
    const click = event as unknown as { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean };
    if (!disabled && (click.metaKey || click.ctrlKey || click.shiftKey)) return; // The browser opens a new tab or window.
    event.preventDefault();
    if (disabled) return;
    onNavigate?.();
    const go = () => router.navigate(item.href);
    if (!guard.intercept(go)) go();
  };
  return <Pressable {...(Platform.OS === 'web' ? { href: item.href } : null)} onPress={follow}
    accessibilityRole="link" accessibilityState={{ selected: active, disabled }} aria-current={active ? 'page' : undefined}
    onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
    style={StyleSheet.flatten([layout === 'rail' ? styles.rail : styles.tab, layout === 'rail' && hovered && styles.hovered, layout === 'rail' && active && styles.railActive, disabled && styles.disabled])}>
    <Icon name={item.icon} size={layout === 'rail' ? 19 : 22} color={color} strokeWidth={active ? 2.3 : 1.9} />
    <Text numberOfLines={1} maxFontSizeMultiplier={layout === 'tab' ? 1.3 : undefined}
      style={[layout === 'rail' ? styles.railText : styles.tabText, { color: active ? colors.primaryText : layout === 'rail' ? colors.text : colors.muted, fontWeight: active ? '700' : '500' }]}>{item.label}</Text>
  </Pressable>;
}

const useStyles = makeStyles((colors) => ({
  rail: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 12, borderRadius: radius.control },
  railActive: { backgroundColor: colors.primarySoft },
  hovered: { backgroundColor: colors.hover },
  railText: { fontSize: 14, flexShrink: 1 },
  tab: { flex: 1, minWidth: 0, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 2 },
  tabText: { fontSize: 11, lineHeight: 14, textAlign: 'center' },
  disabled: { opacity: 0.5 },
}));
