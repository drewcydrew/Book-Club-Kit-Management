import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import type { RankedItem } from './ranking-types';
import { TitleCover } from './title-cover';
import { makeStyles } from '../theme/make-styles';
import { Text } from './text';

// One line of the compact ranking used on narrow screens: place, cover, title, and buttons to move or remove it.
// `handle` is what the row is dragged by, which the web and the native app each make their own way.
export function RankingRow({ item, index, count, disabled, active, target, handle, onMove, onRemove, onShowDetails }: {
  item: RankedItem; index: number; count: number; disabled: boolean; active?: boolean; target?: boolean; handle?: ReactNode;
  onMove: (to: number) => void; onRemove: () => void; onShowDetails: () => void;
}) {
  const styles = useStyles();
  return <View style={[styles.row, active && styles.active, target && styles.target]}>
    <View style={styles.place}><Text style={[styles.placeText, index < 3 && styles.topText]}>{index + 1}</Text></View>
    <Pressable accessibilityRole="button" accessibilityLabel={`Show details for ${item.label}`} onPress={onShowDetails} style={({ pressed }) => [styles.coverWrap, pressed && styles.pressed]}>
      <TitleCover coverUrl={item.coverUrl} isbn={item.isbn} style={styles.cover} />
    </Pressable>
    <View style={styles.body}>
      <Text accessibilityLabel={`${item.label}, choice ${index + 1}`} style={styles.name} numberOfLines={1}>{item.label}</Text>
      {item.clubRead ? <Text style={styles.history} numberOfLines={1}>Already read by your club</Text>
        : item.author ? <Text style={styles.author} numberOfLines={1}>{item.author}</Text> : null}
      <View style={styles.buttons}>
        <Pill label="Top" accessibilityLabel={`Move ${item.label} to top`} disabled={disabled || index === 0} onPress={() => onMove(0)} />
        <Pill label="↑" accessibilityLabel={`Move ${item.label} earlier`} disabled={disabled || index === 0} onPress={() => onMove(index - 1)} />
        <Pill label="↓" accessibilityLabel={`Move ${item.label} later`} disabled={disabled || index === count - 1} onPress={() => onMove(index + 1)} />
        <Pill label="Remove" accessibilityLabel={`Remove ${item.label} from selections`} disabled={disabled} onPress={onRemove} />
      </View>
    </View>
    {handle}
  </View>;
}

function Pill({ label, accessibilityLabel, disabled, onPress }: { label: string; accessibilityLabel: string; disabled?: boolean; onPress: () => void }) {
  const styles = useStyles();
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled: !!disabled }}
    disabled={disabled} hitSlop={5} onPress={onPress}
    style={({ pressed }) => [styles.pill, pressed && styles.pillPressed, disabled && styles.pillDisabled]}>
    <Text style={styles.pillText}>{label}</Text>
  </Pressable>;
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: colors.surface },
  active: { borderColor: colors.primaryText, boxShadow: colors.shadowLifted },
  target: { borderColor: colors.primaryText, borderStyle: 'dashed', backgroundColor: colors.primarySoft },
  place: { width: 28, alignItems: 'center' },
  placeText: { fontSize: 17, fontWeight: '700', color: colors.muted },
  topText: { color: colors.primaryText },
  coverWrap: { width: 46, height: 69, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.coverBackground },
  cover: { width: '100%', height: '100%', borderRadius: 0, marginRight: 0 },
  pressed: { opacity: 0.8 },
  body: { flex: 1, minWidth: 0, gap: 2 },
  name: { fontWeight: '700', color: colors.text, fontSize: 15 },
  author: { color: colors.muted, fontSize: 13 },
  history: { color: colors.warningText, fontWeight: '600', fontSize: 12 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingTop: 4 },
  pill: { minWidth: 40, minHeight: 32, paddingHorizontal: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.controlBorder, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  pillPressed: { backgroundColor: colors.sunken },
  pillDisabled: { opacity: 0.4 },
  pillText: { color: colors.text, fontWeight: '600', fontSize: 13 },
}));
