import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { makeStyles } from '../theme/make-styles';
import { useTheme } from '../theme/theme-provider';
import { radius } from '../theme/tokens';
import { Icon, type IconName } from './icon';
import { IconButton, useUiStyles, useCompactControls, type ViewRef } from './ui';
import { Text } from './text';

export type MenuItem = { title: string; onPress: () => void; icon?: IconName; detail?: string; disabled?: boolean; selected?: boolean; danger?: boolean };
type Anchor = { x: number; y: number; width: number; height: number };
type OpenMenu = { label: string; items: MenuItem[]; anchor: Anchor; trigger: ViewRef };
type Menus = { open: (label: string, items: MenuItem[], trigger: ViewRef) => void };

const Context = createContext<Menus | null>(null);
const menuWidth = 270;
const edge = 8;

const asElement = (view: ViewRef | null) => view as unknown as HTMLElement | null;

// Draws menus over the whole page, so a menu inside a scrolling grid or panel is never cut off. They are drawn in
// place rather than in a Modal, so choosing an item can open a confirmation dialog straight away on iOS.
export function MenuHost({ children }: { children: React.ReactNode }) {
  const styles = useStyles();
  const root = useRef<ViewRef>(null);
  const list = useRef<ViewRef>(null);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const menus = useMemo<Menus>(() => ({
    open: (label, items, trigger) => root.current?.measureInWindow((rootX, rootY) => trigger.measureInWindow((x, y, width, height) =>
      setMenu({ label, items, trigger, anchor: { x: x - rootX, y: y - rootY, width, height } }))),
  }), []);

  useEffect(() => {
    if (!menu) return;
    if (Platform.OS !== 'web') {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => { setMenu(null); return true; });
      return () => subscription.remove();
    }
    const entries = () => [...(asElement(list.current)?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])') ?? [])];
    entries()[0]?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Tab') {
        event.preventDefault(); event.stopPropagation();
        setMenu(null);
        asElement(menu.trigger)?.focus();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const items = entries();
        const index = items.indexOf(document.activeElement as HTMLElement);
        items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus();
      }
    };
    // Captured first, so Escape closes the menu and not the panel behind it.
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [menu]);

  const below = menu ? size.height - (menu.anchor.y + menu.anchor.height) : 0;
  const upward = !!menu && below < 260 && menu.anchor.y > below;
  return <Context.Provider value={menus}>
    <View ref={root} collapsable={false} style={styles.host} onLayout={(event) => setSize(event.nativeEvent.layout)}>
      {children}
      {menu && <View style={[StyleSheet.absoluteFill, styles.layer]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close menu" tabIndex={-1} onPress={() => setMenu(null)} style={StyleSheet.absoluteFill} />
        <View ref={list} role="menu" accessibilityLabel={menu.label} style={[styles.menu, {
          left: Math.max(edge, Math.min(menu.anchor.x, size.width - menuWidth - edge)),
          maxHeight: Math.max(120, Math.min(420, (upward ? menu.anchor.y : below) - 2 * edge)),
        }, upward ? { bottom: size.height - menu.anchor.y + 4 } : { top: menu.anchor.y + menu.anchor.height + 4 }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.items}>
            {menu.items.map((item, index) => <MenuRow key={`${index}-${item.title}`} item={item} onPress={() => {
              setMenu(null);
              // Focus goes back to the trigger first, so whatever the item opens can return it there.
              if (Platform.OS === 'web') asElement(menu.trigger)?.focus();
              item.onPress();
            }} />)}
          </ScrollView>
        </View>
      </View>}
    </View>
  </Context.Provider>;
}

function MenuRow({ item, onPress }: { item: MenuItem; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [active, setActive] = useState(false);
  const color = item.danger ? colors.dangerText : item.selected ? colors.primaryText : colors.text;
  return <Pressable role="menuitem" accessibilityLabel={`${item.title}${item.detail ? `, ${item.detail}` : ''}${item.selected ? ', selected' : ''}`} accessibilityState={{ disabled: !!item.disabled }}
    disabled={item.disabled} onPress={onPress} onHoverIn={() => setActive(true)} onHoverOut={() => setActive(false)} onFocus={() => setActive(true)} onBlur={() => setActive(false)}
    style={[styles.row, active && !item.disabled && styles.rowActive, item.disabled && styles.rowDisabled]}>
    {item.icon && <Icon name={item.icon} size={17} color={item.danger ? colors.dangerText : colors.muted} />}
    <View style={styles.rowText}>
      <Text style={{ color, fontWeight: item.selected ? '700' : '500', fontSize: 14, lineHeight: 19 }}>{item.title}</Text>
      {item.detail ? <Text style={styles.detail}>{item.detail}</Text> : null}
    </View>
    {item.selected && <Icon name="check" size={16} color={colors.primaryText} />}
  </Pressable>;
}

function useMenus(): Menus {
  const menus = useContext(Context);
  if (!menus) throw new Error('MenuHost is missing.');
  return menus;
}

// The ⋯ button for a page's or row's less common actions.
export function OverflowMenu({ label, items, disabled = false }: { label: string; items: MenuItem[]; disabled?: boolean }) {
  const menus = useMenus();
  const trigger = useRef<ViewRef>(null);
  if (!items.length) return null;
  return <IconButton ref={trigger} icon="more" label={label} disabled={disabled} onPress={() => { if (trigger.current) menus.open(label, items, trigger.current); }} />;
}

// Makes a heading or a row's first cell open a menu about it.
export function MenuArea({ label, items, style, children }: { label: string; items: MenuItem[]; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const menus = useMenus();
  const { colors } = useTheme();
  const trigger = useRef<ViewRef>(null);
  const [hovered, setHovered] = useState(false);
  return <Pressable ref={trigger} accessibilityRole="button" accessibilityLabel={label} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
    onPress={() => { if (trigger.current) menus.open(label, items, trigger.current); }} style={({ pressed }) => [style, (hovered || pressed) && { backgroundColor: colors.hover }]}>{children}</Pressable>;
}

// A button that shows the current choice and opens a menu of the others.
export function MenuButton({ title, label, items, disabled = false, icon }: { title: string; label: string; items: MenuItem[]; disabled?: boolean; icon?: IconName }) {
  const menus = useMenus();
  const uiStyles = useUiStyles();
  const compact = useCompactControls();
  const { colors } = useTheme();
  const trigger = useRef<ViewRef>(null);
  const [hovered, setHovered] = useState(false);
  return <Pressable ref={trigger} accessibilityRole="button" accessibilityLabel={`${label}: ${title}`} accessibilityState={{ disabled }} disabled={disabled}
    onPress={() => { if (trigger.current) menus.open(label, items, trigger.current); }} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
    style={({ pressed }) => [uiStyles.button, compact && uiStyles.compactButton, { flexShrink: 1, minWidth: 0 }, hovered && !disabled && uiStyles.hoveredButton, pressed && uiStyles.pressed, disabled && uiStyles.disabled]}>
    {icon && <Icon name={icon} size={16} color={colors.muted} />}
    <Text numberOfLines={1} style={uiStyles.buttonText}>{title}</Text>
    <Icon name="chevronDown" size={15} color={colors.muted} />
  </Pressable>;
}

const useStyles = makeStyles((colors) => ({
  host: { flex: 1, minHeight: 0 },
  layer: { zIndex: 50 },
  menu: { position: 'absolute', width: menuWidth, backgroundColor: colors.raised, borderRadius: radius.control, borderWidth: 1, borderColor: colors.border, boxShadow: colors.shadowLifted, overflow: 'hidden' },
  items: { padding: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.small },
  rowActive: { backgroundColor: colors.hover },
  rowDisabled: { opacity: 0.5 },
  rowText: { flex: 1, minWidth: 0 },
  detail: { color: colors.muted, fontSize: 12, lineHeight: 16 },
}));
