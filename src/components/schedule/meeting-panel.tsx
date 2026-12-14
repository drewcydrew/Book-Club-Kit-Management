import { View } from 'react-native';
import { formatDay } from '../../domain/assignment-issue';
import { assignmentProblems, loanOverrun } from '../../domain/logic';
import type { Assignment, Data, Kit, Title } from '../../domain/model';
import { makeStyles } from '../../theme/make-styles';
import { Message } from '../message';
import { Text } from '../text';
import { TitleCover } from '../title-cover';
import { Action } from '../ui';

// One scheduled meeting: its book, its dates and anything wrong with it.
export function MeetingPanel({ data, assignment, title, kit, clubName, priority, clubCount, onHighlight, onEdit }: {
  data: Data; assignment: Assignment; title: Title | undefined; kit: Kit | undefined; clubName: string; priority: number | null;
  // How many shown clubs are scheduled to read this title.
  clubCount: number; onHighlight?: () => void; onEdit?: () => void;
}) {
  const styles = useStyles();
  const overrun = loanOverrun(data, assignment);
  const clubs = `${clubCount} ${clubCount === 1 ? 'club' : 'clubs'}`;
  const dates = [['Pickup', assignment.ready], ['Meeting', assignment.meeting], ['Return', assignment.due]] as const;
  return <>
    <View style={styles.book}>
      <TitleCover coverUrl={title?.coverUrl} isbn={title?.isbn ?? ''} style={{ width: 80, height: 120, marginRight: 0 }} />
      <View style={styles.bookText}>
        <Text style={styles.title}>{title?.name ?? 'Unavailable title'}</Text>
        {title?.author ? <Text style={styles.muted}>{title.author}</Text> : null}
        <Text style={styles.muted}>{priority === null ? 'Not ranked by this club' : `Priority ${priority} for this club`}</Text>
        <Text style={styles.muted}>{`${kit?.barcode ?? 'Unavailable kit'}${assignment.locked ? ' · Locked' : ''}`}</Text>
      </View>
    </View>
    <View style={styles.dates}>
      {dates.map(([label, date]) => <View key={label} style={styles.date}><Text style={styles.muted}>{label}</Text><Text style={styles.dateText}>{formatDay(date)}</Text></View>)}
    </View>
    {assignmentProblems(data, assignment, data.assignments).map((problem) => <Message key={problem}>{problem}</Message>)}
    {overrun && <Message tone="warning">{overrun}</Message>}
    {onEdit && <Action tone="primary" title="Edit meeting" accessibilityLabel={`Edit meeting for ${clubName}`} onPress={onEdit} />}
    {onHighlight && <Action title={`Highlight title (${clubs})`} accessibilityLabel={`Highlight title across the schedule, assigned to ${clubs}`} onPress={onHighlight} />}
  </>;
}

const useStyles = makeStyles((colors) => ({
  book: { flexDirection: 'row', gap: 14 },
  bookText: { flex: 1, gap: 4 },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  dates: { flexDirection: 'row', gap: 8, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, paddingVertical: 12 },
  date: { flex: 1, gap: 2 },
  dateText: { fontWeight: '600', fontSize: 14, lineHeight: 19 },
}));
