import React, { useEffect, useState } from 'react';
import { Animated, Platform, ScrollView, View } from 'react-native';
import { makeStyles } from '../theme/make-styles';
import { useTheme } from '../theme/theme-provider';
import { radius } from '../theme/tokens';
import { Icon } from './icon';
import { IconButton } from './ui';
import { Text } from './text';

// Shows the first line, with the rest on request.
function LongText({ lines, color }: { lines: string[]; color: string }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const rest = lines.slice(1);
  return <View style={styles.text}>
    <Text accessibilityLiveRegion="polite" style={[styles.line, { color }]}>{lines[0]}</Text>
    {open && <ScrollView style={styles.rest}>{rest.map((line, index) => <Text key={index} style={[styles.line, { color }]}>{line}</Text>)}</ScrollView>}
    {rest.length > 0 && <Text accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={[styles.line, styles.more, { color }]}>{open ? 'Hide details' : `Show details (${rest.length})`}</Text>}
  </View>;
}

// A notice about something that needs a decision before work can go on. Everything else belongs in a panel.
export function Banner({ tone = 'warning', children, actions }: { tone?: 'warning' | 'danger'; children: string; actions?: React.ReactNode }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const color = tone === 'danger' ? colors.dangerText : colors.warningText;
  return <View role="alert" style={[styles.banner, { backgroundColor: tone === 'danger' ? colors.dangerSoft : colors.warningSoft }]}>
    <Icon name="warning" size={17} color={color} />
    <LongText key={children} lines={children.split('\n')} color={color} />
    {actions && <View style={styles.actions}>{actions}</View>}
  </View>;
}

// The result of something the user just did.
export function Notice({ children, onDismiss, dismissLabel = 'Dismiss message' }: { children: string; onDismiss?: () => void; dismissLabel?: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  if (!children) return null;
  return <View style={styles.notice}>
    <LongText key={children} lines={children.split('\n')} color={colors.primaryText} />
    {onDismiss && <IconButton icon="close" label={dismissLabel} size={15} onPress={onDismiss} />}
  </View>;
}

// Compact notice that fades in; used for undoable removals.
export function Toast({ children }: { children: React.ReactNode }) {
  const styles = useStyles();
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [opacity]);
  return <Animated.View style={[styles.toast, { opacity }]}>{children}</Animated.View>;
}

const useStyles = makeStyles((colors) => ({
  banner: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.control },
  text: { flex: 1, minWidth: 200, gap: 2 },
  line: { fontWeight: '500', fontSize: 14, lineHeight: 19 },
  rest: { maxHeight: 150 },
  more: { textDecorationLine: 'underline' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 4, minHeight: 36, borderRadius: radius.control, backgroundColor: colors.primarySoft },
  toast: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: 10, borderRadius: radius.media, backgroundColor: colors.sunken },
}));
