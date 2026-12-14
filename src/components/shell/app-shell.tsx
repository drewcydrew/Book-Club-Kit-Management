import { usePathname } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { railWidth, useHasRail } from '../../theme/layout';
import { makeStyles } from '../../theme/make-styles';
import { useTheme } from '../../theme/theme-provider';
import { radius } from '../../theme/tokens';
import { BrandMark } from '../brand-mark';
import { Icon } from '../icon';
import { Spinner } from '../spinner';
import { Text } from '../text';
import { IconButton, type ViewRef } from '../ui';
import { AccountPanel } from './account-panel';
import { useAccountPanel } from './account-panel-state';
import { splitTabs, type NavItem } from './nav-items';
import { NavLink } from './nav-link';
import { ThemeControl } from './theme-control';

type ShellProps = { items: NavItem[]; library: string; person: string; saving: boolean; children: React.ReactNode };

export function AppShell({ items, library, person, saving, children }: ShellProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const hasRail = useHasRail();
  const account = useAccountPanel();
  const rail = useRef<ViewRef>(null);
  const main = useRef<ViewRef>(null);
  // Nothing behind the account panel can be reached by keyboard or screen reader.
  useEffect(() => {
    if (Platform.OS !== 'web' || !account.open) return;
    const behind = [rail.current, main.current].map((view) => view as unknown as HTMLElement | null);
    behind.forEach((element) => element?.setAttribute('inert', ''));
    return () => behind.forEach((element) => element?.removeAttribute('inert'));
  }, [account.open, hasRail]);
  const hidden = { accessibilityElementsHidden: account.open, importantForAccessibility: account.open ? 'no-hide-descendants' as const : 'auto' as const };
  const context = <View style={styles.context}>
    <Text numberOfLines={hasRail ? 1 : 2} style={styles.library}>{library}</Text>
    <Text numberOfLines={2} style={styles.person}>{person} · Demo members are public</Text>
  </View>;
  const status = saving && <View accessibilityLiveRegion="polite" style={styles.saving}>
    <Spinner size="small" />
    <Text style={styles.savingText}>Saving changes; wait before changing pages or users.</Text>
  </View>;
  // The page keeps one position in the tree, so crossing the breakpoint never remounts it and loses unsaved work.
  return <View style={[styles.shell, hasRail && styles.shellWide, { paddingTop: hasRail ? insets.top : 0, paddingLeft: insets.left, paddingRight: insets.right }]}>
    {hasRail && <View key="rail" ref={rail} {...hidden} style={[styles.rail, { paddingBottom: 12 + insets.bottom }]}>
      <View style={styles.brand}>
        <BrandMark size={36} />
        <Text style={styles.brandName}>Book Club Paradise</Text>
      </View>
      <ScrollView accessibilityRole="menubar" accessibilityLabel="Pages" style={styles.railScroll} contentContainerStyle={styles.railLinks} showsVerticalScrollIndicator={false}>
        {items.map((item) => <NavLink key={item.href} item={item} layout="rail" disabled={saving} />)}
      </ScrollView>
      <ThemeControl />
    </View>}
    <View key="main" ref={main} {...hidden} style={styles.main}>
      <View style={[styles.topBar, !hasRail && { paddingTop: 8 + insets.top }]}>
        {!hasRail && <BrandMark size={34} />}
        {context}
        {!hasRail && <ThemeControl compact />}
        <IconButton icon="user" label="Account settings" size={22} expanded={account.open} onPress={account.show} />
      </View>
      {status}
      <View style={styles.page}>{children}</View>
      {!hasRail && <BottomTabs items={items} disabled={saving} bottomInset={insets.bottom} />}
    </View>
    {account.open && <AccountPanel key="account" />}
  </View>;
}

function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const shown = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  return open;
}

function BottomTabs({ items, disabled, bottomInset }: { items: NavItem[]; disabled: boolean; bottomInset: number }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const keyboardOpen = useKeyboardOpen();
  const { tabs, more } = splitTabs(items);
  const pathname = usePathname();
  const moreActive = open || more.some((item) => item.href === pathname);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    if (Platform.OS === 'web') {
      const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { setOpen(false); return true; });
    return () => subscription.remove();
  }, [open]);

  if (keyboardOpen) return null;
  // The menu is drawn in place rather than in a Modal, so the unsaved-changes dialog can open straight from it on iOS.
  return <>
    {open && more.length > 0 && <View style={styles.moreLayer}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close menu" onPress={close} style={[StyleSheet.absoluteFill, styles.moreBackdrop]} />
      <View style={[styles.moreSheet, { marginBottom: 57 + bottomInset }]}>
        {more.map((item) => <NavLink key={item.href} item={item} layout="rail" disabled={disabled} onNavigate={close} />)}
      </View>
    </View>}
    <View style={[styles.tabs, { paddingBottom: bottomInset }]}>
      {tabs.map((item) => <NavLink key={item.href} item={item} layout="tab" disabled={disabled} onNavigate={close} />)}
      {more.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="More pages" accessibilityState={{ expanded: open }} aria-expanded={open}
        onPress={() => setOpen(!open)} style={styles.moreButton}>
        <Icon name="more" size={22} color={moreActive ? colors.primaryText : colors.muted} />
        <Text maxFontSizeMultiplier={1.3} style={[styles.moreText, moreActive && { color: colors.primaryText, fontWeight: '700' }]}>More</Text>
      </Pressable>}
    </View>
  </>;
}

export function LoadingScreen({ message }: { message: string }) {
  const styles = useStyles();
  return <View style={[styles.shell, styles.loading]}>
    <BrandMark size={72} />
    <Spinner />
    <Text style={styles.person}>{message}</Text>
  </View>;
}

const useStyles = makeStyles((colors) => ({
  shell: { flex: 1, backgroundColor: colors.background },
  shellWide: { flexDirection: 'row' },
  loading: { alignItems: 'center', justifyContent: 'center', gap: 16 },
  main: { flex: 1, minWidth: 0 },
  page: { flex: 1 },

  rail: { width: railWidth, paddingTop: 16, paddingHorizontal: 8, gap: 12, backgroundColor: colors.surface, borderRightWidth: 1, borderRightColor: colors.border },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, paddingBottom: 6 },
  brandName: { flex: 1, fontSize: 15, lineHeight: 18, fontWeight: '700' },
  railScroll: { flex: 1 },
  railLinks: { gap: 2 },

  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  context: { flex: 1, minWidth: 0 },
  library: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  person: { fontSize: 12, lineHeight: 17, color: colors.muted },
  saving: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.warningSoft },
  savingText: { flexShrink: 1, color: colors.warningText, fontWeight: '500', fontSize: 13 },

  tabs: { flexDirection: 'row', backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border, zIndex: 21 },
  moreButton: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 3 },
  moreText: { fontSize: 11, lineHeight: 14, fontWeight: '500', color: colors.muted },
  moreLayer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, justifyContent: 'flex-end', zIndex: 20 },
  moreBackdrop: { backgroundColor: colors.backdrop },
  moreSheet: { backgroundColor: colors.raised, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, padding: 12, gap: 2, boxShadow: colors.shadowSheet },
}));
