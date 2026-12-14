import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { clubPriorities, groupSlotsByMonth, memberVotes } from '../../domain/cycle-overview';
import { formatDay, formatMonth } from '../../domain/assignment-issue';
import type { Club, Cycle, Data } from '../../domain/model';
import { makeStyles } from '../../theme/make-styles';
import { useTheme } from '../../theme/theme-provider';
import { radius } from '../../theme/tokens';
import { Icon } from '../icon';
import { Text } from '../text';
import { StatusChip } from '../toolbar';
import { Note } from '../ui';
import { PanelSection } from '../workspace-page';

export type ClubProgress = { club: Club; voted: number; members: number; ranking: 'Finalized' | 'Combined' | 'No votes'; meetings: number; assigned: number };

// How far each club has got: who has voted, whether its order is settled, and how many meetings have a kit.
export function cycleProgress(data: Data, cycle: Cycle): ClubProgress[] {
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

export function CycleTable({ rows, selectedId, onSelect, empty }: { rows: ClubProgress[]; selectedId: string | null; onSelect: (clubId: string) => void; empty: string }) {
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
    {width > 0 && rows.map((row) => <Row key={row.club.id} row={row} table={table} selected={row.club.id === selectedId} onPress={() => onSelect(row.club.id)} />)}
  </ScrollView>;
}

function Row({ row, table, selected, onPress }: { row: ClubProgress; table: boolean; selected: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [hovered, setHovered] = useState(false);
  const voted = `${row.voted} of ${row.members}`;
  const meetings = row.meetings ? `${row.assigned} of ${row.meetings}` : 'No meetings';
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={`${row.club.name}, ${voted} members voted, ${row.ranking}, ${row.meetings ? `${meetings} meetings have a kit` : 'no meetings'}`}
    onPress={onPress} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} style={[styles.row, hovered && styles.hovered, selected && styles.selected]}>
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

// One club's part in a cycle: its meetings, its ranking and who has voted.
export function CycleClub({ data, cycle, club }: { data: Data; cycle: Cycle; club: Club }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const titles = new Map(data.titles.map((title) => [title.id, title.name]));
  const people = new Map(data.people.map((person) => [person.id, person.name]));
  const finalized = cycle.finalized[club.id] ?? [];
  const priorities = clubPriorities(data, cycle, club.id);
  const votes = memberVotes(data.memberships, data.ballots, cycle.id, club.id);
  const bookFor = (slotId: string) => {
    const kit = data.kits.find((item) => item.id === data.assignments.find((assignment) => assignment.cycleId === cycle.id && assignment.slotId === slotId)?.kitId);
    return kit ? `${titles.get(kit.titleId) ?? 'Unavailable title'} (${kit.barcode})` : null;
  };
  const meetings = groupSlotsByMonth(cycle.slots, club.id).flatMap((group) => group.slots);
  return <>
    <PanelSection title={`Meetings (${meetings.length})`}>
      {meetings.length === 0 && <Note>No meetings for this club in this cycle.</Note>}
      <View>{meetings.map((slot) => {
        const book = bookFor(slot.id);
        return <View key={slot.id} style={styles.line}>
          <Text style={styles.when}>{slot.meeting ? formatDay(slot.meeting) : formatMonth(slot.month)}</Text>
          <Text style={[styles.text, !book && { color: colors.muted }]}>{book ?? 'No kit assigned'}</Text>
        </View>;
      })}</View>
    </PanelSection>
    <PanelSection title="Ranking">
      <View style={{ flexDirection: 'row' }}><StatusChip tone={finalized.length ? 'success' : 'neutral'}>{finalized.length ? 'Finalized by the club' : 'Combined from member votes'}</StatusChip></View>
      {finalized.length > 0 ? <View>{finalized.map((id, index) => <View key={id} style={styles.line}>
        <Text style={styles.rank}>{index + 1}</Text><Text style={styles.text}>{titles.get(id) ?? 'Unknown title'}</Text>
      </View>)}</View>
        : priorities.length === 0 ? <Note>No titles selected yet.</Note> : <View>{priorities.map((item, index) => <View key={item.titleId} style={styles.line}>
          <Text style={styles.rank}>{index + 1}</Text>
          <Text style={[styles.text, item.history && { color: colors.muted }]}>{titles.get(item.titleId) ?? 'Unknown title'}{item.history ? ' · previously read' : ''}</Text>
          <Text style={styles.cell}>{`${item.supporters} ${item.supporters === 1 ? 'member' : 'members'}`}</Text>
        </View>)}</View>}
    </PanelSection>
    <PanelSection title={`Voted (${votes.filter((vote) => vote.voted).length} of ${votes.length})`}>
      {votes.length === 0 && <Note>No members in this club.</Note>}
      <View>{votes.map((vote) => <View key={vote.personId} style={styles.line}>
        <Text style={styles.text}>{people.get(vote.personId) ?? 'Unknown member'}</Text>
        <Text style={[styles.cell, !vote.voted && { color: colors.warningText }]}>{vote.voted ? `${vote.selected.length} ranked` : 'Not voted'}</Text>
      </View>)}</View>
    </PanelSection>
  </>;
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
  selected: { backgroundColor: colors.primarySoft, borderRadius: radius.small },
  name: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  cell: { fontSize: 13, lineHeight: 18, color: colors.muted },
  votes: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  track: { flex: 1, maxWidth: 110, height: 6, borderRadius: 3, backgroundColor: colors.sunken, overflow: 'hidden' },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
  empty: { color: colors.muted, paddingVertical: 24 },
  line: { flexDirection: 'row', gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border },
  when: { width: 96, fontSize: 13, lineHeight: 18, color: colors.muted },
  rank: { width: 22, fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.primaryText },
  text: { flex: 1, fontSize: 13, lineHeight: 18 },
}));
