import { useState } from 'react';
import { View } from 'react-native';
import { Action, Card, Label, Note } from './ui';
import { describeChange, type ScheduleChange } from '../domain/schedule-diff';
import { useTheme } from '../theme/theme-provider';
import { Text } from './text';

export type ScheduleIssueEntry = { slotId: string; clubId: string; month: string; text: string };

const LIMIT = 12;

// Lists what the draft changes against the published schedule, and every conflict found,
// grouped by club. Show opens the meeting editor on that meeting.
export function ScheduleChangesPanel({ changes, issues, clubName, kitName, onSelect, hasDraft }: {
  changes: readonly ScheduleChange[]; issues: readonly ScheduleIssueEntry[];
  clubName: (clubId: string) => string; kitName: (kitId: string) => string;
  onSelect?: (slotId: string) => void; hasDraft: boolean;
}) {
  const { colors } = useTheme();
  const [showAll, setShowAll] = useState(false);
  if (!changes.length && !issues.length) return null;
  type Row = { key: string; clubId: string; month: string; slotId: string; text: string; issue: boolean; selectable: boolean };
  const rows: Row[] = [
    ...issues.map((issue, index) => ({ key: `issue-${issue.slotId}-${index}`, ...issue, issue: true, selectable: true })),
    ...changes.map((change, index) => ({ key: `change-${change.slotId}-${change.change}-${index}`, clubId: change.clubId, month: change.month,
      slotId: change.slotId, text: describeChange(change, kitName), issue: false, selectable: change.change !== 'meetingRemoved' })),
  ].sort((a, b) => clubName(a.clubId).localeCompare(clubName(b.clubId)) || a.month.localeCompare(b.month) || Number(b.issue) - Number(a.issue));
  const shown = showAll ? rows : rows.slice(0, LIMIT);
  const changedMeetings = new Set(changes.map((change) => change.slotId)).size;
  return <Card>
    <Label>Changes &amp; conflicts</Label>
    <Note>{[
      hasDraft ? `${changedMeetings} ${changedMeetings === 1 ? 'meeting differs' : 'meetings differ'} from the published schedule.` : '',
      issues.length ? `${issues.length} ${issues.length === 1 ? 'conflict needs' : 'conflicts need'} review.` : 'No conflicts found.',
    ].filter(Boolean).join(' ')} Changed meetings are marked in the grid.</Note>
    {shown.map((row, index) => <View key={row.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <Text style={{ flex: 1, minWidth: 200, color: row.issue ? colors.dangerText : colors.text }}>
        {index === 0 || shown[index - 1].clubId !== row.clubId ? <Text style={{ fontWeight: '700' }}>{`${clubName(row.clubId)}\n`}</Text> : null}
        {`${row.month} · ${row.issue ? 'Conflict: ' : ''}${row.text}`}
      </Text>
      {onSelect && row.selectable && <Action title="Show" accessibilityLabel={`Show ${clubName(row.clubId)} meeting in ${row.month}`} onPress={() => onSelect(row.slotId)} />}
    </View>)}
    {rows.length > LIMIT && <Action title={showAll ? 'Show fewer' : `Show all (${rows.length})`} onPress={() => setShowAll(!showAll)} />}
  </Card>;
}
