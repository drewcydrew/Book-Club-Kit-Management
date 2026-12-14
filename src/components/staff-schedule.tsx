import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { LayoutAnimation, Platform, View } from 'react-native';
import { Banner, Notice } from './banner';
import { clubCount, ClubFilter } from './club-filter';
import { KitCalendarList } from './kit-calendar-list';
import { MemberPicker } from './member-picker';
import { memberViews, type MemberView } from './member-schedule';
import { MenuButton, OverflowMenu, type MenuItem } from './menu';
import { Message } from './message';
import { useScheduleConfirmation, type ScheduleEditor } from './schedule-confirmation';
import { ScheduleExportActions } from './schedule-export';
import { ScheduleGridView } from './schedule-grid';
import { ScheduleHandouts } from './schedule-handouts';
import { ScheduleHistory } from './schedule-history';
import { SCHEDULE_DESKTOP_WIDTH, type ScheduleDensity } from './schedule-layout';
import { ConflictsPanel, type ConflictsTab } from './schedule/conflicts-panel';
import { GeneratePanel } from './schedule/generate-panel';
import { ScheduleHelp } from './schedule/help-panel';
import { ActivatePlanDialog } from './plans/activate-plan';
import { MeetingEditor } from './schedule/meeting-editor';
import { MeetingPanel } from './schedule/meeting-panel';
import { StaffMemberSchedule } from './schedule/member-view';
import { canShareLinks, SharePanel } from './schedule/share-panel';
import { StaffMeetingCalendar } from './staff-meeting-calendar';
import { Text } from './text';
import { Segmented, StatusChip, Toolbar, ToolButton, type ChipTone } from './toolbar';
import { Action, Actions, Note } from './ui';
import { PanelSection, usePanelBeside, WorkspacePage, type PagePanel } from './workspace-page';
import { formatMonth } from '../domain/assignment-issue';
import { memberVisibleCycle, monthsInRange, scheduleByKit, scheduleGrid } from '../domain/cycle-overview';
import { today } from '../domain/dates';
import { buildKitCalendar } from '../domain/kit-calendar';
import { fairness, generationClubScope, rankings } from '../domain/logic';
import type { Assignment, Cycle, Data } from '../domain/model';
import { changedSlotIds, scheduleDiff } from '../domain/schedule-diff';
import { makeMemberScheduleExport, makeScheduleExport, type StaffScheduleView } from '../domain/schedule-export';
import { scheduleConflicts, type ScheduleConflict } from '../domain/schedule-issues';
import { planStatusText, sortPlans } from '../domain/plans';
import { scheduleWarning } from '../domain/schedule-warning';
import type { ScheduleValidation } from '../state/api';
import { clubMembers } from '../state/member-link';
import { useShared } from '../state/shared';
import { useStore } from '../state/store';
import { useStoredChoice } from '../state/stored-choice';
import { useContentWidth, useHasRail } from '../theme/layout';
import { useTheme } from '../theme/theme-provider';

type ScheduleView = StaffScheduleView | 'member';
type Panel = 'clubs' | 'conflicts' | 'generate' | 'export' | 'history' | 'help' | 'meeting' | 'share';

const viewOptions: { value: ScheduleView; title: string }[] = [
  { value: 'grid', title: 'Grid' }, { value: 'meetings', title: 'Meetings' }, { value: 'kits', title: 'Kits' }, { value: 'member', title: 'Member' },
];
const densities: readonly ScheduleDensity[] = ['covers', 'compact'];

// "10:42" today, and the date on any other day.
function savedAt(value: string): string {
  const date = new Date(value);
  return date.toDateString() === new Date().toDateString() ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : date.toLocaleDateString();
}

// How the draft is doing, or null when there isn't one.
function draftState(editor: ScheduleEditor): [string, ChipTone] | null {
  if (editor.draftStatus === 'loading') return ['Loading draft…', 'neutral'];
  if (editor.draftStatus === 'conflict') return ['Draft changed by someone else', 'danger'];
  if (editor.draftStatus === 'error') return ['Draft not saved', 'danger'];
  if (editor.rebase) return ['Draft needs a decision', 'warning'];
  if (!editor.hasDraft) return null;
  if (editor.draftStatus === 'saving' || editor.unsaved) return ['Saving draft…', 'info'];
  return [editor.draft ? `Draft · saved ${savedAt(editor.draft.updatedAt)}` : 'Draft', 'info'];
}

// The costly parts of the page, recalculated only when the schedule or the clubs shown change.
function useScheduleGrid(data: Data, cycle: Cycle | undefined, clubKey: string, showGrid: boolean) {
  const grid = useMemo(() => showGrid && cycle ? scheduleGrid(data, cycle, clubKey ? clubKey.split('|') : [], data.assignments) : null, [showGrid, cycle, data, clubKey]);
  const priorities = useMemo(() => cycle
    ? new Map((clubKey ? clubKey.split('|') : []).map((clubId) =>
      [clubId, new Map((cycle.finalized[clubId] ?? rankings(data, cycle, clubId, true)).map((titleId, index) => [titleId, index + 1] as const))] as const))
    : null, [cycle, clubKey, data]);
  const conflicts = useMemo(() => cycle ? scheduleConflicts(data, cycle) : [], [data, cycle]);
  return { grid, priorities, conflicts };
}

export function StaffSchedule({ editor, selectedCycle, onSelectCycle }: { editor: ScheduleEditor; selectedCycle: Cycle | undefined; onSelectCycle: (id: string) => void }) {
  const { colors } = useTheme();
  const hasRail = useHasRail();
  const beside = usePanelBeside();
  const wide = useContentWidth() >= SCHEDULE_DESKTOP_WIDTH && Platform.OS === 'web';
  const { data } = useStore();
  const shared = useShared();
  const modalOpen = !!editor.selectedSlotId;
  const confirmation = useScheduleConfirmation(editor, modalOpen);
  // A link shared with a member opens on that member's view for staff, who stay signed in as themselves.
  const { personId: linkedParam } = useLocalSearchParams<{ personId?: string | string[] }>();
  const linkedMember = typeof linkedParam === 'string' && data.people.some((person) => person.id === linkedParam && person.role === 'member') ? linkedParam : null;
  const [view, setView] = useState<ScheduleView>(linkedMember ? 'member' : 'grid');
  const [density, setDensity] = useStoredChoice('schedule-density', densities, 'covers');
  const [openPanel, setOpenPanel] = useState<Panel | null>(null);
  const [conflictsTab, setConflictsTab] = useState<ConflictsTab>('conflicts');
  const [conflictKey, setConflictKey] = useState<string | null>(null);
  const [meetingId, setMeetingId] = useState<string | null>(null);
  // Meetings outlined in the grid, and the one to bring into view.
  const [marked, setMarked] = useState<string[]>([]);
  const [target, setTarget] = useState<{ slotId: string; key: string } | null>(null);
  const [jumps, setJumps] = useState(0);
  const [highlightTitleId, setHighlightTitleId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  // A draft of the active plan, waiting for its warnings to be accepted before members see it.
  const [publication, setPublication] = useState<{ cycleId: string; revision: number; validation: ScheduleValidation } | null>(null);
  const [activating, setActivating] = useState(false);
  const [validating, setValidating] = useState(false);
  const [staffClubIds, setStaffClubIds] = useState<string[] | null>(null);
  const [memberId, setMemberId] = useState<string | null>(linkedMember);
  // The club being shared, or null for the member being viewed.
  const [shareClubId, setShareClubId] = useState<string | null>(null);
  const [memberView, setMemberView] = useState<MemberView>('overview');

  const viewData = editor.proposalData ?? data;
  const cycle = editor.workspace && (editor.dirty || editor.selectedSlotId) ? editor.workspace.cycle : selectedCycle;
  const kitById = new Map(viewData.kits.map((kit) => [kit.id, kit] as const));
  const titleById = new Map(viewData.titles.map((title) => [title.id, title] as const));
  const clubById = new Map(viewData.clubs.map((club) => [club.id, club] as const));
  const shownClubs = staffClubIds ? viewData.clubs.filter((club) => staffClubIds.includes(club.id)) : viewData.clubs;
  const shownClubIds = shownClubs.map((club) => club.id);
  const { grid, priorities, conflicts } = useScheduleGrid(viewData, cycle, shownClubIds.join('|'), view === 'grid');

  const discardItem: MenuItem = { title: 'Discard draft', icon: 'trash', danger: true, disabled: !editor.hasDraft || editor.busy || validating, onPress: confirmation.requestDiscard };
  if (!cycle) return <WorkspacePage title="Schedule" actions={editor.hasDraft && <OverflowMenu label="Schedule actions" items={[discardItem]} />}>
    {confirmation.dialogConfirmation}
    <Note>No plans yet. Create one in Admin to start scheduling.</Note>
    <Actions><Action tone="primary" title="Go to Admin" onPress={() => router.navigate('/admin')} /></Actions>
  </WorkspacePage>;

  const shownCycle = cycle;
  const liveCycle = data.cycles.find((item) => item.id === cycle.id);
  const cycleAssignments = viewData.assignments.filter((assignment) => assignment.cycleId === cycle.id);
  const canEditMeetings = !validating && !publication && !editor.stale;
  const locked = editor.busy || validating || !!publication;
  const generationScope = generationClubScope(viewData, cycle, cycleAssignments, shownClubIds);
  const assignedSlots = new Set(cycleAssignments.map((assignment) => assignment.slotId));
  const unassigned = cycle.slots.filter((slot) => !assignedSlots.has(slot.id)).length;
  // What the draft changes against the saved schedule.
  const draftChanges = liveCycle && (editor.hasDraft || editor.dirty)
    ? scheduleDiff({ slots: liveCycle.slots, assignments: data.assignments.filter((a) => a.cycleId === cycle.id) }, { slots: cycle.slots, assignments: cycleAssignments })
    : [];
  const generationProblems = !editor.stale || editor.dirty ? editor.workspace?.generationProblems ?? [] : [];
  const meeting = cycleAssignments.find((assignment) => assignment.id === meetingId);
  const highlightTitle = highlightTitleId ? titleById.get(highlightTitleId) : undefined;

  const titleFor = (assignment: Assignment) => titleById.get(kitById.get(assignment.kitId)?.titleId ?? '');
  const clubNameFor = (clubId: string) => clubById.get(clubId)?.name ?? data.archivedClubs?.find((club) => club.id === clubId)?.name ?? 'Unavailable club';
  const kitName = (kitId: string) => {
    const kit = kitById.get(kitId);
    return kit ? `${titleById.get(kit.titleId)?.name ?? 'Unavailable title'} (${kit.barcode})` : 'an unavailable kit';
  };
  const priorityFor = (clubId: string, titleId: string) => priorities?.get(clubId)?.get(titleId) ?? null;
  const shownClubSet = new Set(shownClubIds);
  const countTitleClubs = (titleId: string) =>
    new Set(cycleAssignments.filter((item) => shownClubSet.has(item.clubId) && kitById.get(item.kitId)?.titleId === titleId).map((item) => item.clubId)).size;

  function setHighlight(titleId: string | null) {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setHighlightTitleId(titleId);
    if (titleId) setView('grid');
  }

  function show(panel: Panel) {
    // Opening something else cancels a publication that is waiting for its warnings to be accepted.
    if (publication) { if (shared.saving) return; setPublication(null); }
    if (panel !== 'meeting') { setMarked([]); setConflictKey(null); }
    setOpenPanel(panel);
  }
  function closePanel() {
    setOpenPanel(null); setMarked([]); setConflictKey(null); setMeetingId(null);
  }
  const toggle = (panel: Panel) => openPanel === panel && !publication ? closePanel() : show(panel);

  function updateClubs(ids: string[]) {
    if (locked) return;
    setStaffClubIds(ids);
    if (meeting && !ids.includes(meeting.clubId)) closePanel();
    if (editor.selectedSlotId && !shownCycle.slots.some((slot) => slot.id === editor.selectedSlotId && ids.includes(slot.clubId))) editor.closeSlot();
  }

  // Finds meetings in the grid, first showing whatever was hiding them.
  function locate(slotIds: string[]) {
    const clubIds = shownCycle.slots.filter((slot) => slotIds.includes(slot.id)).map((slot) => slot.clubId);
    if (staffClubIds && clubIds.some((clubId) => !staffClubIds.includes(clubId))) updateClubs([...new Set([...staffClubIds, ...clubIds])]);
    if (highlightTitleId && !cycleAssignments.some((item) => slotIds.includes(item.slotId) && kitById.get(item.kitId)?.titleId === highlightTitleId)) setHighlight(null);
    setView('grid'); setMarked(slotIds); setJumps(jumps + 1);
    // A new key each time, so choosing the same conflict again scrolls back to it.
    setTarget({ slotId: slotIds[0], key: `${slotIds.join('|')}:${jumps}` });
    if (!beside) setOpenPanel(null);
  }

  function changeView(next: ScheduleView) {
    editor.closeSlot(); setTarget(null); closePanel(); setMessage(''); editor.clearMessage(); setView(next);
  }

  async function publishValidated(candidate: NonNullable<typeof publication>) {
    try {
      await editor.publish(candidate.cycleId, candidate.revision, candidate.validation.token);
      setPublication(null);
      const { length } = candidate.validation.warnings;
      setMessage(shownCycle.active ? 'Changes published. Members now see the updated schedule. The previous version was saved as a checkpoint.'
        : `Draft saved to ${shownCycle.name}.${length ? ` It has ${length} ${length === 1 ? 'warning' : 'warnings'} to look at before you activate it.` : ''}`);
    } catch (error: unknown) {
      setPublication(null); setMessage(error instanceof Error ? error.message : 'Unable to save the schedule.');
    }
  }

  // Members see the active plan, so its warnings are reviewed first. Other plans are saved as they are.
  async function publish() {
    if (editor.busy) return;
    editor.closeSlot(); editor.clearMessage();
    setValidating(true); setMessage('');
    try {
      const candidate = await editor.preparePublication();
      if (shownCycle.active && candidate.validation.warnings.length) setPublication(candidate);
      else await publishValidated(candidate);
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Unable to check the schedule.');
      // If the saved schedule moved on, refreshing shows the choice to keep the draft.
      void shared.refresh().catch(() => undefined);
    } finally { setValidating(false); }
  }

  async function startActivation() {
    if (editor.busy) return;
    editor.clearMessage(); setMessage(''); setValidating(true);
    try { await editor.prepareActivation(); setPublication(null); setActivating(true); }
    catch (error: unknown) { setMessage(error instanceof Error ? error.message : 'Unable to save the draft.'); }
    finally { setValidating(false); }
  }

  const canPublish = cycle.active && editor.hasDraft;
  const canActivate = !cycle.active && cycleAssignments.length > 0;
  const publishBlocked = !canPublish && !canActivate ? '' : validating ? 'Checking…' : unassigned > 0 ? `${unassigned} ${unassigned === 1 ? 'meeting needs' : 'meetings need'} a kit` : '';
  const publishNote = publishBlocked ? <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 13, flexShrink: 1 }}>{publishBlocked}</Text> : null;
  const draftChip = draftState(editor);

  const context = <>
    <MenuButton title={cycle.name} label="Plan" disabled={editor.busy || validating} items={[...sortPlans(data.cycles).map((value) => ({
      title: value.name, detail: planStatusText(value), selected: value.id === cycle.id,
      onPress: () => {
        if (value.id !== cycle.id) editor.requestPlanChange(() => { onSelectCycle(value.id); setMessage(''); setPublication(null); setTarget(null); closePanel(); });
      },
    })), { title: 'Manage plans', icon: 'admin' as const, detail: 'Create, duplicate, open voting', onPress: () => router.navigate('/admin') }]} />
    {cycle.active ? <StatusChip tone="success">Active</StatusChip> : !draftChip && <StatusChip>Not active</StatusChip>}
    {draftChip && <StatusChip tone={draftChip[1]} live>{draftChip[0]}</StatusChip>}
    {!hasRail && publishNote}
  </>;

  const memberMode = view === 'member';
  const viewedMember = memberMode ? data.people.find((person) => person.id === memberId && person.role === 'member') : undefined;
  const memberClubIds = data.memberships.filter((membership) => membership.personId === memberId && clubById.has(membership.clubId)).map((membership) => membership.clubId);
  const shareClub = !memberMode && shownClubs.length === 1 ? shownClubs[0] : undefined;
  const share = (clubId: string | null) => { setShareClubId(clubId); show('share'); };
  const actions = <>
    {hasRail && publishNote}
    {canPublish && <Action tone="primary" title="Publish changes" disabled={locked || editor.stale || unassigned > 0} onPress={() => { void publish(); }} />}
    {canActivate && <Action tone="primary" title="Activate plan" disabled={locked || editor.stale || unassigned > 0} onPress={() => { void startActivation(); }} />}
    {!canPublish && !canActivate && cycleAssignments.length === 0 && !memberMode && <Action tone="primary" title="Generate schedule" disabled={locked} onPress={() => show('generate')} />}
    <OverflowMenu label="Schedule actions" items={[
      ...(!cycle.active && editor.hasDraft ? [{ title: 'Save draft to plan', icon: 'check' as const, detail: 'Members see it only once the plan is active', disabled: locked || editor.stale, onPress: () => { void publish(); } }] : []),
      { title: 'Export and handouts', icon: 'download', onPress: () => show('export') },
      ...(canShareLinks ? [{ title: 'Share link', icon: 'share' as const, disabled: !viewedMember && !shareClub,
        detail: viewedMember?.name ?? shareClub?.name ?? (memberMode ? 'Choose a member first' : "Show one club first, or use a club's own menu"), onPress: () => share(shareClub?.id ?? null) }] : []),
      { title: 'History', icon: 'history', detail: 'Compare and restore earlier versions', onPress: () => show('history') },
      { title: 'How this works', icon: 'help', onPress: () => show('help') },
      discardItem,
    ]} />
  </>;

  const toolbar = <Toolbar>
    <Segmented label="Schedule view" options={viewOptions} value={view} onChange={changeView} />
    {memberMode ? <>
      <MemberPicker data={data} personId={memberId} onChange={setMemberId} />
      {canShareLinks && viewedMember && <ToolButton title="Share" icon="share" label={`Share ${viewedMember.name}'s schedule`} open={openPanel === 'share'} onPress={() => openPanel === 'share' ? closePanel() : share(null)} />}
      <Segmented label="Member schedule view" options={memberViews} value={memberView} onChange={setMemberView} />
    </> : <>
      <ToolButton title="Clubs" icon="filter" count={clubCount(shownClubs.length, viewData.clubs.length)} active={shownClubs.length !== viewData.clubs.length} open={openPanel === 'clubs'} onPress={() => toggle('clubs')} />
      <ToolButton title="Conflicts" icon="warning" count={conflicts.length} tone={conflicts.length ? 'danger' : undefined} open={openPanel === 'conflicts'} onPress={() => toggle('conflicts')} />
      <ToolButton title="Generate" icon="sparkle" count={generationProblems.length || undefined} open={openPanel === 'generate'} onPress={() => toggle('generate')}
        label={generationProblems.length ? `Generate, ${generationProblems.length} meetings could not be assigned` : undefined} />
      {view === 'grid' && <Segmented label="Grid size" options={[{ value: 'covers', title: 'Covers' }, { value: 'compact', title: 'Compact' }]} value={density} onChange={setDensity} />}
    </>}
  </Toolbar>;

  const notice = message || editor.message || (editor.clubResult ? [editor.clubResult.text, ...editor.clubResult.problems].join('\n') : '');
  const banner = <>
    {editor.rebase && <Banner actions={<>
      <Action tone="primary" title="Keep my draft" disabled={editor.busy} onPress={editor.keepDraft} />
      <Action title="Discard draft" disabled={editor.busy} onPress={confirmation.requestDiscard} />
    </>}>{['The plan changed after this draft was started. Keep your draft on top of the changes, or discard it and start again from the plan.', ...(editor.draftNotice ? editor.draftNotice.split('\n') : [])].join('\n')}</Banner>}
    {editor.draftStatus === 'conflict' && <Banner tone="danger" actions={<>
      <Action title="Load their draft" disabled={editor.busy} onPress={() => { void editor.loadLatestDraft(); }} />
      <Action title="Keep my version" disabled={editor.busy} onPress={() => { void editor.keepMyDraft(); }} />
    </>}>{`${editor.draftNotice || 'Someone else saved this draft.'} Your version is still on screen.`}</Banner>}
    {editor.draftStatus === 'error' && <Banner tone="danger" actions={editor.workspace && <Action title="Retry saving" disabled={editor.busy} onPress={editor.retrySave} />}>
      {editor.draftNotice || 'The draft could not be saved.'}</Banner>}
    {!editor.rebase && editor.draftStatus !== 'conflict' && editor.draftStatus !== 'error' && editor.draftNotice ? <Banner>{editor.draftNotice}</Banner> : null}
    {notice ? <Notice onDismiss={() => { setMessage(''); editor.clearMessage(); }}>{notice}</Notice> : null}
    {view === 'grid' && highlightTitle && <Notice dismissLabel="Clear highlight" onDismiss={() => setHighlight(null)}>
      {`Highlighting ${highlightTitle.name}, read by ${countTitleClubs(highlightTitle.id)} of the clubs shown. Other clubs are hidden until you clear it.`}</Notice>}
  </>;

  const clubActions = (clubId: string): MenuItem[] => {
    const members = clubMembers(data, clubId);
    // A leader's schedule is the same, so any other member is the plainer example.
    const example = members.find((member) => !member.leader) ?? members[0];
    return [
    ...(canEditMeetings ? [{ title: 'Generate assignments', icon: 'sparkle' as const, detail: 'Only for this club', disabled: locked, onPress: () => editor.requestGenerateClub({ clubId }) }] : []),
    { title: 'Show only this club', icon: 'filter', disabled: locked, onPress: () => updateClubs([clubId]) },
    { title: 'Hide club', icon: 'close', disabled: locked, onPress: () => updateClubs(shownClubIds.filter((value) => value !== clubId)) },
      { title: 'View as a member', icon: 'user', disabled: !example, detail: example ? example.person.name : 'This club has no members yet', onPress: () => { changeView('member'); setMemberId(example.person.id); } },
      ...(canShareLinks ? [{ title: 'Share link', icon: 'share' as const, onPress: () => share(clubId) }] : []),
    ];
  };

  const noClubs = viewData.clubs.length > 0 && shownClubs.length === 0;
  const content = memberMode ? <StaffMemberSchedule data={data} cycle={liveCycle ?? cycle} personId={memberId} view={memberView} />
    : noClubs ? <Note>No clubs are shown. Choose some in Clubs.</Note>
      : view === 'grid' ? grid && <ScheduleGridView grid={grid} wide={wide} density={density} clubNameFor={clubNameFor} titleFor={titleFor}
        highlightTitleId={highlightTitleId} changedSlotIds={changedSlotIds(draftChanges)} markedSlotIds={new Set(marked)} target={target}
        onOpen={(assignment) => { setMeetingId(assignment.id); setMarked([assignment.slotId]); show('meeting'); }}
        onSelectSlot={canEditMeetings ? editor.selectSlot : undefined} onAddSlot={canEditMeetings ? editor.toggleSlot : undefined}
        priorityFor={priorityFor} clubActions={clubActions}
        clubSummaryFor={(clubId) => { const result = fairness(viewData, cycle, clubId, cycleAssignments); return `Fairness ${result.score === null ? 'N/A' : `${Math.round(result.score)}%`} · ${result.assigned}/${result.slots}`; }} />
        : view === 'meetings' ? <StaffMeetingCalendar cycle={cycle} assignments={cycleAssignments} clubIds={shownClubIds} today={today()} canEdit={canEditMeetings}
          titleFor={titleFor} clubNameFor={clubNameFor} onEditMeeting={editor.selectSlot} />
          : <KitCalendarList today={today()} wide={wide} clubNameFor={clubNameFor} entries={scheduleByKit(viewData, cycle.id, shownClubIds).map((group) => {
            const kit = kitById.get(group.kitId);
            const title = titleById.get(kit?.titleId ?? '');
            return { kitId: group.kitId, title: title?.name ?? 'Unavailable title', barcode: kit?.barcode ?? `Unavailable kit (${group.kitId})`, coverUrl: title?.coverUrl, isbn: title?.isbn ?? '',
              calendar: buildKitCalendar([group], monthsInRange(cycle.startsOn, cycle.endsOn), viewData.library.loanDays + viewData.library.bufferDays) };
          })} />;

  function selectConflict(conflict: ScheduleConflict) {
    if (conflictKey === conflict.key) { setConflictKey(null); setMarked([]); return; }
    setConflictKey(conflict.key);
    if (beside) locate(conflict.meetings.map((item) => item.slotId));
  }

  function panelFor(): PagePanel | null {
    if (publication) return { key: 'publish', title: 'Review and publish', onClose: () => { if (!shared.saving) setPublication(null); },
      content: <>
        <Note>Members see these changes as soon as they are published. Check every warning first. The current schedule is saved as a checkpoint, so it can be restored.</Note>
        <PanelSection title={`${publication.validation.warnings.length} ${publication.validation.warnings.length === 1 ? 'warning' : 'warnings'}`}>
          {publication.validation.warnings.map((warning, index) => <Message key={`${warning.slotId}-${index}`}>{scheduleWarning(viewData, shownCycle, warning)}</Message>)}
        </PanelSection>
      </>,
      footer: <>
        <Action tone="danger" title="Publish despite warnings" disabled={editor.busy || validating || publication.cycleId !== shownCycle.id
          || editor.unsaved || editor.draft?.revision !== publication.revision}
          onPress={() => { void publishValidated(publication); }} />
        <Action title="Cancel publication" disabled={shared.saving} onPress={() => setPublication(null)} />
      </> };
    const base = { onClose: closePanel };
    switch (openPanel) {
      case 'clubs': return { ...base, key: 'clubs', title: 'Clubs shown', content: <>
        <Note>Also decides which clubs Generate and Export include.</Note>
        <ClubFilter clubs={viewData.clubs} selectedIds={shownClubIds} onChange={updateClubs} disabled={locked} />
      </> };
      case 'conflicts': return { ...base, key: 'conflicts', title: 'Conflicts and changes', content: <ConflictsPanel tab={conflictsTab} onTab={setConflictsTab} conflicts={conflicts} changes={draftChanges}
        selectedKey={conflictKey} onSelect={selectConflict} onLocate={beside ? undefined : (conflict) => locate(conflict.meetings.map((item) => item.slotId))}
        onShowMeeting={(slotId) => locate([slotId])} onEdit={canEditMeetings ? editor.selectSlot : undefined} clubName={clubNameFor} kitName={kitName}
        hasDraft={editor.hasDraft} checkDisabled={locked || editor.stale} onCheck={() => { void editor.validate(); }} onCloseCheck={editor.cancelValidation}
        checked={editor.validation && editor.workspace ? editor.validation.warnings.map((warning) => scheduleWarning(editor.workspace!.base, editor.workspace!.cycle, warning)) : null} /> };
      case 'generate': return { ...base, key: 'generate', title: 'Generate schedule', content: <GeneratePanel mode={editor.generationMode} onMode={editor.setGenerationMode} locked={editor.busy || validating}
        shownCount={generationScope.shownCount} totalCount={viewData.clubs.length} onChangeClubs={() => show('clubs')} missingClubs={generationScope.missingClubIds.length > 0}
        unassigned={unassigned} hasDraft={editor.hasDraft} problems={generationProblems}
        generateDisabled={locked || !generationScope.shownCount || generationScope.missingClubIds.length > 0 || editor.stale}
        onGenerate={() => { confirmation.rememberTrigger(); editor.requestGenerate(shownClubIds); }}
        reconcileDisabled={locked || editor.stale} onReconcile={() => { confirmation.rememberTrigger(); editor.reconcile(); }} onHelp={() => show('help')} /> };
      case 'share': return { ...base, key: `share:${shareClubId ?? memberId}`, title: shareClubId ? `Share ${clubNameFor(shareClubId)}` : 'Share schedule',
        content: <SharePanel data={data} cycle={liveCycle ?? shownCycle} clubId={shareClubId} personId={memberId} onGoToClubs={() => router.navigate('/clubs')} /> };
      case 'export': {
        // The member view shows the active plan for that member's clubs, so its exports do too.
        if (memberMode) return { ...base, key: 'export', title: 'Export and handouts', content: !viewedMember ? <Note>Choose a member to export their schedule.</Note>
          : !liveCycle || !memberVisibleCycle(liveCycle) ? <Note>{`${shownCycle.name} isn't the active plan, so there is nothing to export for ${viewedMember.name}.`}</Note> : <>
            <ScheduleExportActions schedule={makeMemberScheduleExport(data, memberClubIds, liveCycle.id)} disabled={locked} />
            <ScheduleHandouts data={data} cycle={liveCycle} clubIds={memberClubIds} unsaved={false} pending={false} disabled={locked} />
          </> };
        const exportView: StaffScheduleView = view;
        return { ...base, key: 'export', title: 'Export and handouts', content: <>
          <ScheduleExportActions schedule={makeScheduleExport(viewData, shownClubIds, shownCycle, editor.dirty, exportView, exportView === 'grid' ? highlightTitleId : null)} disabled={locked} staffClubCount={shownClubs.length} />
          <ScheduleHandouts data={viewData} cycle={shownCycle} clubIds={shownClubIds} unsaved={editor.dirty} pending={editor.hasPending} disabled={locked} />
        </> };
      }
      case 'history': return { ...base, key: 'history', title: 'History', content: <ScheduleHistory key={shownCycle.id} cycle={liveCycle ?? shownCycle} disabled={locked}
        draftOpen={editor.hasDraft || editor.dirty} clubName={clubNameFor} kitName={kitName} onRestored={() => { void editor.loadLatestDraft(); }} /> };
      case 'help': return { ...base, key: 'help', title: 'How this works', content: <ScheduleHelp bufferDays={viewData.library.bufferDays} /> };
      case 'meeting': {
        if (!meeting) return null;
        const title = titleFor(meeting);
        return { ...base, key: `meeting:${meeting.id}`, title: `${clubNameFor(meeting.clubId)} · ${formatMonth(meeting.meeting.slice(0, 7))}`,
          content: <MeetingPanel data={viewData} assignment={meeting} title={title} kit={kitById.get(meeting.kitId)} clubName={clubNameFor(meeting.clubId)}
            priority={title ? priorityFor(meeting.clubId, title.id) : null} clubCount={title ? countTitleClubs(title.id) : 0}
            onHighlight={title && title.id !== highlightTitleId ? () => { setHighlight(title.id); if (!beside) closePanel(); } : undefined}
            onEdit={canEditMeetings ? () => editor.selectSlot(meeting.slotId) : undefined} /> };
      }
      default: return null;
    }
  }

  return <WorkspacePage title="Schedule" context={context} actions={actions} toolbar={toolbar} banner={banner} panel={panelFor()} scroll={view !== 'grid' || noClubs}>
    {confirmation.dialogConfirmation}
    {activating && <ActivatePlanDialog data={viewData} plan={cycle} onClose={() => setActivating(false)}
      onActivated={(text) => { setActivating(false); editor.reset(); setMessage(text); }} />}
    <MeetingEditor editor={editor} confirmation={confirmation} highlightFor={(titleId) => ({ count: countTitleClubs(titleId), run: () => setHighlight(titleId) })} />
    {view === 'grid' ? <View style={{ flex: 1, minHeight: 0 }}>{content}</View> : content}
  </WorkspacePage>;
}
