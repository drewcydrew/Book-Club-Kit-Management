import React, { createContext, useContext, useState } from 'react';
import { Platform, Pressable, ScrollView, TextInput, View, type TextInputProps } from 'react-native';
import { useStore } from '../state/store';
import { useShared } from '../state/shared';
import { fonts } from '../theme/fonts';
import { useHasRail } from '../theme/layout';
import { makeStyles } from '../theme/make-styles';
import { useTheme } from '../theme/theme-provider';
import { radius } from '../theme/tokens';
import { Icon, type IconName } from './icon';
import { Message } from './message';
import { Heading, Text } from './text';

export const narrowWidth = 600;
export type ViewRef = React.ComponentRef<typeof View>;

// Problems every page reports above its content: failed loads, failed saves and records that point at missing ones.
export function PageAlerts() {
  const { data, error } = useStore();
  const shared = useShared();
  const { scope } = shared;
  const member = data.people.find((person) => person.id === data.selectedPersonId)?.role === 'member';
  const hasClubs = ['home', 'preferences', 'schedule', 'clubs', 'admin'].includes(scope);
  const hasLabels = scope === 'catalog' || ((scope === 'preferences' || scope === 'schedule') && member);
  const missingSharedReferences =
    (hasClubs && data.memberships.some((membership) => !data.people.some((person) => person.id === membership.personId) || !data.clubs.some((club) => club.id === membership.clubId))) ||
    (hasClubs && data.cycles.some((cycle) => cycle.slots.some((slot) => !data.clubs.some((club) => club.id === slot.clubId)))) ||
    (hasClubs && data.assignments.some((assignment) => !data.clubs.some((club) => club.id === assignment.clubId) || !data.kits.some((kit) => kit.id === assignment.kitId))) ||
    (hasLabels && data.titles.some((title) => title.labelIds.some((labelId) => !data.kitLabels.some((label) => label.id === labelId)))) ||
    data.ballots.some((ballot) => !data.clubs.some((club) => club.id === ballot.clubId) || ballot.ranking.some((id) => !data.titles.some((title) => title.id === id))) ||
    data.events.some((event) => !data.kits.some((kit) => kit.id === event.kitId));
  return <>
    {error ? <Message>Unable to save: {error}</Message> : null}
    {shared.error ? <Message>{shared.error}</Message> : null}
    {missingSharedReferences ? <Message>Some shared records reference unavailable users, clubs, titles or kits. Refresh the page, and tell your library if this stays.</Message> : null}
  </>;
}

export function RefreshButton() {
  const shared = useShared();
  return <IconButton icon="refresh" label="Refresh page data" disabled={shared.saving} onPress={() => { void shared.refresh().catch(() => undefined); }} />;
}

export function Page({ title, children, wide = false }: { title: string; children: React.ReactNode; wide?: boolean }) {
  const styles = useUiStyles();
  return <ScrollView contentContainerStyle={[styles.page, wide && styles.widePage]} keyboardShouldPersistTaps="handled">
    <View style={styles.titleRow}>
      <Heading style={styles.heading}>{title}</Heading>
      <RefreshButton />
    </View>
    <PageAlerts />
    {children}
  </ScrollView>;
}

// Touch layouts keep 44px targets; a desktop browser has a precise pointer, so its controls can be smaller.
export function useCompactControls(): boolean {
  return useHasRail() && Platform.OS === 'web';
}

// A button showing only an icon. The label is required: it is all that assistive technology has to go on.
export const IconButton = React.forwardRef<ViewRef, { icon: IconName; label: string; onPress: () => void; disabled?: boolean; expanded?: boolean; size?: number }>(
  function IconButton({ icon, label, onPress, disabled = false, expanded, size = 18 }, ref) {
    const styles = useUiStyles();
    const { colors } = useTheme();
    const compact = useCompactControls();
    const [hovered, setHovered] = useState(false);
    const button = <Pressable ref={ref} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, ...(expanded === undefined ? {} : { expanded }) }}
      disabled={disabled} onPress={onPress} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
      style={({ pressed }) => [styles.iconButton, compact && styles.compactIconButton, (hovered || expanded) && !disabled && styles.hoveredButton, pressed && styles.pressed, disabled && styles.disabled]}>
      <Icon name={icon} size={size} color={colors.muted} />
    </Pressable>;
    return Platform.OS === 'web' ? <span title={label} style={{ display: 'contents' }}>{button}</span> : button;
  });

// `grow` fills the height of a grid cell.
export function Card({ children, soft = false, grow = false }: { children: React.ReactNode; soft?: boolean; grow?: boolean }) {
  const styles = useUiStyles();
  return <View style={[styles.card, soft && styles.softCard, grow && styles.growCard]}>{children}</View>;
}

export function Label({ children }: { children: React.ReactNode }) {
  const styles = useUiStyles();
  return <Text style={styles.label}>{children}</Text>;
}

// A text box in the app's style, with themed placeholder, cursor and keyboard.
export function Input({ style, onFocus, onBlur, ...props }: TextInputProps) {
  const styles = useUiStyles();
  const { colors, scheme } = useTheme();
  const [focused, setFocused] = useState(false);
  return <TextInput placeholderTextColor={colors.muted} selectionColor={colors.primaryText} keyboardAppearance={scheme} {...props}
    onFocus={(event) => { setFocused(true); onFocus?.(event); }} onBlur={(event) => { setFocused(false); onBlur?.(event); }}
    style={[styles.input, style, focused && styles.inputFocused, props.editable === false && styles.inputDisabled]} />;
}

export function Field({ label, value, onChangeText, placeholder, editable = true, multiline = false }: { label: string; value: string; onChangeText: (value: string) => void; placeholder?: string; editable?: boolean; multiline?: boolean }) {
  const styles = useUiStyles();
  return <View style={{ gap: 6 }}><Label>{label}</Label><Input accessibilityLabel={label} value={value} onChangeText={onChangeText} placeholder={placeholder} editable={editable} multiline={multiline} style={multiline && styles.multilineInput} /></View>;
}

const InActionRow = createContext(false);

// A button on its own fills a phone's width, but keeps its natural width on larger screens.
export function Action({ title, onPress, disabled = false, selected, expanded, tone = 'default', accessibilityLabel, description }: {
  title: string; onPress: () => void; disabled?: boolean; selected?: boolean; expanded?: boolean; tone?: 'default' | 'primary' | 'danger' | 'quiet'; accessibilityLabel?: string; description?: string;
}) {
  const styles = useUiStyles();
  const { colors } = useTheme();
  const inRow = useContext(InActionRow);
  const wide = useHasRail();
  const compact = useCompactControls();
  const [hovered, setHovered] = useState(false);
  const hover = hovered && !disabled;
  const button = <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? (selected === undefined ? undefined : `${title}, ${selected ? 'selected' : 'not selected'}`)} accessibilityHint={description} accessibilityState={{ disabled, ...(selected === undefined ? {} : { selected }), ...(expanded === undefined ? {} : { expanded }) }} disabled={disabled} onPress={onPress}
    onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
    style={({ pressed }) => [styles.button, compact && styles.compactButton, wide && !inRow && styles.naturalWidth, hover && styles.hoveredButton, tone === 'primary' && styles.primaryButton, tone === 'primary' && hover && styles.hoveredPrimaryButton,
      tone === 'danger' && styles.dangerButton, tone === 'danger' && hover && styles.hoveredDangerButton, tone === 'quiet' && styles.quietButton, selected && styles.selectedButton, pressed && styles.pressed, disabled && styles.disabled]}>
    {selected && <Icon name="check" size={16} color={colors.primaryText} strokeWidth={2.5} />}
    <Text style={[styles.buttonText, tone === 'primary' && styles.primaryButtonText, tone === 'danger' && styles.dangerButtonText, tone === 'quiet' && styles.quietButtonText, selected && styles.selectedButtonText]}>{title}</Text>
  </Pressable>;
  return Platform.OS === 'web' && description ? <span title={description} style={{ display: 'contents' }}>{button}</span> : button;
}

export function Actions({ children }: { children: React.ReactNode }) {
  return <InActionRow.Provider value><View style={actionsRow}>{children}</View></InActionRow.Provider>;
}

export function Note({ children }: { children: React.ReactNode }) {
  const styles = useUiStyles();
  return <Text style={styles.note}>{children}</Text>;
}

const actionsRow = { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' } as const;

export const useUiStyles = makeStyles((colors) => ({
  page: { paddingHorizontal: 20, paddingTop: 16, gap: 14, width: '100%', maxWidth: 1050, alignSelf: 'center', paddingBottom: 60 },
  widePage: { maxWidth: '100%' },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 16, rowGap: 4 },
  heading: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, color: colors.text, letterSpacing: -0.3 },
  label: { fontWeight: '600', color: colors.text, fontSize: 16, lineHeight: 22 },
  card: { backgroundColor: colors.surface, padding: 16, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, gap: 12, boxShadow: colors.shadowCard },
  softCard: { boxShadow: 'none' },
  growCard: { flexGrow: 1 },
  input: { borderWidth: 1, borderColor: colors.controlBorder, borderRadius: radius.control, paddingHorizontal: 12, paddingVertical: 10, color: colors.text, backgroundColor: colors.surface, minHeight: 44, fontFamily: fonts.body, fontSize: 16 },
  inputFocused: { borderColor: colors.primaryText, boxShadow: `0 0 0 1px ${colors.primaryText}` },
  inputDisabled: { backgroundColor: colors.sunken, color: colors.muted },
  multilineInput: { minHeight: 96, textAlignVertical: 'top' },
  button: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.controlBorder, borderRadius: radius.control, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, maxWidth: '100%', justifyContent: 'center' },
  compactButton: { minHeight: 36, paddingVertical: 7, paddingHorizontal: 12 },
  iconButton: { width: 44, height: 44, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  compactIconButton: { width: 36, height: 36 },
  naturalWidth: { alignSelf: 'flex-start' },
  hoveredButton: { backgroundColor: colors.hover },
  buttonText: { color: colors.text, fontWeight: '600', fontSize: 14, lineHeight: 20, textAlign: 'center', flexShrink: 1 },
  primaryButton: { backgroundColor: colors.primary, borderColor: colors.primary },
  hoveredPrimaryButton: { backgroundColor: colors.primaryHover, borderColor: colors.primaryHover },
  primaryButtonText: { color: colors.onPrimary },
  dangerButton: { borderColor: colors.dangerText },
  hoveredDangerButton: { backgroundColor: colors.dangerSoft },
  dangerButtonText: { color: colors.dangerText },
  quietButton: { backgroundColor: 'transparent', borderColor: 'transparent', paddingHorizontal: 4 },
  quietButtonText: { color: colors.primaryText },
  selectedButton: { backgroundColor: colors.primarySoft, borderColor: colors.primaryText },
  selectedButtonText: { color: colors.primaryText },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.5 },
  note: { color: colors.muted, lineHeight: 21 },
  error: { color: colors.dangerText, fontWeight: '500', lineHeight: 21 },
}));
