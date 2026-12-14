import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import type { Title } from '../../domain/model';
import { makeStyles } from '../../theme/make-styles';
import { useTheme } from '../../theme/theme-provider';
import { radius } from '../../theme/tokens';
import { Icon } from '../icon';
import { Text } from '../text';

export type ClubRow = { id: string; name: string; branch: string; leader: string | null; meets: string; members: number; kits: number; read: Title[] };

const memberCount = (row: ClubRow) => `${row.members} ${row.members === 1 ? 'member' : 'members'}`;
// What a screen reader hears for a club, the same in the list and the gallery.
export const clubRowLabel = (row: ClubRow) => `${row.name}, ${row.branch}, ${row.leader ? `leader ${row.leader}` : 'no leader'}, ${memberCount(row)}`;

// Every club in a line each. Selecting one opens its details.
export function ClubTable({ rows, selectedId, descending, onSort, onSelect, empty }: {
  rows: ClubRow[]; selectedId: string | null; descending: boolean; onSort: () => void; onSelect: (clubId: string) => void; empty: string;
}) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const table = width >= 640;
  return <ScrollView style={styles.fill} contentContainerStyle={styles.content} stickyHeaderIndices={table ? [0] : undefined} keyboardShouldPersistTaps="handled"
    onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
    {table && <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel={descending ? 'Sort list A to Z' : 'Sort list Z to A'} onPress={onSort} style={styles.wide}><Text style={[styles.heading, styles.active]}>{`Club ${descending ? '↓' : '↑'}`}</Text></Pressable>
      <Text style={[styles.heading, styles.column]}>Leader</Text>
      <Text style={[styles.heading, styles.wide]}>Meets</Text>
      <Text style={[styles.heading, styles.number]}>Members</Text>
      <Text style={[styles.heading, styles.number]}>Kits</Text>
    </View>}
    {rows.length === 0 && <Text style={styles.empty}>{empty}</Text>}
    {width > 0 && rows.map((row) => <Row key={row.id} row={row} table={table} selected={row.id === selectedId} onPress={() => onSelect(row.id)} />)}
  </ScrollView>;
}

function Row({ row, table, selected, onPress }: { row: ClubRow; table: boolean; selected: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [hovered, setHovered] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={clubRowLabel(row)}
    onPress={onPress} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} style={[styles.row, hovered && styles.hovered, selected && styles.selected]}>
    <View style={styles.wide}>
      <Text numberOfLines={1} style={styles.name}>{row.name}</Text>
      <Text numberOfLines={1} style={styles.cell}>{table ? row.branch : `${row.branch} · ${memberCount(row)}`}</Text>
      {!table && <Text numberOfLines={1} style={row.leader ? styles.cell : styles.warning}>{row.leader ? `Leader: ${row.leader}` : 'No leader'}</Text>}
    </View>
    {table ? <>
      <Text numberOfLines={1} style={[row.leader ? styles.cell : styles.warning, styles.column]}>{row.leader ?? 'No leader'}</Text>
      <Text numberOfLines={2} style={[styles.cell, styles.wide]}>{row.meets}</Text>
      <Text style={[styles.cell, styles.number]}>{row.members}</Text>
      <Text style={[styles.cell, styles.number]}>{row.kits}</Text>
    </> : <Icon name="chevronRight" size={16} color={colors.muted} />}
  </Pressable>;
}

const useStyles = makeStyles((colors) => ({
  fill: { flex: 1, minHeight: 0 },
  content: { paddingBottom: 32 },
  header: { flexDirection: 'row', gap: 12, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.background },
  heading: { fontSize: 12, lineHeight: 18, fontWeight: '700', color: colors.muted, paddingVertical: 7 },
  active: { color: colors.primaryText },
  wide: { flex: 3, minWidth: 0 },
  column: { flex: 2, minWidth: 0 },
  number: { width: 64 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border },
  hovered: { backgroundColor: colors.hover },
  selected: { backgroundColor: colors.primarySoft, borderRadius: radius.small },
  name: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  cell: { fontSize: 13, lineHeight: 18, color: colors.muted },
  warning: { fontSize: 13, lineHeight: 18, color: colors.warningText, fontWeight: '600' },
  empty: { color: colors.muted, paddingVertical: 24 },
}));
