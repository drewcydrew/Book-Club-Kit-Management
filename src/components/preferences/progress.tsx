import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { memberVotes } from '../../domain/cycle-overview';
import type { Club, Cycle, Data } from '../../domain/model';
import { makeStyles } from '../../theme/make-styles';
import { useTheme } from '../../theme/theme-provider';
import { Icon } from '../icon';
import { Text } from '../text';

export type ClubProgress = { club: Club; voted: number; members: number; ranking: 'Finalized' | 'Combined' | 'No votes'; meetings: number; assigned: number };

// How far each club has got: who has voted, whether its order is settled, and how many meetings have a kit.
export function planProgress(data: Data, cycle: Cycle): ClubProgress[] {
  const assigned = new Set(data.assignments.filter((item) => item.cycleId === cycle.id).map((item) => item.slotId));
  return data.clubs.map((club) => {
    const votes = memberVotes(data.memberships, data.ballots, cycle.id, club.id);
    const voted = votes.filter((vote) => vote.voted).length;
    const slots = cycle.slots.filter((slot) => slot.clubId === club.id);
    return {
      club, voted, members: votes.length, meetings: slots.length, assigned: slots.filter((slot) => assigned.has(slot.id)).length,
      ranking: cycle.finalized[club.id]?.length ? 'Finalized' as const : voted ? 'Combined' as const : 'No votes' as const,
    };
  }).sort((a, b) => a.club.name.localeCompare(b.club.name));
}

export function ProgressTable({ rows, onSelect, empty }: { rows: ClubProgress[]; onSelect: (clubId: string) => void; empty: string }) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const table = width >= 600;
  return <ScrollView style={styles.fill} contentContainerStyle={styles.content} stickyHeaderIndices={table ? [0] : undefined} keyboardShouldPersistTaps="handled"
    onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
    {table && <View style={styles.header}>
      <Text style={[styles.heading, styles.wide]}>Club</Text>
      <Text style={[styles.heading, styles.column]}>Members voted</Text>
      <Text style={[styles.heading, styles.column]}>Ranking</Text>
      <Text style={[styles.heading, styles.column]}>Meetings with a kit</Text>
    </View>}
    {rows.length === 0 && <Text style={styles.empty}>{empty}</Text>}
    {width > 0 && rows.map((row) => <Row key={row.club.id} row={row} table={table} onPress={() => onSelect(row.club.id)} />)}
  </ScrollView>;
}

function Row({ row, table, onPress }: { row: ClubProgress; table: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [hovered, setHovered] = useState(false);
  const voted = `${row.voted} of ${row.members}`;
  const meetings = row.meetings ? `${row.assigned} of ${row.meetings}` : 'No meetings';
  return <Pressable accessibilityRole="button" accessibilityLabel={`${row.club.name}, ${voted} members voted, ${row.ranking}, ${row.meetings ? `${meetings} meetings have a kit` : 'no meetings'}`}
    onPress={onPress} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} style={[styles.row, hovered && styles.hovered]}>
    <View style={styles.wide}>
      <Text numberOfLines={1} style={styles.name}>{row.club.name}</Text>
      {!table && <Text numberOfLines={1} style={styles.cell}>{`${voted} voted · ${row.meetings ? `${meetings} meetings` : 'no meetings'}`}</Text>}
    </View>
    {table ? <>
      <View style={[styles.column, styles.votes]}>
        <View style={styles.track}><View style={[styles.bar, { width: `${row.members ? (row.voted / row.members) * 100 : 0}%` }]} /></View>
        <Text style={styles.cell}>{voted}</Text>
      </View>
      <Text style={[styles.column, styles.cell, row.ranking === 'No votes' && { color: colors.warningText }, row.ranking === 'Finalized' && { color: colors.successText }]}>{row.ranking}</Text>
      <Text style={[styles.column, styles.cell]}>{meetings}</Text>
    </> : <Icon name="chevronRight" size={16} color={colors.muted} />}
  </Pressable>;
}

const useStyles = makeStyles((colors) => ({
  fill: { flex: 1, minHeight: 0 },
  content: { paddingBottom: 32 },
  header: { flexDirection: 'row', gap: 12, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.background },
  heading: { fontSize: 12, lineHeight: 18, fontWeight: '700', color: colors.muted, paddingVertical: 7 },
  wide: { flex: 3, minWidth: 0 },
  column: { flex: 2, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border },
  hovered: { backgroundColor: colors.hover },
  name: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  cell: { fontSize: 13, lineHeight: 18, color: colors.muted },
  votes: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  track: { flex: 1, maxWidth: 110, height: 6, borderRadius: 3, backgroundColor: colors.sunken, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  empty: { color: colors.muted, paddingVertical: 24 },
}));
