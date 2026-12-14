import { View } from 'react-native';
import { memberBallot } from '../../domain/cycle-overview';
import type { Club, Cycle, Data, Person } from '../../domain/model';
import { makeStyles } from '../../theme/make-styles';
import { Text } from '../text';
import { Note } from '../ui';
import { Columns } from './columns';
import { TitleRow } from './title-row';

// One member's choices for one of their clubs, for staff to read.
export function MemberBallotView({ data, cycle, club, person, onTitle }: { data: Data; cycle: Cycle; club: Club; person: Person; onTitle: (titleId: string) => void }) {
  const styles = useStyles();
  const ballot = memberBallot(data, cycle.id, club.id, person.id);
  const titles = new Map(data.titles.map((title) => [title.id, title]));
  if (!ballot.voted) return <Note>{`${person.name} hasn't voted for ${club.name} in ${cycle.name}.`}</Note>;
  const list = (title: string, ids: string[], empty: string, ranked = false) => <View>
    <Text accessibilityRole="header" style={styles.heading}>{`${title} (${ids.length})`}</Text>
    {ids.length === 0 && <Note>{empty}</Note>}
    {ids.map((id, index) => <TitleRow key={id} rank={ranked ? index + 1 : undefined} title={titles.get(id)}
      detail={ranked && club.history.includes(id) ? 'Already read by this club' : undefined} onPress={() => onTitle(id)} />)}
  </View>;
  return <Columns>
    {list('Ranking', ballot.ranking, 'No ranked titles.', true)}
    <View style={{ gap: 24 }}>
      {list('Won’t read', ballot.wont, 'None.')}
      {list('Already read', ballot.read, 'None.')}
    </View>
  </Columns>;
}

const useStyles = makeStyles(() => ({
  heading: { fontSize: 16, lineHeight: 22, fontWeight: '700', paddingVertical: 8 },
}));
