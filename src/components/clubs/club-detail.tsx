import type { ReactNode } from 'react';
import { View } from 'react-native';
import { cadenceLabel, skipMonthsLabel } from '../../domain/cadence';
import { meetingRuleLabel, pickupOffsetLabel } from '../../domain/meeting-rule';
import type { Club, Data } from '../../domain/model';
import type { PickerOption } from '../../domain/search';
import { makeStyles } from '../../theme/make-styles';
import { ClubInvite } from '../access/club-invite';
import { SearchPicker } from '../search-picker';
import { Text } from '../text';
import { TitleCover } from '../title-cover';
import { StatusChip } from '../toolbar';
import { Action, IconButton, Note } from '../ui';
import { PanelSection } from '../workspace-page';

// Everything about one club. `archive` is the Archive action, with its own confirmation.
export function ClubDetail({ club, data, kitIds, kitOptions, staff, disabled, onAddMember, onLink, onUnlink, archive }: {
  club: Club; data: Data; kitIds: string[]; kitOptions: PickerOption[]; staff: boolean; disabled: boolean;
  onAddMember: () => void; onLink: (kitId: string) => void; onUnlink: (kitId: string) => void; archive: ReactNode;
}) {
  const styles = useStyles();
  const titles = new Map(data.titles.map((title) => [title.id, title]));
  const people = new Map(data.people.map((person) => [person.id, person.name]));
  const members = data.memberships.filter((item) => item.clubId === club.id)
    .map((item) => ({ ...item, name: people.get(item.personId) ?? 'Unavailable user' }))
    .sort((a, b) => Number(b.leader) - Number(a.leader) || a.name.localeCompare(b.name));
  const facts: [string, string][] = [
    ['Branch', club.branch], ['Size', String(club.size)], ['Meets', `${cadenceLabel(club.cadence)}, ${meetingRuleLabel(club)}`], ['Skips', skipMonthsLabel(club.skipMonths)],
    ['Pickup', pickupOffsetLabel(club.pickupOffsetDays)], ['Method', club.pickup === 'delivery' ? `Delivery to ${club.address || 'address not set'}` : 'Pickup'],
  ];
  return <>
    <View style={styles.facts}>{facts.map(([label, value]) => <View key={label} style={styles.fact}>
      <Text style={styles.label}>{label}</Text><Text style={styles.value}>{value}</Text>
    </View>)}</View>
    {staff && <PanelSection title="Share with members"><ClubInvite clubId={club.id} clubName={club.name} /></PanelSection>}
    <PanelSection title={`Members (${members.length})`}>
      {members.length === 0 && <Note>No members yet.</Note>}
      <View>{members.map((member) => <View key={member.personId} style={styles.row}>
        <Text numberOfLines={1} style={styles.name}>{member.name}</Text>{member.leader && <StatusChip tone="info">Leader</StatusChip>}
      </View>)}</View>
      {staff && <Action title="Add member" disabled={disabled} onPress={onAddMember} />}
    </PanelSection>
    <PanelSection title={`Linked kits (${kitIds.length})`}>
      <Note>A link doesn&apos;t mean the kit has been picked up.</Note>
      <View>{kitIds.map((kitId) => {
        const kit = data.kits.find((item) => item.id === kitId);
        const title = kit && titles.get(kit.titleId);
        return <View key={kitId} style={styles.row}>
          <TitleCover coverUrl={title?.coverUrl} isbn={title?.isbn ?? ''} style={styles.cover} />
          <View style={styles.fill}>
            <Text numberOfLines={2} style={styles.name}>{kit ? title?.name ?? 'Title unavailable' : 'Kit unavailable'}</Text>
            {kit && <Text style={styles.label}>{kit.barcode}</Text>}
          </View>
          {staff && <IconButton icon="close" size={16} label={`Unlink ${kit?.barcode ?? kitId}`} disabled={disabled} onPress={() => onUnlink(kitId)} />}
        </View>;
      })}</View>
      {staff && <SearchPicker label="Link a kit" options={kitOptions} selectedId="" groups={[{ value: 'all', label: 'All branches' }, ...data.library.branches.map((branch) => ({ value: branch, label: branch }))]}
        summary="Search kits to link" disabled={disabled} closeOnSelect={false} onSelect={onLink} />}
    </PanelSection>
    <PanelSection title={`Already read (${club.history.length})`}>
      {club.history.length === 0 ? <Note>Nothing recorded yet.</Note>
        : <Text style={styles.value}>{club.history.map((id) => titles.get(id)?.name ?? `${id} (unavailable)`).join(', ')}</Text>}
    </PanelSection>
    {archive}
  </>;
}

const useStyles = makeStyles((colors) => ({
  facts: { gap: 5 },
  fact: { flexDirection: 'row', gap: 10 },
  label: { width: 80, fontSize: 13, lineHeight: 18, color: colors.muted },
  value: { flex: 1, fontSize: 13, lineHeight: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 38, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: colors.border },
  fill: { flex: 1, minWidth: 0 },
  name: { flex: 1, fontSize: 14, lineHeight: 19 },
  cover: { width: 28, height: 42, marginRight: 0, borderRadius: 3 },
}));
