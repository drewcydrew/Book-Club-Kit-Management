import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Banner } from './banner';
import { clubCount, ClubFilter } from './club-filter';
import { ClubPlanExport } from './club-plan-export';
import { MemberSchedule, memberViews, type MemberView } from './member-schedule';
import { MenuButton, OverflowMenu } from './menu';
import { useScheduleConfirmation, type ScheduleEditor } from './schedule-confirmation';
import { ScheduleExportActions } from './schedule-export';
import { Text } from './text';
import { Segmented, Toolbar, ToolButton } from './toolbar';
import { Action, Note } from './ui';
import { WorkspacePage, type PagePanel } from './workspace-page';
import { memberScheduleMeetings, selectMemberScheduleCycle } from '../domain/cycle-overview';
import { today } from '../domain/dates';
import type { Cycle } from '../domain/model';
import { makeMemberScheduleExport } from '../domain/schedule-export';
import { useStore } from '../state/store';

export function MemberSchedulePage({ editor, cycle }: { editor: ScheduleEditor; cycle: Cycle | undefined }) {
  const { data } = useStore();
  const person = data.people.find((p) => p.id === data.selectedPersonId);
  const { dialogConfirmation, requestDiscard } = useScheduleConfirmation(editor, false);
  const [view, setView] = useState<MemberView>('meetings');
  const [memberCycleId, setMemberCycleId] = useState('');
  // A shared link can name the club it is about; the member's other clubs stay a filter away.
  const { clubId: linkedClub } = useLocalSearchParams<{ clubId?: string | string[] }>();
  const [gridClubIds, setGridClubIds] = useState<string[] | null>(() =>
    data.memberships.some((membership) => membership.personId === data.selectedPersonId && membership.clubId === linkedClub) ? [linkedClub as string] : null);
  const [openPanel, setOpenPanel] = useState<'clubs' | 'export' | null>(null);
  const personId = person?.id;
  const enrolledClubIds = data.memberships.filter((membership) => membership.personId === personId).map((membership) => membership.clubId);
  const clubChoices = data.clubs.filter((club) => enrolledClubIds.includes(club.id));
  const kitById = new Map(data.kits.map((kit) => [kit.id, kit] as const));
  const titleById = new Map(data.titles.map((title) => [title.id, title] as const));
  const clubById = new Map(data.clubs.map((club) => [club.id, club] as const));
  const shownClubs = gridClubIds ? clubChoices.filter((club) => gridClubIds.includes(club.id)) : clubChoices;
  const shownClubIds = shownClubs.map((club) => club.id);
  const allMemberMeetings = memberScheduleMeetings(data, enrolledClubIds);
  const memberCycleIds = new Set(allMemberMeetings.map((meeting) => meeting.cycle.id));
  const memberCycles = data.cycles.filter((value) => memberCycleIds.has(value.id));
  const memberCycle = selectMemberScheduleCycle(memberCycles, memberCycleId, today());
  if (memberCycleId !== (memberCycle?.id ?? '')) setMemberCycleId(memberCycle?.id ?? '');
  const memberMeetings = allMemberMeetings.filter((meeting) => meeting.cycle.id === memberCycle?.id && shownClubIds.includes(meeting.clubId));
  const banner = editor.dirty && <Banner actions={<Action title="Discard unsaved staff changes" disabled={editor.busy} onPress={requestDiscard} />}>
    Unsaved staff schedule changes are still held on this device. Discard them before leaving or return to a staff user.
  </Banner>;

  const problem = !person ? 'No demo user is selected. Choose a user on Home.'
    : cycle ? '' : !enrolledClubIds.length ? 'You are not enrolled in any clubs. Enrol in a club on Home.'
      : 'No shared cycle is available. Staff can create one, or an administrator can run the explicit server demo seed.';
  if (!person || problem) return <WorkspacePage title="Schedule" banner={banner}>{dialogConfirmation}<Note>{problem}</Note></WorkspacePage>;

  const onClose = () => setOpenPanel(null);
  const panel: PagePanel | null = openPanel === 'clubs' ? { key: 'clubs', title: 'Your clubs', onClose, content: <ClubFilter clubs={clubChoices} selectedIds={shownClubIds} onChange={setGridClubIds} /> }
    : openPanel === 'export' ? { key: 'export', title: 'Export', onClose, content: <>
      <ScheduleExportActions schedule={makeMemberScheduleExport(data, shownClubIds, memberCycle?.id)} disabled={false} />
      {memberCycle && <ClubPlanExport data={data} clubs={shownClubs} cycle={memberCycle} />}
    </> }
      : null;

  return <WorkspacePage title="Schedule" banner={banner} panel={panel}
    context={memberCycle && (memberCycles.length > 1
      ? <MenuButton title={memberCycle.name} label="Cycle" items={memberCycles.map((value) => ({ title: value.name, selected: value.id === memberCycle.id, onPress: () => setMemberCycleId(value.id) }))} />
      : <Text numberOfLines={1} style={{ fontWeight: '600', flexShrink: 1 }}>{memberCycle.name}</Text>)}
    actions={<OverflowMenu label="Schedule actions" items={[{ title: 'Export', icon: 'download', onPress: () => setOpenPanel('export') }]} />}
    toolbar={<Toolbar>
      <Segmented label="Schedule view" options={memberViews} value={view} onChange={setView} />
      {clubChoices.length > 1 && <ToolButton title="Clubs" icon="filter" count={clubCount(shownClubs.length, clubChoices.length)} active={shownClubs.length !== clubChoices.length}
        open={openPanel === 'clubs'} onPress={() => setOpenPanel(openPanel === 'clubs' ? null : 'clubs')} />}
    </Toolbar>}>
    {dialogConfirmation}
    <MemberSchedule key={JSON.stringify([person.id, memberCycle?.id, shownClubIds.join('|'), memberMeetings.map((meeting) =>
      [meeting.key, meeting.date, meeting.month, meeting.cycle.startsOn, meeting.cycle.endsOn,
        meeting.assignment ? kitById.get(meeting.assignment.kitId)?.titleId : null,
        meeting.assignment ? titleById.has(kitById.get(meeting.assignment.kitId)?.titleId ?? '') : false])])}
      view={view} meetings={memberMeetings} today={today()}
      emptyMessage={clubChoices.length === 0 ? 'You are not enrolled in any clubs. Enrol in a club on Home.' : !memberCycle ? 'No published schedules are available for your clubs yet.' : shownClubs.length === 0 ? 'Select clubs to see their schedule.' : 'No meetings are available for the selected clubs in this cycle.'}
      labels={data.kitLabels}
      titleFor={(assignment) => titleById.get(kitById.get(assignment.kitId)?.titleId ?? '')}
      titleIdFor={(assignment) => kitById.get(assignment.kitId)?.titleId}
      clubNameFor={(clubId) => clubById.get(clubId)?.name ?? 'Unavailable club'} />
  </WorkspacePage>;
}
