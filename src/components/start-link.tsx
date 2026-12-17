import { router, type Href } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useSharedStatus } from '../state/shared';
import { makeStyles } from '../theme/make-styles';
import { useTheme } from '../theme/theme-provider';
import { radius } from '../theme/tokens';
import { Icon, type IconName } from './icon';
import { useNavigationGuard } from './navigation-guard';
import { Text } from './text';

export type Start = { title: string; detail: string; icon: IconName } & ({ href: Href } | { onPress: () => void });

// Large links to the places to go next, or buttons for things to do here.
export function StartLinks({ starts }: { starts: readonly Start[] }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
    {starts.map((start) => <StartLink key={start.title} {...start} />)}
  </View>;
}

function StartLink({ title, detail, icon, ...start }: Start) {
  const href = 'href' in start ? start.href : null;
  const styles = useStyles();
  const { colors } = useTheme();
  const guard = useNavigationGuard();
  const { saving } = useSharedStatus();
  const [hovered, setHovered] = useState(false);
  return <Pressable {...(Platform.OS === 'web' && href ? { href } as object : null)} accessibilityRole={href ? 'link' : 'button'} accessibilityLabel={`${title}. ${detail}`}
    onPress={(event) => {
      if ('onPress' in start) { if (!saving) start.onPress(); return; }
      const click = event as unknown as { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean };
      if (!saving && (click.metaKey || click.ctrlKey || click.shiftKey)) return; // The browser opens a new tab or window.
      event.preventDefault();
      if (saving) return;
      const go = () => router.navigate(start.href);
      if (!guard.intercept(go)) go();
    }}
    onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} style={[styles.start, hovered && styles.hovered]}>
    <View style={styles.icon}><Icon name={icon} size={20} color={colors.primaryText} /></View>
    <View style={{ flex: 1 }}><Text style={styles.title}>{title}</Text><Text style={styles.detail}>{detail}</Text></View>
    <Icon name="chevronRight" size={16} color={colors.muted} />
  </Pressable>;
}

const useStyles = makeStyles((colors) => ({
  start: { flexDirection: 'row', alignItems: 'center', gap: 12, flexGrow: 1, flexShrink: 1, flexBasis: 360, minHeight: 76, padding: 14, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  hovered: { backgroundColor: colors.hover, borderColor: colors.primaryText },
  icon: { width: 40, height: 40, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  detail: { fontSize: 13, lineHeight: 18, color: colors.muted },
}));
