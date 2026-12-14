import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { formatMonth } from '../../domain/assignment-issue';
import { describeChange, type ScheduleChange } from '../../domain/schedule-diff';
import type { ScheduleConflict } from '../../domain/schedule-issues';
import { makeStyles } from '../../theme/make-styles';
import { radius } from '../../theme/tokens';
import { Icon } from '../icon';
import { Message } from '../message';
import { Text } from '../text';
import { useTheme } from '../../theme/theme-provider';
import { Segmented } from '../toolbar';
import { Action, Actions, Note } from '../ui';
import { PanelSection } from '../workspace-page';

export type ConflictsTab = 'conflicts' | 'changes';

type Props = {
  tab: ConflictsTab; onTab: (tab: ConflictsTab) => void;
  conflicts: readonly ScheduleConflict[]; changes: readonly ScheduleChange[];
  // The chosen conflict, outlined in the grid.
  selectedKey: string | null;
  onSelect: (conflict: ScheduleConflict) => void;
  // Given where the panel covers the grid, so showing a conflict is a separate step.
  onLocate?: (conflict: ScheduleConflict) => void;
  onShowMeeting: (slotId: string) => void;
  onEdit?: (slotId: string) => void;
  clubName: (clubId: string) => string; kitName: (kitId: string) => string;
  // Asking the server to check the draft exactly as publishing would.
  hasDraft: boolean; checkDisabled: boolean; onCheck: () => void;
  checked: string[] | null; onCloseCheck: () => void;
};

export function ConflictsPanel({ tab, onTab, conflicts, changes, selectedKey, onSelect, onLocate, onShowMeeting, onEdit, clubName, kitName, hasDraft, checkDisabled, onCheck, checked, onCloseCheck }: Props) {
  const styles = useStyles();
  const changedMeetings = new Set(changes.map((change) => change.slotId)).size;
  const titles = [...new Set(conflicts.map((conflict) => conflict.title))];
  return <>
    <View style={{ flexDirection: 'row' }}><Segmented label="Conflicts or changes" value={tab} onChange={onTab}
      options={[{ value: 'conflicts', title: `Conflicts (${conflicts.length})` }, { value: 'changes', title: `Changes (${changedMeetings})` }]} /></View>
    {tab === 'conflicts' ? <>
      {hasDraft && <PanelSection>
        <Action title="Check for conflicts" disabled={checkDisabled} onPress={onCheck} description="Checks the saved draft exactly as publishing would" />
        {checked && checked.length > 0 && <>
          <Note>Publishing would show these warnings. Fix them in the draft, or publish and accept them.</Note>
          {checked.map((warning, index) => <Message key={index}>{warning}</Message>)}
          <Actions><Action title="Close check results" onPress={onCloseCheck} /></Actions>
        </>}
      </PanelSection>}
      {conflicts.length === 0 ? <Note>No conflicts found in this schedule.</Note> : <Note>Select a conflict to see what is wrong and which meetings to change.</Note>}
      {titles.map((title) => <PanelSection key={title} title={title}>
        {conflicts.filter((conflict) => conflict.title === title).map((conflict) =>
          <ConflictRow key={conflict.key} conflict={conflict} selected={conflict.key === selectedKey} onSelect={() => onSelect(conflict)} onLocate={onLocate && (() => onLocate(conflict))} onEdit={onEdit} clubName={clubName} />)}
      </PanelSection>)}
    </> : <ChangeList changes={changes} onShow={onShowMeeting} clubName={clubName} kitName={kitName} styles={styles} />}
  </>;
}

function ConflictRow({ conflict, selected, onSelect, onLocate, onEdit, clubName }: {
  conflict: ScheduleConflict; selected: boolean; onSelect: () => void; onLocate?: () => void; onEdit?: (slotId: string) => void; clubName: (clubId: string) => string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [hovered, setHovered] = useState(false);
  return <View style={[styles.row, selected && styles.rowSelected]}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: selected }} accessibilityLabel={`${conflict.title}: ${conflict.summary}`} onPress={onSelect}
      onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} style={[styles.rowButton, hovered && !selected && styles.rowHovered]}>
      <Text style={styles.rowText}>{conflict.summary}</Text>
      <Icon name={selected ? 'chevronDown' : 'chevronRight'} size={16} color={colors.muted} />
    </Pressable>
    {selected && <View style={styles.detail}>
      <Text style={styles.detailText}>{conflict.detail}</Text>
      {(onEdit || onLocate) && <Actions>
        {onLocate && <Action title="Show in grid" onPress={onLocate} />}
        {onEdit && conflict.meetings.map((meeting) =>
          <Action key={meeting.slotId} title={`Edit ${clubName(meeting.clubId)}, ${formatMonth(meeting.month)}`} onPress={() => onEdit(meeting.slotId)} />)}
      </Actions>}
    </View>}
  </View>;
}

function ChangeList({ changes, onShow, clubName, kitName, styles }: {
  changes: readonly ScheduleChange[]; onShow: (slotId: string) => void; clubName: (clubId: string) => string; kitName: (kitId: string) => string; styles: ReturnType<typeof useStyles>;
}) {
  const { colors } = useTheme();
  if (!changes.length) return <Note>This matches the published schedule. Edits you make are listed here until you publish them.</Note>;
  const clubs = [...new Set(changes.map((change) => change.clubId))].sort((a, b) => clubName(a).localeCompare(clubName(b)));
  return <>
    <Note>A purple dot marks each changed meeting in the grid.</Note>
    {clubs.map((clubId) => <PanelSection key={clubId} title={clubName(clubId)}>
      {changes.filter((change) => change.clubId === clubId).sort((a, b) => a.month.localeCompare(b.month)).map((change, index) => {
        const text = `${formatMonth(change.month)} · ${describeChange(change, kitName)}`;
        // A removed meeting has no cell to show.
        return change.change === 'meetingRemoved'
          ? <Text key={index} style={[styles.rowText, { color: colors.muted }]}>{text}</Text>
          : <Pressable key={index} accessibilityRole="button" accessibilityLabel={`Show ${clubName(clubId)}, ${text}`} onPress={() => onShow(change.slotId)} style={[styles.row, styles.rowButton]}>
            <Text style={styles.rowText}>{text}</Text><Icon name="chevronRight" size={16} color={colors.muted} />
          </Pressable>;
      })}
    </PanelSection>)}
  </>;
}

const useStyles = makeStyles((colors) => ({
  row: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.control, overflow: 'hidden' },
  rowSelected: { borderColor: colors.primaryText },
  rowButton: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, minHeight: 44 },
  rowHovered: { backgroundColor: colors.hover },
  rowText: { flex: 1, fontSize: 14, lineHeight: 19 },
  detail: { paddingHorizontal: 12, paddingBottom: 12, gap: 10 },
  detailText: { fontSize: 14, lineHeight: 20, color: colors.muted },
}));
