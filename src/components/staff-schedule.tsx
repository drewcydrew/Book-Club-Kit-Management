import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, LayoutAnimation, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Action, Actions, Card, Label, Note, Page } from './ui';
import { ClubFilterCard } from './club-filter';
import { useContentWidth } from '../theme/layout';
import { ScheduleGridView } from './schedule-grid';
import { SCHEDULE_DESKTOP_WIDTH } from './schedule-layout';
import { ScheduleInstructions } from './schedule-instructions';
import { ScheduleExportActions } from './schedule-export';
import { ScheduleHandouts } from './schedule-handouts';
import { StaffMeetingCalendar } from './staff-meeting-calendar';
import { KitCalendarList } from './kit-calendar-list';
import { useScheduleStyles } from './schedule-styles';
import { useScheduleConfirmation, type ScheduleEditor } from './schedule-confirmation';
import { ScheduleChangesPanel, type ScheduleIssueEntry } from './schedule-changes';
import { ScheduleHistory } from './schedule-history';
import { changedSlotIds, scheduleDiff } from '../domain/schedule-diff';
import { buildKitCalendar } from '../domain/kit-calendar';
import { monthsInRange, scheduleByKit, scheduleGrid } from '../domain/cycle-overview';
import { today } from '../domain/dates';
import { scheduleWarning } from '../domain/schedule-warning';
import { makeScheduleExport, type StaffScheduleView } from '../domain/schedule-export';
import { assignmentProblem, fairness, generationClubScope, loanOverrun, rankings } from '../domain/logic';
import type { Assignment, Cycle } from '../domain/model';
import { saveValidatedSchedule, validateSchedule, type ScheduleValidation } from '../state/api';
import { useShared } from '../state/shared';
import { useStore } from '../state/store';
import { Message } from './message';
import { useTheme } from '../theme/theme-provider';
import { Text } from './text';

const strategyDescriptions = {
  clubs: 'Fill meetings, then improve the lowest club fairness scores.',
  utilisation: 'Fill meetings, then use fewer kits, favour popular titles and consider fairness.',
};

export function StaffSchedule({ editor, selectedCycle, onSelectCycle }: { editor: ScheduleEditor; selectedCycle: Cycle | undefined; onSelectCycle: (id: string) => void }) {
  const { colors } = useTheme();
  const scheduleStyles = useScheduleStyles();
  const { height } = useWindowDimensions();
  const width = useContentWidth();
  const insets = useSafeAreaInsets();
  const wide = Platform.OS === 'web' && width >= SCHEDULE_DESKTOP_WIDTH;
  const { data } = useStore();
  const shared = useShared();
  const [messages, setMessages] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const modalOpen = !!editor.selectedSlotId;
  const { dialogPending, dialogTitle, regeneratePending, pendingConfirmation, dialogContent, dialogConfirmation, rememberTrigger, requestDiscard } = useScheduleConfirmation(editor, modalOpen);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [highlightTitleId, setHighlightTitleId] = useState<string | null>(null);
  const [showAllMessages, setShowAllMessages] = useState(false);
  const [staffViewMode, setStaffViewMode] = useState<StaffScheduleView>('grid');
  // A publication waiting for its warnings to be accepted: either the working draft, or the
  // live schedule as it stands (a collecting or drafted cycle with no draft changes).
  const [publication, setPublication] = useState<{ kind: 'draft' | 'live'; cycleId: string; revision: number; assignments: Assignment[]; validation: ScheduleValidation } | null>(null);
  const [validating, setValidating] = useState(false);
  const [staffClubIds, setStaffClubIds] = useState<string[] | null>(null);
  const [staffFiltersOpen, setStaffFiltersOpen] = useState(false);
  const [cycleOpen, setCycleOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const viewData = editor.proposalData ?? data;
  const cycle = editor.workspace && (editor.dirty || editor.selectedSlotId) ? editor.workspace.cycle : selectedCycle;
  const mode = staffViewMode;
  const cycleId = cycle?.id;
  const clubChoices = viewData.clubs;
  const visibleAssignments = viewData.assignments.filter((a) => a.cycleId === cycleId);
  const kitById = new Map(viewData.kits.map((kit) => [kit.id, kit] as const));
  const titleById = new Map(viewData.titles.map((title) => [title.id, title] as const));
  const clubById = new Map(viewData.clubs.map((club) => [club.id, club] as const));
  const gridCycle = cycle;
  const gridClubs = staffClubIds ? clubChoices.filter((club) => staffClubIds.includes(club.id)) : clubChoices;
  const gridClubKey = gridClubs.map((club) => club.id).join('|');
  const grid = useMemo(() => mode === 'grid' && gridCycle
    ? scheduleGrid(viewData, gridCycle, gridClubKey ? gridClubKey.split('|') : [], viewData.assignments)
    : null, [mode, gridCycle, viewData, gridClubKey]);
  const problemClubs = new Set(gridClubs.map((club) => club.id));
  const problems = new Map(visibleAssignments.filter((assignment) => problemClubs.has(assignment.clubId))
    .map((assignment) => [assignment.id, assignmentProblem(viewData, assignment, viewData.assignments) ?? null] as const));
  const gridPriorities = useMemo(() => mode === 'grid' && gridCycle
    ? new Map((gridClubKey ? gridClubKey.split('|') : []).map((clubId) =>
      [clubId, new Map((gridCycle.finalized[clubId] ?? rankings(viewData, gridCycle, clubId, true))
        .map((titleId, index) => [titleId, index + 1] as const))] as const))
    : null, [mode, gridCycle, gridClubKey, viewData]);
  const kitEntries = mode === 'kits' && cycle
    ? scheduleByKit(viewData, cycle.id, gridClubs.map((club) => club.id)).map((group) => {
      const kit = kitById.get(group.kitId);
      const title = titleById.get(kit?.titleId ?? '');
      return {
        kitId: group.kitId,
        title: title?.name ?? 'Unavailable title',
        barcode: kit?.barcode ?? `Unavailable kit (${group.kitId})`,
        coverUrl: title?.coverUrl,
        isbn: title?.isbn ?? '',
        calendar: buildKitCalendar([group], monthsInRange(cycle.startsOn, cycle.endsOn), viewData.library.loanDays + viewData.library.bufferDays),
      };
    })
    : null;
  const editableStatus = !!cycle && ['collecting', 'drafted', 'published'].includes(cycle.status);
  const canEditMeetings = editableStatus && !validating && !publication && !editor.stale;
  const modalSlot = editor.workspace?.cycle.slots.find((slot) => slot.id === editor.selectedSlotId);
  const modalClub = editor.workspace?.base.clubs.find((club) => club.id === modalSlot?.clubId);
  const modalAssignment = editor.workspace?.assignments.find((item) => item.slotId === editor.selectedSlotId);
  const modalTitleId = editor.workspace?.base.kits.find((kit) => kit.id === modalAssignment?.kitId)?.titleId;
  const highlightTitle = highlightTitleId ? titleById.get(highlightTitleId) : undefined;
  const countTitleClubs = (titleId: string | null | undefined) => titleId
    ? new Set(grid?.rows.filter((row) => row.cells.some((cell) => cell.assignment && kitById.get(cell.assignment.kitId)?.titleId === titleId)).map((row) => row.clubId)).size
    : 0;
  const highlightCount = countTitleClubs(highlightTitleId);
  const modalTitleCount = countTitleClubs(modalTitleId);
  function setHighlight(titleId: string | null) {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setHighlightTitleId(titleId);
  }
  function requestGenerate() {
    rememberTrigger();
    editor.requestGenerate(gridClubs.map((club) => club.id));
  }
  const discardUnavailableProposal = editor.hasDraft && <Card>
    <Note>A schedule draft is open. Its changes are saved for all staff.</Note>
    <Action title="Discard draft" disabled={editor.busy} onPress={requestDiscard} />
  </Card>;
  if (!cycle) return <Page title="Schedule" wide={wide}>{pendingConfirmation}{dialogConfirmation}{discardUnavailableProposal}<Actions><ScheduleInstructions /></Actions><Note>No shared cycle is available. Staff can create one, or an administrator can run the explicit server demo seed.</Note></Page>;
  const cycleAssignments = viewData.assignments.filter((assignment) => assignment.cycleId === cycle.id);
  const generationScope = generationClubScope(viewData, cycle, cycleAssignments, gridClubs.map((club) => club.id));
  const clubSelectionDisabled = editor.busy || validating || !!publication;
  const assignedSlots = new Set(cycleAssignments.map((assignment) => assignment.slotId));
  const unassignedMeetings = cycle.slots.filter((slot) => !assignedSlots.has(slot.id)).length;
  // What the draft changes against the published (live) schedule, and conflicts in what is shown.
  const liveCycle = data.cycles.find((item) => item.id === cycle.id);
  const draftChanges = liveCycle && (editor.hasDraft || editor.dirty)
    ? scheduleDiff({ slots: liveCycle.slots, assignments: data.assignments.filter((a) => a.cycleId === cycle.id) }, { slots: cycle.slots, assignments: cycleAssignments })
    : [];
  const changedSlots = changedSlotIds(draftChanges);
  const slotById = new Map(cycle.slots.map((slot) => [slot.id, slot] as const));
  const issueEntries: ScheduleIssueEntry[] = cycleAssignments.flatMap((assignment) => {
    const problem = assignmentProblem(viewData, assignment, viewData.assignments);
    return problem ? [{ slotId: assignment.slotId, clubId: assignment.clubId, month: slotById.get(assignment.slotId)?.month ?? assignment.meeting.slice(0, 7), text: problem }] : [];
  });
  const kitName = (kitId: string) => {
    const kit = kitById.get(kitId);
    return kit ? `${titleById.get(kit.titleId)?.name ?? 'Unavailable title'} (${kit.barcode})` : 'an unavailable kit';
  };
  const clubNameFor = (clubId: string) => clubById.get(clubId)?.name ?? data.archivedClubs?.find((club) => club.id === clubId)?.name ?? 'Unavailable club';

  function updateStaffClubs(ids: string[]) {
    if (clubSelectionDisabled) return;
    setStaffClubIds(ids);
    if (expandedId && !viewData.assignments.some((assignment) => assignment.id === expandedId && ids.includes(assignment.clubId))) {
      setExpandedId(null);
    }
    if (editor.selectedSlotId && cycle && !cycle.slots.some((slot) => slot.id === editor.selectedSlotId && ids.includes(slot.clubId))) editor.closeSlot();
  }

  function renderDetail(assignment: Assignment) {
    const kit = kitById.get(assignment.kitId);
    const titleId = kit?.titleId;
    const problem = problems.get(assignment.id) ?? null;
    const highlightClubs = countTitleClubs(titleId);
    const highlightCountText = `${highlightClubs} ${highlightClubs === 1 ? 'club' : 'clubs'}`;
    return <View style={{ width: '100%', marginBottom: 12, padding: 12, borderRadius: 8, backgroundColor: colors.sunken }}>
      <Text style={{ fontWeight: '600' }}>{clubById.get(assignment.clubId)?.name ?? 'Unavailable club'} · {titleById.get(titleId ?? '')?.name ?? 'Unavailable title'}</Text>
      {problem && <Message>Needs review: {problem}</Message>}
      {loanOverrun(viewData, assignment) && <Message tone="warning">{loanOverrun(viewData, assignment)}</Message>}
      <Text>{kit?.barcode ?? 'Unavailable kit'} · Ready {assignment.ready} · Meeting {assignment.meeting} · Due {assignment.due}</Text>
      <Actions>
        {!!titleId && <Action title={`Highlight title (${highlightCountText})`} accessibilityLabel={`Highlight title across the schedule, assigned to ${highlightCountText}`} onPress={() => setHighlight(titleId)} />}
        {canEditMeetings && <Action title="Edit meeting" accessibilityLabel={`Edit meeting for ${clubById.get(assignment.clubId)?.name ?? 'club'}`} onPress={() => editor.selectSlot(assignment.slotId)} />}
        <Action title="Close details" onPress={() => setExpandedId(null)} />
      </Actions>
    </View>;
  }

  async function publishValidated(candidate: NonNullable<typeof publication>) {
    try {
      if (candidate.kind === 'draft') await editor.publish(candidate.cycleId, candidate.revision, candidate.validation.token);
      else await shared.mutate(() => saveValidatedSchedule(candidate.cycleId, candidate.assignments, candidate.revision, true, [], candidate.validation.token));
      setPublication(null); setMessages([]);
      setMessage(candidate.kind === 'draft' ? 'Changes published. Members now see the updated schedule. The previous version was saved as a checkpoint.' : 'Schedule published.');
    } catch (error: unknown) {
      setPublication(null); setMessage(error instanceof Error ? error.message : 'Unable to publish schedule.');
    }
  }

  async function publish() {
    if (!cycle || editor.busy) return;
    editor.closeSlot();
    setValidating(true); setMessage(''); setMessages([]);
    try {
      const candidate = editor.hasDraft
        ? { kind: 'draft' as const, assignments: [], ...(await editor.preparePublication()) }
        : { kind: 'live' as const, cycleId: cycle.id, revision: cycle.revision, assignments: cycleAssignments,
          validation: await validateSchedule(cycle.id, cycleAssignments, cycle.revision, true, []) };
      if (candidate.validation.warnings.length) setPublication(candidate);
      else await publishValidated(candidate);
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Unable to validate publication.');
      // If the live schedule moved on, refreshing shows the choice to keep the draft.
      void shared.refresh().catch(() => undefined);
    } finally { setValidating(false); }
  }

  const gridContent = <>
    {mode === 'grid' && <Note>Cover badges show club priority; — means unranked. Fairness averages priority weights across all club slots: first choice is 100%, last is 1/N, and unranked, repeated and unassigned slots score zero. No priorities or slots: N/A.</Note>}
    {mode === 'grid' && highlightTitle && grid && <Card>
      <Label>Highlighting · {highlightTitle.name}</Label>
      <Note>{highlightCount} {highlightCount === 1 ? 'club' : 'clubs'} in {gridCycle?.name ?? 'this cycle'}. Other rows are temporarily hidden. Clubs shown still controls generation and CSV exports; the Grid PDF matches this highlight.</Note>
      <Actions><Action title="Clear highlight" onPress={() => setHighlight(null)} /></Actions>
    </Card>}
    {mode === 'grid' && (grid
      ? (grid.rows.length === 0
        ? (clubChoices.length === 0 ? null : <Note>Select at least one club to show the grid.</Note>)
        : <ScheduleGridView grid={grid} wide={wide} clubNameFor={(clubId) => clubById.get(clubId)?.name ?? 'Unavailable club'}
          titleFor={(assignment) => titleById.get(kitById.get(assignment.kitId)?.titleId ?? '')}
          sharedLayout highlightTitleId={highlightTitleId} changedSlotIds={changedSlots}
          expandedId={expandedId} showProblems onToggle={(assignmentId) => setExpandedId(expandedId === assignmentId ? null : assignmentId)}
          renderDetail={renderDetail}
          selectedSlotId={editor.selectedSlotId}
          onSelectSlot={canEditMeetings ? editor.selectSlot : undefined}
          onAddSlot={canEditMeetings ? editor.toggleSlot : undefined}
          onGenerateClub={canEditMeetings ? (clubId) => editor.requestGenerateClub({ clubId }) : undefined}
          clubActionsDisabled={clubSelectionDisabled}
          priorityFor={(clubId, titleId) => gridPriorities?.get(clubId)?.get(titleId) ?? null}
          clubResult={editor.clubResult}
          clubSummaryFor={(clubId) => { const result = fairness(viewData, cycle, clubId, cycleAssignments); return `Fairness ${result.score === null ? 'N/A' : `${Math.round(result.score)}%`} · ${result.assigned}/${result.slots} assigned`; }}
          onHideClub={(clubId) => updateStaffClubs(gridClubs.filter((club) => club.id !== clubId).map((club) => club.id))} />)
      : <Note>No drafted or published schedule is available for your clubs yet.</Note>)}
  </>;

  const content = <>
    <Card>
      <Label>{`${cycle.name} · ${cycle.status}`}</Label>
      <Actions>
        {data.cycles.length > 1 && <Action title={cycleOpen ? 'Close cycles' : 'Change cycle'} onPress={() => setCycleOpen(!cycleOpen)} />}
        <Action title={toolsOpen ? 'Hide schedule actions' : 'Schedule actions'} onPress={() => setToolsOpen(!toolsOpen)} />
        <ScheduleInstructions />
      </Actions>
      {cycleOpen && <Actions>{data.cycles.map((value) => <Action key={value.id} selected={value.id === cycle.id} disabled={editor.busy || validating} title={value.name} onPress={() => {
        if (value.id !== cycle.id) {
          editor.requestCycleChange(() => {
            onSelectCycle(value.id); setMessages([]); setMessage('');
            setPublication(null); setExpandedId(null); setShowAllMessages(false); setCycleOpen(false);
          });
        } else {
          setCycleOpen(false);
        }
      }} />)}</Actions>}
      {toolsOpen && <>
        <Note>Loans include a {viewData.library.bufferDays}-day turnaround buffer.</Note>
        {cycle.status === 'collecting' && cycleAssignments.length > 0 && <Note>
          Existing assignments may be provisional. Full generation replaces shown clubs&apos; dates and assignments, including locked assignments after confirmation. Picked-up kits or reading history can prevent drafting or publication.
        </Note>}
        <Actions>
          <Action tone="primary" title={editor.hasDraft ? 'Publish changes' : 'Publish schedule'} disabled={validating || editor.busy || !!publication || editor.stale
            || (!editor.hasDraft && !(['collecting', 'drafted'].includes(cycle.status) && cycleAssignments.length > 0))} onPress={() => { void publish(); }} />
          <Action title="Refresh shared schedule" disabled={editor.busy || validating} onPress={() => { void shared.refresh().catch((error: unknown) => setMessages([error instanceof Error ? error.message : 'Unable to refresh.'])); }} />
        </Actions>
      </>}
      {publication && <>
        <Note>Publishing these warnings can create impossible or unsafe schedules and affect other cycles. Review every issue before confirming. The current live schedule is saved as a checkpoint first, so it can be restored.</Note>
        {publication.validation.warnings.map((warning, index) => <Message key={`${warning.slotId}-${index}`}>{scheduleWarning(viewData, cycle, warning)}</Message>)}
        <Actions><Action tone="danger" title="Publish despite warnings" disabled={editor.busy || validating || publication.cycleId !== cycle.id
          || (publication.kind === 'draft' ? editor.unsaved || editor.draft?.revision !== publication.revision : editor.hasDraft || publication.revision !== cycle.revision)}
          onPress={() => { void publishValidated(publication); }} /><Action title="Cancel publication" disabled={shared.saving} onPress={() => setPublication(null)} /></Actions>
      </>}
      {(showAllMessages ? messages : messages.slice(0, 5)).map((item, index) => <Message key={`${item}-${index}`}>{item}</Message>)}
      {messages.length > 5 && <Action title={showAllMessages ? 'Show fewer messages' : `Show all messages (${messages.length})`} onPress={() => setShowAllMessages(!showAllMessages)} />}
      {message ? <Text>{message}</Text> : null}
      {editor.message ? <Text>{editor.message}</Text> : null}
    </Card>
    {!modalOpen && pendingConfirmation}
    {dialogConfirmation}
    {modalOpen && <Modal transparent visible onRequestClose={dialogPending ? editor.cancelAction : editor.requestCloseSlot} accessibilityLabel={dialogPending ? dialogTitle : `Edit ${modalClub?.name ?? 'club'} meeting, ${modalSlot?.month ?? ''}`}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined} style={scheduleStyles.modalBackdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel={dialogPending ? (regeneratePending ? 'Cancel regeneration' : 'Cancel discard') : 'Close meeting editor'} onPress={dialogPending ? editor.cancelAction : editor.requestCloseSlot} style={StyleSheet.absoluteFill} />
        <View accessibilityViewIsModal style={[scheduleStyles.modalDialog, { maxHeight: Math.max(100, height - insets.top - insets.bottom - 32) }]}>
          {dialogPending ? dialogContent : <>
          <View style={scheduleStyles.modalHeader}>
            <Label>Edit meeting · {modalClub?.name ?? 'Unavailable club'} · {modalSlot?.month}</Label>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {modalTitleId && <Action title={`Highlight title (${modalTitleCount} ${modalTitleCount === 1 ? 'club' : 'clubs'})`} accessibilityLabel={`Highlight title across the schedule, assigned to ${modalTitleCount} ${modalTitleCount === 1 ? 'club' : 'clubs'}`} onPress={() => { setHighlight(modalTitleId); editor.requestCloseSlot(); }} />}
              <Action title="Close" accessibilityLabel="Close editor" onPress={editor.requestCloseSlot} />
            </View>
          </View>
          {editor.pendingAction ? pendingConfirmation : editor.activePicker
            ? editor.renderSelectedSlot()
            : <ScrollView keyboardShouldPersistTaps="handled" style={scheduleStyles.modalScroll}>{editor.renderSelectedSlot()}</ScrollView>}
          </>}
        </View>
      </KeyboardAvoidingView>
    </Modal>}
    <Card>
      <Label>{editor.hasDraft ? 'Draft changes' : 'Live schedule'}</Label>
      {editor.rebase && <View style={{ gap: 6 }}>
        <Message>The live schedule changed after this draft was started: someone published changes, or a club or meeting changed. Keep your draft on top of the latest live schedule, or discard it and start again from live.</Message>
        <Actions>
          <Action tone="primary" title="Keep my draft" disabled={editor.busy} onPress={editor.keepDraft} />
          <Action title="Discard draft" disabled={editor.busy} onPress={requestDiscard} />
        </Actions>
      </View>}
      {editor.draftStatus === 'conflict' && <View style={{ gap: 6 }}>
        <Message>{editor.draftNotice || 'Someone else saved this draft.'} Your version is still on screen.</Message>
        <Actions>
          <Action title="Load their draft" disabled={editor.busy} onPress={() => { void editor.loadLatestDraft(); }} />
          <Action title="Keep my version" disabled={editor.busy} onPress={() => { void editor.keepMyDraft(); }} />
        </Actions>
      </View>}
      {editor.draftStatus === 'error' && <View style={{ gap: 6 }}>
        <Message>{editor.draftNotice || 'The draft could not be saved.'}</Message>
        {editor.workspace && <Actions><Action title="Retry saving" disabled={editor.busy} onPress={editor.retrySave} /></Actions>}
      </View>}
      {editor.draftStatus !== 'conflict' && editor.draftStatus !== 'error' && editor.draftNotice ? <Message tone="warning">{editor.draftNotice}</Message> : null}
      {editor.draftStatus === 'loading' && <Note>Loading the saved draft…</Note>}
      {editor.hasDraft && !editor.rebase && editor.draftStatus !== 'conflict' && editor.draftStatus !== 'error' && <Note>
        {editor.draftStatus === 'saving' || editor.unsaved ? 'Saving draft…' : editor.draft ? `Draft saved ${new Date(editor.draft.updatedAt).toLocaleString()}.` : ''}
      </Note>}
      {editor.hasDraft
        ? <Note>{cycle.status === 'published' ? 'Members still see the published schedule. ' : 'Members don\'t see this schedule until it is published. '}Your changes are saved as a draft that all staff can see and continue, and go live only when you publish them.</Note>
        : editableStatus && <Note>Select a meeting in Grid, then Edit meeting, to change it. Changes start a draft that is saved automatically; members see them only after you publish.</Note>}
      {!editor.hasDraft && cycle.status === 'published' && <Note>Members see this schedule.</Note>}
      {cycle.status === 'open' && <Note>Start collecting preferences on Cycles before editing this schedule.</Note>}
      {!editor.hasDraft && cycle.status !== 'published' && cycleAssignments.length > 0 && <Note>Members don&apos;t see this schedule until it is published.</Note>}
      {unassignedMeetings > 0 && <Note>{unassignedMeetings} {unassignedMeetings === 1 ? 'meeting is' : 'meetings are'} unassigned. Every meeting must be assigned before publication.</Note>}
      <Note>Full-cycle generation includes {generationScope.shownCount} of {clubChoices.length} clubs selected in Clubs shown. Hidden clubs are left out of generation: their meetings and assignments stay as they are.</Note>
      <Note>Full generation creates or rebuilds meetings for all shown clubs using their current cadence, skipped-month offset and meeting-day rule, replacing existing dates. Locked assignments keep their meetings and dates unless you choose Start over. Every 6 weeks spaces meetings 42 days apart from the first meeting of the cycle, treating skipped months as if they do not exist; a step that lands in a skipped month moves to the rule date in the next active month. Single-club generation creates missing meetings, moves existing meetings to the club&apos;s current rule, removes assignments for removed or moved meetings after confirmation, and redrafts this club&apos;s unlocked assignments. Locked assignments and other clubs&apos; assignments are retained.</Note>
      <Note>Rule dates on or before the preference deadline remain undated and unassigned. Other rule dates are kept even when no kit is assigned. Review the draft before publishing.</Note>
      <Note>To correct one fixed meeting, open it and use Move meeting. Its pickup and return dates are recalculated, other meetings are unchanged, and any conflicts are shown before you move it. You can also set a manual pickup date; leave it blank to return to the automatic pickup. Unlock the assignment first if it is locked. The Meetings view shows a calendar of pickup, meeting and return dates for the clubs shown; select a day there to edit its meeting in the same way.</Note>
      {generationScope.shownCount === 0 && <Note>Show at least one club before generating a schedule.</Note>}
      {generationScope.missingClubIds.length > 0 && <Message>Some meetings or assignments reference unavailable clubs. Refresh the schedule before generating.</Message>}
      <Actions>
        <Action title="Prioritise clubs" selected={editor.generationMode === 'clubs'} accessibilityLabel={`Prioritise clubs, ${editor.generationMode === 'clubs' ? 'selected' : 'not selected'}. ${strategyDescriptions.clubs}`} description={strategyDescriptions.clubs} disabled={editor.busy || validating} onPress={() => editor.setGenerationMode('clubs')} />
        <Action title="Prioritise utilisation" selected={editor.generationMode === 'utilisation'} accessibilityLabel={`Prioritise utilisation, ${editor.generationMode === 'utilisation' ? 'selected' : 'not selected'}. ${strategyDescriptions.utilisation}`} description={strategyDescriptions.utilisation} disabled={editor.busy || validating} onPress={() => editor.setGenerationMode('utilisation')} />
      </Actions>
      <Note>{strategyDescriptions[editor.generationMode]} Choose a strategy before generating; changing it does not regenerate the schedule.</Note>
      <Actions>
        <Action title={editor.hasDraft ? 'Regenerate in draft' : 'Generate'} disabled={editor.busy || validating || !!publication || !generationScope.shownCount || !!generationScope.missingClubIds.length || editor.stale || !editableStatus} onPress={requestGenerate} />
        <Action tone="primary" title="Check for conflicts" disabled={!editor.hasDraft || editor.busy || validating || editor.stale} onPress={() => { void editor.validate(); }} />
        <Action title="Discard draft" disabled={!editor.hasDraft || editor.busy || validating} onPress={requestDiscard} />
        <Action title="Reconcile to rules" disabled={editor.busy || validating || !!publication || editor.stale || !editableStatus} onPress={editor.reconcile} />
      </Actions>
      <Note>Reconcile to rules re-dates every fixed meeting to its club&apos;s current meeting rule and recalculates pickup and return dates. Kits and titles are never reassigned, and locked assignments are left unchanged. Meetings that would fall on or before the deadline stay as they are. Clashes are listed as warnings; you can still publish over them after reviewing them.</Note>
      {(!editor.stale || editor.dirty) && editor.workspace?.generationProblems.map((problem, index) => <Message key={`${problem}-${index}`}>{problem}</Message>)}
      {editor.validation && editor.workspace && editor.validation.warnings.length > 0 && <>
        <Label>Conflicts to review</Label>
        <Note>Publishing would show these warnings. Fix them in the draft, or publish and accept them.</Note>
        {editor.validation.warnings.map((warning, index) => <Message key={`${warning.slotId}-${index}`}>{scheduleWarning(editor.workspace!.base, editor.workspace!.cycle, warning)}</Message>)}
        <Actions><Action title="Close" disabled={editor.busy} onPress={editor.cancelValidation} /></Actions>
      </>}
    </Card>
    <ScheduleChangesPanel changes={draftChanges} issues={issueEntries} clubName={clubNameFor} kitName={kitName} hasDraft={editor.hasDraft || editor.dirty}
      onSelect={canEditMeetings ? (slotId) => { if (mode !== 'grid') setStaffViewMode('grid'); editor.selectSlot(slotId); } : undefined} />
    <ClubFilterCard title="Clubs shown" clubs={clubChoices} selectedIds={gridClubs.map((club) => club.id)}
      onChange={updateStaffClubs} open={staffFiltersOpen} onOpenChange={setStaffFiltersOpen} disabled={clubSelectionDisabled} />
    <Card>
      <Label>Schedule view</Label>
      <Note>Choose a view, then export its information for the clubs shown.</Note>
      <Actions>
        <Action selected={mode === 'grid'} title="Grid" onPress={() => { editor.closeSlot(); setStaffViewMode('grid'); }} />
        <Action selected={mode === 'meetings'} title="Meetings" onPress={() => { editor.closeSlot(); setStaffViewMode('meetings'); }} />
        <Action selected={mode === 'kits'} title="Kits" onPress={() => { editor.closeSlot(); setStaffViewMode('kits'); }} />
      </Actions>
      <ScheduleExportActions schedule={makeScheduleExport(viewData, gridClubs.map((club) => club.id), cycle, editor.dirty, staffViewMode, mode === 'grid' ? highlightTitleId : null)}
          disabled={editor.busy || validating || !!publication} staffClubCount={gridClubs.length} />
      <ScheduleHandouts data={viewData} cycle={cycle} clubIds={gridClubs.map((club) => club.id)}
        unsaved={editor.dirty} pending={editor.hasPending} disabled={editor.busy || validating || !!publication} />
    </Card>
    {mode === 'meetings' && <Card>
      <Label>Meetings</Label>
      <Note>Each day shows the pickup, meeting and return dates for the clubs shown. Select a day to see its details{canEditMeetings ? ', then edit a meeting' : ''}.</Note>
      {clubChoices.length > 0 && gridClubs.length === 0 && <Note>Select clubs to see meetings.</Note>}
      <StaffMeetingCalendar cycle={cycle} assignments={cycleAssignments} clubIds={gridClubs.map((club) => club.id)} today={today()} canEdit={canEditMeetings}
        titleFor={(assignment) => titleById.get(kitById.get(assignment.kitId)?.titleId ?? '')}
        clubNameFor={(clubId) => clubById.get(clubId)?.name ?? 'Unavailable club'} onEditMeeting={editor.selectSlot} />
    </Card>}
    {gridContent}
    {mode === 'kits' && <Card>
      <Label>Kits</Label>
      {clubChoices.length > 0 && gridClubs.length === 0 ? <Note>Select clubs to see their assigned kits.</Note> : null}
      {kitEntries && <KitCalendarList entries={kitEntries} today={today()} wide={wide}
        clubNameFor={(clubId) => clubById.get(clubId)?.name ?? 'Unavailable club'} />}
    </Card>}
    <ScheduleHistory key={cycle.id} cycle={liveCycle ?? cycle} canRestore={editableStatus} disabled={editor.busy || validating || !!publication} draftOpen={editor.hasDraft || editor.dirty}
      clubName={clubNameFor} kitName={kitName} onRestored={() => { void editor.loadLatestDraft(); }} />
  </>;

  return <Page title="Schedule" wide={wide}>{content}</Page>;
}
