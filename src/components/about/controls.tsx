import { Link } from 'expo-router';
import type { Href } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Icon } from './icons';
import { colors, focusRing, fonts } from './theme';

type Variant = 'white' | 'outline' | 'accent' | 'header';

const look: Record<Variant, { base: object; hover: object; text: string; hoverText?: string }> = {
  white: {
    base: { backgroundColor: '#ffffff', borderColor: '#ffffff', boxShadow: '0 4px 14px rgba(0, 0, 0, 0.18)' },
    hover: { backgroundColor: '#ebf7f0' }, text: colors.tealDeep,
  },
  // A darker fill than the sister page's light glass, so white text keeps AA contrast over the gradient.
  outline: {
    base: { backgroundColor: 'rgba(6, 30, 34, 0.32)', borderColor: 'rgba(255, 255, 255, 0.6)' },
    hover: { backgroundColor: 'rgba(6, 30, 34, 0.5)', borderColor: '#ffffff' }, text: '#ffffff',
  },
  accent: {
    base: { backgroundColor: colors.accent, borderColor: colors.accent },
    hover: { backgroundColor: '#1d5039', borderColor: '#1d5039' }, text: '#ffffff',
  },
  header: {
    base: { backgroundColor: colors.surface, borderColor: colors.border },
    hover: { backgroundColor: colors.active, borderColor: colors.accent }, text: colors.heading, hoverText: colors.accent,
  },
};

type PillProps = { label: string; variant: Variant; href?: Href; onPress?: () => void; arrow?: boolean; stretch?: boolean; center?: boolean };

// Links render through Slot, which needs a flat style object, so hover and focus are tracked as state.
export function Pill({ label, variant, href, onPress, arrow = false, stretch = false, center = false }: PillProps) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pressed, setPressed] = useState(false);
  const spec = look[variant];
  const color = hovered && spec.hoverText ? spec.hoverText : spec.text;
  const button = <Pressable
    accessibilityRole={href ? 'link' : 'button'} onPress={onPress}
    onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
    onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)}
    style={StyleSheet.flatten([styles.pill, variant === 'header' && styles.headerPill, stretch && styles.stretch, center && styles.centered, spec.base, hovered && spec.hover, hovered && styles.lifted, pressed && styles.pressed, focused && focusRing])}>
    <Text style={[styles.pillText, variant === 'header' && styles.headerText, { color }]}>{label}</Text>
    {arrow && <Icon name="arrow" size={16} color={color} />}
  </Pressable>;
  return href ? <Link href={href} asChild>{button}</Link> : button;
}

// The text link that closes each feature row.
export function ArrowLink({ label, href }: { label: string; href: Href }) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  return <Link href={href} asChild>
    <Pressable accessibilityRole="link" onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={StyleSheet.flatten([styles.arrowLink, focused && focusRing])}>
      <Text style={[styles.arrowText, hovered && styles.underlined]}>{label}</Text>
      <Icon name="arrow" size={15} />
    </Pressable>
  </Link>;
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 999, borderWidth: 1, alignSelf: 'flex-start' },
  headerPill: { paddingHorizontal: 16, paddingVertical: 8 },
  stretch: { alignSelf: 'stretch' },
  centered: { alignSelf: 'center' },
  lifted: { transform: [{ translateY: -1 }] },
  pressed: { opacity: 0.85 },
  pillText: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18 },
  headerText: { fontSize: 13 },
  arrowLink: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start' },
  arrowText: { fontFamily: fonts.bold, fontSize: 14, color: colors.accent },
  underlined: { textDecorationLine: 'underline' },
});
