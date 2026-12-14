import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { clubPriorities, memberVotes } from '../../domain/cycle-overview';
import { preferences } from '../../domain/logic';
import type { Club, Cycle, Data } from '../../domain/model';
import { makeStyles } from '../../theme/make-styles';
import { useTheme } from '../../theme/theme-provider';
import { Icon } from '../icon';
import { Text } from '../text';
import { StatusChip } from '../toolbar';
import { Note } from '../ui';
import { Columns } from './columns';
import { TitleRow } from './title-row';

// One club's ranking for a cycle, and which of its members have voted.
export function ClubPreferences({ data, cycle, club, onMember, onTitle }: { data: Data; cycle: Cycle; club: Club; onMember: (personId: string) => void; onTitle: (titleId: string) => void }) {
  const styles = useStyles();
  const finalized = Object.prototype.hasOwnProperty.call(cycle.finalized, club.id);
  const ranking = preferences(data, cycle, club.id);
  const titles = new Map(data.titles.map((title) => [title.id, title]));
  const support = new Map(clubPriorities(data, cycle, club.id).map((item) => [item.titleId, item.supporters]));
  const people = new Map(data.people.map((person) => [person.id, person]));
  const leaders = new Set(data.memberships.filter((item) => item.clubId === club.id && item.leader).map((item) => item.personId));
  const votes = memberVotes(data.memberships, data.ballots, cycle.id, club.id)
    .map((vote) => ({ ...vote, name: people.get(vote.personId)?.name ?? 'Unavailable user' })).sort((a, b) => a.name.localeCompare(b.name));
  const voted = votes.filter((vote) => vote.voted).length;
  return <Columns>
    <View>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.heading}>Club ranking</Text>
        <StatusChip tone={finalized ? 'success' : 'neutral'}>{finalized ? 'Finalized by the club' : 'Combined from member votes'}</StatusChip>
      </View>
      {ranking.length === 0 && <Note>No ranked titles yet.</Note>}
      {ranking.map((titleId, index) => {
        const count = support.get(titleId) ?? 0;
        return <TitleRow key={titleId} rank={index + 1} title={titles.get(titleId)} detail={`${count} ${count === 1 ? 'member' : 'members'}`} onPress={() => onTitle(titleId)} />;
      })}
    </View>
    <View>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.heading}>Members</Text>
        <StatusChip tone={votes.length > 0 && voted === votes.length ? 'success' : 'neutral'}>{`${voted} of ${votes.length} voted`}</StatusChip>
      </View>
      {votes.length === 0 && <Note>This club has no members yet.</Note>}
      {votes.map((vote) => <MemberRow key={vote.personId} name={vote.name} leader={leaders.has(vote.personId)} voted={vote.voted}
        detail={vote.voted ? `${vote.selected.length} ranked` : 'Not voted'} onPress={() => onMember(vote.personId)} />)}
    </View>
  </Columns>;
}

function MemberRow({ name, leader, voted, detail, onPress }: { name: string; leader: boolean; voted: boolean; detail: string; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [hovered, setHovered] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityLabel={`${name}${leader ? ', leader' : ''}, ${detail}. Show their choices`} onPress={onPress}
    onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} style={[styles.member, hovered && styles.hovered]}>
    <Text numberOfLines={1} style={styles.name}>{name}{leader ? <Text style={styles.detail}>{'  Leader'}</Text> : null}</Text>
    <Text style={[styles.detail, !voted && { color: colors.warningText }]}>{detail}</Text>
    <Icon name="chevronRight" size={15} color={colors.muted} />
  </Pressable>;
}

const useStyles = makeStyles((colors) => ({
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, minHeight: 38 },
  heading: { fontSize: 16, lineHeight: 22, fontWeight: '700' },
  member: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: colors.border },
  hovered: { backgroundColor: colors.hover },
  name: { flex: 1, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  detail: { fontSize: 13, lineHeight: 18, fontWeight: '400', color: colors.muted },
}));
