import React, { useEffect, useRef } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useContentWidth, useHasRail } from '../theme/layout';
import { makeStyles } from '../theme/make-styles';
import { radius } from '../theme/tokens';
import { MenuHost } from './menu';
import { Heading, Text } from './text';
import { IconButton, PageAlerts, RefreshButton, type ViewRef } from './ui';

// From this content width a panel sits beside the content; below it, the panel is a sheet over it.
export const PANEL_COLUMN_WIDTH = 1020;
export const panelWidth = 372;

// Whether an open panel sits beside the content, leaving the content in view.
export function usePanelBeside(): boolean {
  return useContentWidth() >= PANEL_COLUMN_WIDTH;
}

export type PagePanel = { key: string; title: string; content: React.ReactNode; footer?: React.ReactNode; onClose: () => void };

const asElement = (view: ViewRef | null) => view as unknown as HTMLElement | null;

// A page that opens on its content: one title row, one toolbar, and everything secondary in a panel.
// `scroll={false}` is for content that scrolls itself, such as a grid or a virtualised list.
export function WorkspacePage({ title, context, actions, toolbar, banner, panel, footer, scroll = true, onRefresh, children }: {
  title: string;
  // Shown beside the title: which plan or club this is, and its status.
  context?: React.ReactNode;
  actions?: React.ReactNode; toolbar?: React.ReactNode; banner?: React.ReactNode;
  // For a page that loads its own data instead of the app's shared data.
  onRefresh?: () => void;
  panel?: PagePanel | null; footer?: React.ReactNode; scroll?: boolean; children: React.ReactNode;
}) {
  const styles = useStyles();
  const hasRail = useHasRail();
  const column = usePanelBeside();
  const sheet = !!panel && !column;
  const body = useRef<ViewRef>(null);
  const panelKey = panel?.key;
  const latestPanel = useRef(panel);
  useEffect(() => { latestPanel.current = panel; });

  // The page behind a sheet cannot be reached by keyboard or screen reader.
  useEffect(() => {
    if (Platform.OS !== 'web' || !sheet) return;
    const element = asElement(body.current);
    element?.setAttribute('inert', '');
    return () => element?.removeAttribute('inert');
  }, [sheet]);

  useEffect(() => {
    if (!panelKey) return;
    if (Platform.OS !== 'web') {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => { latestPanel.current?.onClose(); return true; });
      return () => subscription.remove();
    }
    // Closes on release, because closing may open a discard prompt and a Modal closes on the release of Escape.
    // The press decides who it is for: a dialog or menu over the panel handles its own.
    // It is captured because text fields on web keep key presses to themselves.
    let pressed = false;
    const onDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') pressed = !document.querySelector('[role="dialog"],[role="menu"]');
    };
    const onUp = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !pressed) return;
      pressed = false;
      latestPanel.current?.onClose();
    };
    document.addEventListener('keydown', onDown, true);
    document.addEventListener('keyup', onUp);
    return () => { document.removeEventListener('keydown', onDown, true); document.removeEventListener('keyup', onUp); };
  }, [panelKey]);

  return <MenuHost>
    <View style={styles.page}>
      <View ref={body} style={styles.main} accessibilityElementsHidden={sheet} importantForAccessibility={sheet ? 'no-hide-descendants' : 'auto'}>
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <Heading numberOfLines={1} style={[styles.title, !hasRail && styles.smallTitle]}>{title}</Heading>
            {hasRail && <View style={styles.context}>{context}</View>}
            <View style={[styles.actions, !hasRail && styles.actionsEnd]}>{actions}{onRefresh ? <IconButton icon="refresh" label="Refresh" onPress={onRefresh} /> : <RefreshButton />}</View>
          </View>
          {!hasRail && context ? <View style={styles.contextRow}>{context}</View> : null}
          {toolbar}
          {!onRefresh && <PageAlerts />}
          {banner}
        </View>
        {scroll
          ? <ScrollView style={styles.fill} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          : <View style={styles.fixedContent}>{children}</View>}
        {footer}
      </View>
      {sheet && <Pressable accessibilityRole="button" accessibilityLabel="Close panel" tabIndex={-1} onPress={panel.onClose} style={[StyleSheet.absoluteFill, styles.backdrop]} />}
      {/* One element for both layouts, so resizing the window never resets what is typed in a panel. */}
      {panel && <KeyboardAvoidingView key="panel" enabled={sheet} behavior={Platform.OS === 'ios' ? 'padding' : undefined} pointerEvents="box-none" style={sheet ? styles.sheetLayer : styles.column}>
        <PanelFrame panel={panel} sheet={sheet} />
      </KeyboardAvoidingView>}
    </View>
  </MenuHost>;
}

// A panel over the whole app is a dialog; one that belongs to its page is a region of it.
export function PanelFrame({ panel, sheet, role = 'region', style }: { panel: PagePanel; sheet: boolean; role?: 'region' | 'dialog'; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  const heading = useRef<ViewRef>(null);

  // Focus moves into the panel, and back to whatever opened it once it closes.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const active = document.activeElement;
    const trigger = active instanceof HTMLElement && active !== document.body ? active : null;
    return () => {
      setTimeout(() => {
        // Only when closing the panel left focus nowhere; a click elsewhere keeps its own focus.
        if ((!document.activeElement || document.activeElement === document.body) && trigger?.isConnected) trigger.focus();
      }, 0);
    };
  }, []);
  useEffect(() => {
    if (Platform.OS === 'web') asElement(heading.current)?.focus({ preventScroll: true });
  }, [panel.key]);

  return <View accessibilityViewIsModal={sheet || role === 'dialog'} role={role} accessibilityLabel={panel.title} style={[sheet ? styles.sheet : styles.panel, style]}>
    <View ref={heading} {...(Platform.OS === 'web' ? { tabIndex: -1 as const } : null)} style={styles.panelHeader}>
      <Text accessibilityRole="header" numberOfLines={2} style={styles.panelTitle}>{panel.title}</Text>
      <IconButton icon="close" label={`Close ${panel.title}`} onPress={panel.onClose} />
    </View>
    {/* A sheet already moves above the iOS keyboard; a side panel stays put, so its content scrolls clear instead. */}
    <ScrollView key={panel.key} automaticallyAdjustKeyboardInsets={!sheet} style={styles.panelScroll} contentContainerStyle={styles.panelContent} keyboardShouldPersistTaps="handled">{panel.content}</ScrollView>
    {panel.footer && <View style={styles.panelFooter}>{panel.footer}</View>}
  </View>;
}

// A titled group inside a panel.
export function PanelSection({ title, children }: { title?: string; children: React.ReactNode }) {
  const styles = useStyles();
  return <View style={styles.section}>
    {title && <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>}
    {children}
  </View>;
}

const useStyles = makeStyles((colors) => ({
  page: { flex: 1, minHeight: 0, flexDirection: 'row' },
  main: { flex: 1, minWidth: 0, minHeight: 0 },
  fill: { flex: 1 },
  header: { paddingHorizontal: 16, paddingVertical: 10, gap: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 24, lineHeight: 30, letterSpacing: -0.3, flexShrink: 1 },
  smallTitle: { fontSize: 20, lineHeight: 26 },
  context: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  contextRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  actionsEnd: { marginLeft: 'auto' },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 40, gap: 14 },
  fixedContent: { flex: 1, minHeight: 0, paddingHorizontal: 16 },

  backdrop: { backgroundColor: colors.backdrop, zIndex: 20 },
  column: { width: panelWidth, minHeight: 0 },
  sheetLayer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, justifyContent: 'flex-end', zIndex: 21 },
  panel: { flex: 1, minHeight: 0, backgroundColor: colors.surface, borderLeftWidth: 1, borderLeftColor: colors.border },
  sheet: { maxHeight: '88%', flexShrink: 1, backgroundColor: colors.raised, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, boxShadow: colors.shadowSheet },
  panelHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 52, paddingLeft: 16, paddingRight: 8, borderBottomWidth: 1, borderBottomColor: colors.border, outlineWidth: 0 },
  panelTitle: { flex: 1, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  panelScroll: { flexShrink: 1 },
  panelContent: { padding: 16, gap: 16 },
  panelFooter: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: colors.border },
  section: { gap: 10 },
  sectionTitle: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.muted },
}));
