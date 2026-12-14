import { usePreventRemove } from 'expo-router';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { assignmentProblems, draftAsync, exclusionUnlockIds, generationClubScope, id, loanOverrun, meetingFor, prepareDraftExclusions, previousMeetingFor, restoreExclusions, windowFor, type DraftMode, type DraftScope } from '../domain/logic';
import { formatDay } from '../domain/assignment-issue';
import { reconcileCadence } from '../domain/cadence';
import { preserveUnassignedMeetingDates } from '../domain/meeting-rule';
import { dateRegeneratedSlots, prepareFullRegeneration, regenerationUnlockIds } from '../domain/schedule-regeneration';
import { scheduleHasChanges, slotChanges } from '../domain/cycle-overview';
import { validDate } from '../domain/dates';
import { generationConfirmation, scheduleSelectionPending } from '../domain/schedule-pending';
import type { Assignment, Cycle, Data, Title } from '../domain/model';
import { ApiError, discardDraft, loadDraft, publishDraft, saveDraft, validateDraft, type ScheduleValidation, type WorkingDraft } from '../state/api';
import { applyDraft, draftPayloadFor } from '../domain/schedule-draft';
import { manualDatesFor, moveSlotDate, reconcileSchedule } from '../domain/schedule-redate';
import { useShared } from '../state/shared';
import { useNavigationGuard } from './navigation-guard';
import { SearchPickerPanel } from './search-picker';
import { ScheduleTitlePicker } from './schedule-title-picker';
import { TitleCover } from './title-cover';
import { Action, Actions, Field, Label, Note, useUiStyles } from './ui';
import { Message } from './message';
import { useTheme } from '../theme/theme-provider';
import { Text } from './text';

function AssignmentCover({ title }: { title: Title | undefined }) {
  const { colors } = useTheme();
  if (title && (title.coverUrl || title.isbn.trim())) return <TitleCover coverUrl={title.coverUrl} isbn={title.isbn} />;
  return <View style={{ width: 48, height: 72, marginRight: 12, backgroundColor: colors.coverBackground, justifyContent: 'center', alignItems: 'center' }}>
    <Text style={{ color: colors.muted, fontSize: 10 }}>No cover</Text>
  </View>;
}

// Three dates share a row where there is room.
const dateField = { flexGrow: 1, flexBasis: 150 } as const;

type Workspace = {
  base: Data;
  cycle: Cycle;
  snapshot: string;
  // The live cycle revision the edits are based on. Publishing needs it to be current.
  baseRevision: number;
  assignments: Assignment[];
  unlockIds: string[];
  generationProblems: string[];
};

function snapshot(data: Data): string {
  return JSON.stringify([data.library, data.cycles, data.ballots, data.assignments, data.kits, data.titles, data.clubs]);
}

function slotDiffOf(workspace: Workspace) {
  return slotChanges(workspace.base.cycles.find((item) => item.id === workspace.cycle.id)?.slots ?? [], workspace.cycle.slots);
}

function liveCycleOf(workspace: Workspace): Cycle {
  return workspace.base.cycles.find((item) => item.id === workspace.cycle.id) ?? workspace.cycle;
}

function workspaceDirty(workspace: Workspace): boolean {
  const diff = slotDiffOf(workspace);
  return diff.newSlots.length > 0 || diff.removedSlotIds.length > 0 || diff.datedSlots.length > 0 ||
    scheduleHasChanges(workspace.base.assignments.filter((a) => a.cycleId === workspace.cycle.id), workspace.assignments, workspace.unlockIds);
}

function draftKey(workspace: Workspace): string {
  return JSON.stringify({ baseRevision: workspace.baseRevision, ...draftPayloadFor(liveCycleOf(workspace), workspace.cycle, workspace.assignments, workspace.unlockIds) });
}

const clubIdsOf = (data: Data) => new Set(data.clubs.map((club) => club.id));
const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

type DraftMeta = Pick<WorkingDraft, 'cycleId' | 'revision' | 'updatedAt' | 'updatedBy'>;
export type DraftStatus = 'idle' | 'loading' | 'saving' | 'saved' | 'error' | 'conflict';

function unassignedInScope(cycle: Cycle, assignments: Assignment[], scope: DraftScope): number {
  return cycle.slots.filter((slot) => slot.clubId === scope.clubId && !assignments.some((item) => item.slotId === slot.id)).length;
}

// Staff edits are kept in a working draft on the server, autosaved as they change, so they
// survive reloads, sign-outs and switching cycles. Members see only the published schedule
// until the draft is published.
export function useScheduleWorkspace(data: Data, currentCycle: Cycle | undefined, staff = false) {
  const uiStyles = useUiStyles();
  const shared = useShared();
  const navigationGuard = useNavigationGuard();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [meeting, setMeeting] = useState('');
  const [initialMeeting, setInitialMeeting] = useState('');
  const [moveDate, setMoveDate] = useState('');
  const [movePickup, setMovePickup] = useState('');
  const [moveReturn, setMoveReturn] = useState('');
  const [kitId, setKitId] = useState('');
  const [swapId, setSwapId] = useState('');
  const [activePicker, setActivePicker] = useState<'title' | 'swap' | null>(null);
  const pickerTrigger = useRef<'title' | 'swap' | null>(null);
  const [message, setMessage] = useState('');
  const [clubResult, setClubResult] = useState<{ clubId: string; text: string; problems: string[] } | null>(null);
  const [validation, setValidation] = useState<ScheduleValidation | null>(null);
  const [checking, setChecking] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generationMode, setGenerationMode] = useState<DraftMode>('clubs');
  const generatingRef = useRef(false);
  const [pendingAction, setPendingAction] = useState<{ description: string; confirmLabel: string; run: () => void; kind?: 'discard' | 'regenerate';
    alternative?: { label: string; description: string; run: () => void } } | null>(null);
  const [draft, setDraftState] = useState<DraftMeta | null>(null);
  const draftRef = useRef<DraftMeta | null>(null);
  const [draftStatus, setDraftStatus] = useState<DraftStatus>('idle');
  const [draftNotice, setDraftNotice] = useState('');
  // The live schedule moved on from the draft's base; staff choose to keep the draft or start again.
  const [rebase, setRebase] = useState<{ liveRevision: number } | null>(null);
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const savedKeyRef = useRef<string | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const saveChain = useRef<Promise<unknown>>(Promise.resolve());
  // Bumped whenever the workspace is reset, so late answers from the server are ignored.
  const sessionRef = useRef(0);
  const latest = useRef({ data, workspace, currentCycle, staff, rebase });
  useLayoutEffect(() => { latest.current = { data, workspace, currentCycle, staff, rebase }; }, [data, workspace, currentCycle, staff, rebase]);
  const busy = generating || checking || shared.saving || !!pendingAction || draftStatus === 'loading';
  const dirty = !!workspace && workspaceDirty(workspace);
  const payloadKey = workspace && staff ? draftKey(workspace) : null;
  // Edits not yet stored in the server draft (autosave is pending, or failed).
  const unsaved = !!payloadKey && (dirty || !!draft) && payloadKey !== savedKey;
  const selectedAssignment = workspace?.assignments.find((item) => item.slotId === selectedSlotId);
  const pending = selectedSlotId ? scheduleSelectionPending(selectedAssignment, initialMeeting, kitId, meeting, swapId) : { selection: false, swap: false };
  const hasPending = pending.selection || pending.swap;
  const stale = !!workspace && (!!rebase || !!shared.error);
  const proposalData = useMemo(() => workspace && dirty ? {
    ...workspace.base,
    cycles: workspace.base.cycles.map((cycle) => cycle.id === workspace.cycle.id ? workspace.cycle : cycle),
    assignments: [...workspace.base.assignments.filter((a) => a.cycleId !== workspace.cycle.id), ...workspace.assignments],
  } : null, [workspace, dirty]);
  useEffect(() => {
    if (!activePicker && pickerTrigger.current) {
      if (Platform.OS === 'web' && selectedSlotId) {
        const label = pickerTrigger.current === 'title' ? 'Choose a title and kit' : 'Swap with meeting';
        document.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.focus();
      }
      pickerTrigger.current = null;
    }
  }, [activePicker, selectedSlotId]);

  function openPicker(picker: 'title' | 'swap') {
    pickerTrigger.current = picker;
    setActivePicker(picker);
  }

  // Leaving keeps the draft: pending autosaves are flushed first. Only an unapplied selection
  // in the meeting editor is lost, so only that asks for confirmation.
  async function leaveSafely(continueNavigation: () => void) {
    try { await flushDraft(); continueNavigation(); }
    catch (error: unknown) {
      setPendingAction({ kind: 'discard', description: `Your latest changes couldn't be saved to the draft (${errorText(error, 'unknown error')}). Leave anyway and lose them?`,
        confirmLabel: 'Leave anyway', run: continueNavigation });
    }
  }
  // Loading a draft never traps anyone on the page; nothing is lost by leaving during it.
  const leavingBusy = busy && draftStatus !== 'loading';
  const blockLeaving = hasPending || leavingBusy || unsaved;
  const disablePrevention = usePreventRemove(blockLeaving, ({ repeat }) => {
    if (leavingBusy) { setMessage('Wait for checking or saving to finish before leaving.'); return; }
    if (hasPending) {
      setPendingAction({ kind: 'discard', description: 'Discard the unapplied selection and leave? Your other changes are saved in the draft.', confirmLabel: 'Discard selection',
        run: () => { closeSlot(); void leaveSafely(repeat); } });
    } else void leaveSafely(repeat);
  });
  useEffect(() => {
    if (!blockLeaving) return;
    return navigationGuard.register((continueNavigation) => {
      if (leavingBusy) { setMessage('Wait for checking or saving to finish before leaving.'); return; }
      const go = () => { disablePrevention(); continueNavigation(); };
      if (hasPending) {
        setPendingAction({ kind: 'discard', description: 'Discard the unapplied selection and leave? Your other changes are saved in the draft.', confirmLabel: 'Discard selection',
          run: () => { closeSlot(); void leaveSafely(go); } });
      } else void leaveSafely(go);
    });
  // leaveSafely and closeSlot only use refs and stable state setters.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leavingBusy, hasPending, blockLeaving, disablePrevention, navigationGuard]);
  useEffect(() => {
    if (Platform.OS !== 'web' || (!unsaved && !hasPending)) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved, hasPending]);

  function setDraft(value: DraftMeta | null) { draftRef.current = value; setDraftState(value); }
  function markSaved(key: string | null) { savedKeyRef.current = key; setSavedKey(key); setFailedKey(null); }
  const metaOf = ({ cycleId, revision, updatedAt, updatedBy }: WorkingDraft): DraftMeta => ({ cycleId, revision, updatedAt, updatedBy });

  // Stores the workspace in the server draft. Calls run one at a time, in order, and resolve
  // to the draft's revision (null when there is no draft because nothing differs from live).
  function flushDraft(): Promise<number | null> {
    const run = saveChain.current.catch(() => undefined).then(storeDraft);
    saveChain.current = run.catch(() => undefined);
    return run;
  }

  async function storeDraft(): Promise<number | null> {
    const { workspace: ws, staff: canSave, rebase: needsRebase } = latest.current;
    const session = sessionRef.current;
    if (!ws || !canSave) return draftRef.current?.revision ?? null;
    if (needsRebase) throw new Error('The live schedule changed. Choose whether to keep your draft first.');
    const key = draftKey(ws);
    const existing = draftRef.current;
    if (key === savedKeyRef.current) return existing?.revision ?? null;
    setDraftStatus('saving');
    try {
      if (!workspaceDirty(ws)) {
        // Edited back to match the live schedule: there is nothing left to keep.
        if (existing) await discardDraft(ws.cycle.id, existing.revision);
        if (session !== sessionRef.current) return null;
        setDraft(null); markSaved(key); setDraftStatus('idle');
        return null;
      }
      const payload = draftPayloadFor(liveCycleOf(ws), ws.cycle, ws.assignments, ws.unlockIds);
      const saved = await saveDraft(ws.cycle.id, existing?.revision ?? 0, ws.baseRevision, payload);
      if (session !== sessionRef.current) return saved.revision;
      setDraft(metaOf(saved)); markSaved(key); setDraftStatus('saved'); setDraftNotice('');
      return saved.revision;
    } catch (error: unknown) {
      if (session === sessionRef.current) {
        setFailedKey(key);
        setDraftStatus(error instanceof ApiError && error.status === 409 ? 'conflict' : 'error');
        setDraftNotice(errorText(error, 'Unable to save the draft.'));
      }
      throw error;
    }
  }

  // Opens a server draft on top of the current live schedule. If the live schedule moved on
  // since the draft was saved, staff are asked whether to keep it before it is saved again.
  function openDraft(found: WorkingDraft) {
    const current = latest.current.data;
    const live = current.cycles.find((item) => item.id === found.cycleId);
    if (!live) return;
    const applied = applyDraft(live, current.assignments, found.payload, clubIdsOf(current));
    const ws: Workspace = { base: current, cycle: applied.cycle, snapshot: snapshot(current), baseRevision: found.baseRevision,
      assignments: applied.assignments, unlockIds: applied.unlockIds, generationProblems: [] };
    setWorkspace(ws); setDraft(metaOf(found)); setValidation(null);
    if (found.baseRevision === live.revision && !applied.dropped.length) {
      markSaved(draftKey(ws)); setDraftStatus('saved'); setDraftNotice('');
    } else {
      markSaved(null); setDraftStatus('idle'); setRebase({ liveRevision: live.revision });
      setDraftNotice(applied.dropped.length ? ['Some draft changes no longer fit the live schedule and are shown without them:', ...applied.dropped].join('\n') : '');
    }
  }

  useEffect(() => {
    if (!staff || !currentCycle || latest.current.workspace?.cycle.id === currentCycle.id) return;
    const controller = new AbortController();
    const session = sessionRef.current;
    setDraftStatus('loading');
    loadDraft(currentCycle.id, controller.signal).then((found) => {
      if (controller.signal.aborted || session !== sessionRef.current) return;
      if (found) openDraft(found); else setDraftStatus('idle');
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setDraftStatus('error'); setDraftNotice(`Unable to load the saved draft: ${errorText(error, 'unknown error')}`);
    });
    return () => { controller.abort(); };
  // openDraft only uses refs and stable state setters.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff, currentCycle?.id]);

  // A member persona never edits staff drafts; the draft itself stays safe on the server.
  useEffect(() => {
    if (!staff && latest.current.workspace) reset();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff]);

  // Autosave shortly after edits stop. A failed save is retried on the next edit, or from Retry.
  useEffect(() => {
    if (!unsaved || rebase || draftStatus === 'conflict' || draftStatus === 'loading' || generating || checking || payloadKey === failedKey) return;
    const timer = setTimeout(() => { void flushDraft().catch(() => undefined); }, 1200);
    return () => clearTimeout(timer);
  // flushDraft reads the latest workspace from a ref.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payloadKey, unsaved, rebase, draftStatus, generating, checking, failedKey]);

  // When shared data refreshes, keep editing on top of it. If the live cycle itself changed,
  // ask whether to keep the draft instead of throwing the edits away.
  useEffect(() => {
    const ws = latest.current.workspace;
    if (!ws) return;
    const nextSnapshot = snapshot(data);
    if (nextSnapshot === ws.snapshot) return;
    const live = data.cycles.find((item) => item.id === ws.cycle.id);
    if (!live) { setMessage('This cycle is no longer available.'); return; }
    if (live.revision === ws.baseRevision) {
      setWorkspace({ ...ws, base: data, snapshot: nextSnapshot, cycle: { ...live, slots: ws.cycle.slots } });
      return;
    }
    if (!workspaceDirty(ws) && !draftRef.current) { reset(); return; }
    setRebase({ liveRevision: live.revision });
  // reset only uses refs and stable state setters.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  function keepDraft() {
    const ws = workspace;
    const live = ws && data.cycles.find((item) => item.id === ws.cycle.id);
    if (!ws || !live) return;
    const payload = draftPayloadFor(liveCycleOf(ws), ws.cycle, ws.assignments, ws.unlockIds);
    const applied = applyDraft(live, data.assignments, payload, clubIdsOf(data));
    closeSlot();
    setWorkspace({ base: data, snapshot: snapshot(data), cycle: applied.cycle, assignments: applied.assignments, unlockIds: applied.unlockIds,
      baseRevision: live.revision, generationProblems: [] });
    setRebase(null); setValidation(null); setFailedKey(null);
    setDraftNotice(applied.dropped.length
      ? ['Kept your draft on top of the latest live schedule. These changes no longer fit and were left out:', ...applied.dropped].join('\n')
      : 'Kept your draft on top of the latest live schedule. Check for conflicts before publishing.');
  }

  // Someone else saved the draft: either load theirs, or save this version over it.
  async function loadLatestDraft() {
    if (!currentCycle) return;
    sessionRef.current += 1;
    reset();
    setDraftStatus('loading');
    try {
      const found = await loadDraft(currentCycle.id);
      if (found) openDraft(found); else { setDraftStatus('idle'); setMessage('The draft was published or discarded by someone else.'); }
    } catch (error: unknown) { setDraftStatus('error'); setDraftNotice(errorText(error, 'Unable to load the draft.')); }
  }

  async function keepMyDraft() {
    if (!workspace) return;
    try {
      const found = await loadDraft(workspace.cycle.id);
      setDraft(found ? metaOf(found) : null); markSaved(null); setDraftStatus('idle'); setDraftNotice('');
    } catch (error: unknown) { setDraftNotice(errorText(error, 'Unable to check the draft.')); }
  }

  function retrySave() { setFailedKey(null); void flushDraft().catch(() => undefined); }

  function createWorkspace(cycle: Cycle): Workspace {
    return {
      base: data, cycle, snapshot: snapshot(data), baseRevision: cycle.revision,
      assignments: data.assignments.filter((a) => a.cycleId === cycle.id), unlockIds: [], generationProblems: [],
    };
  }

  function closeSlot() {
    setSelectedSlotId(null); setMeeting(''); setInitialMeeting(''); setMoveDate(''); setMovePickup(''); setKitId(''); setSwapId(''); setActivePicker(null);
  }

  function requestCloseSlot() {
    if (pendingAction) { setPendingAction(null); return; }
    if (activePicker) { setActivePicker(null); return; }
    if (busy) return;
    if (hasPending) setPendingAction({ description: 'Discard the unapplied selection? Applied local changes will be kept.', confirmLabel: 'Discard selection', run: closeSlot });
    else closeSlot();
  }

  function selectSlot(slotId: string) {
    if (busy) return;
    if (selectedSlotId === slotId && (dirty || !stale)) { closeSlot(); return; }
    const next = workspace && (dirty || !stale) ? workspace : currentCycle ? createWorkspace(currentCycle) : null;
    if (!next) return;
    const slot = next.cycle.slots.find((item) => item.id === slotId);
    if (!slot) { setMessage('This meeting is no longer available. Refresh the schedule.'); return; }
    const club = next.base.clubs.find((item) => item.id === slot.clubId);
    if (!club) { setMessage('This meeting references an unavailable club. Refresh the schedule.'); return; }
    const assignment = next.assignments.find((item) => item.slotId === slotId);
    setWorkspace(next);
    setSelectedSlotId(slotId);
    setMeeting(meetingFor(slot, club, assignment?.meeting));
    setInitialMeeting(meetingFor(slot, club, assignment?.meeting));
    const manual = manualDatesFor(next, slotId);
    setMoveDate(slot.meeting ?? ''); setMovePickup(manual.pickup); setMoveReturn(manual.return);
    setKitId(assignment?.kitId ?? '');
    setSwapId('');
    setMessage('');
  }

  function change(next: Assignment[], unlockIds = workspace?.unlockIds ?? []) {
    if (!workspace) return;
    setWorkspace({ ...workspace, assignments: next, unlockIds, generationProblems: [] });
    setValidation(null); setMessage('');
  }

  // Clears the editor without touching the server draft.
  function reset() {
    sessionRef.current += 1;
    setWorkspace(null); closeSlot(); setValidation(null); setMessage(''); setClubResult(null);
    setRebase(null); setDraft(null); markSaved(null); setDraftStatus('idle'); setDraftNotice('');
  }

  // Removes the draft for all staff. The live schedule is not affected.
  async function discardAll() {
    const cycleId = workspace?.cycle.id ?? currentCycle?.id;
    await saveChain.current.catch(() => undefined);
    const existing = draftRef.current;
    reset();
    if (!existing || !cycleId) return;
    try { await discardDraft(cycleId, existing.revision); setMessage('Draft discarded. The live schedule is unchanged.'); }
    catch (error: unknown) { setMessage(`The draft could not be discarded: ${errorText(error, 'unknown error')}`); }
  }

  function requestDiscard() {
    if (busy) return;
    const description = draft
      ? 'Discard this draft? Its unpublished changes are removed for all staff. The live schedule stays as it is. A checkpoint is not taken for drafts.'
      : 'Discard all unsaved schedule changes and unapplied selections?';
    if (dirty || hasPending || draft) setPendingAction({ kind: 'discard', description, confirmLabel: 'Discard draft', run: () => { void discardAll(); } });
    else reset();
  }

  // Changing cycle keeps the draft: it is saved first, then reloaded when the cycle is reopened.
  function requestCycleChange(run: () => void) {
    if (busy) return;
    const changeCycle = async () => {
      try { await flushDraft(); }
      catch (error: unknown) { setMessage(`Your latest changes couldn't be saved, so the cycle wasn't changed: ${errorText(error, 'unknown error')}`); return; }
      reset(); run();
    };
    if (hasPending) setPendingAction({ description: 'Discard the unapplied selection and change cycle? Your other changes are saved in the draft.', confirmLabel: 'Change cycle', run: () => { void changeCycle(); } });
    else void changeCycle();
  }

  async function regenerate(scope?: DraftScope, excludedClubIds: readonly string[] = [], keepLocked = true) {
    if (!currentCycle || (stale && dirty) || generatingRef.current) return;
    const source = workspace && (dirty || !stale) ? workspace : createWorkspace(currentCycle);
    generatingRef.current = true;
    setGenerating(true); setMessage(scope ? 'Generating assignments...' : 'Generating schedule...');
    try {
      if (!scope) {
        // Work from the draft's own assignments, so locks set or cleared in the draft count.
        const working = { ...source.base, assignments: [...source.base.assignments.filter((a) => a.cycleId !== source.cycle.id), ...source.assignments] };
        const reset = prepareFullRegeneration(working, source.cycle, excludedClubIds, id, { keepLocked });
        const dated = dateRegeneratedSlots(source.base, reset.cycle, excludedClubIds, reset.keptSlotIds);
        const datedData = { ...reset.data, cycles: reset.data.cycles.map((item) => item.id === dated.cycle.id ? dated.cycle : item) };
        const input = prepareDraftExclusions(datedData, dated.cycle, excludedClubIds);
        const result = await draftAsync(input.data, input.cycle, true, undefined, generationMode);
        const assignments = restoreExclusions(result.assignments, input.hidden, reset.cycle.id).filter((assignment) => assignment.cycleId === reset.cycle.id);
        const kept = source.assignments.filter((a) => assignments.some((b) => b.id === a.id));
        const unlockIds = regenerationUnlockIds(source.base.assignments, reset.cycle.id, source.unlockIds, kept);
        setWorkspace({ ...source, cycle: dated.cycle, assignments, unlockIds, generationProblems: [...new Set([...result.problems, ...dated.problems])] });
        setValidation(null); closeSlot(); setMessage(''); setClubResult(null);
        return;
      }
      const includedIds = scope ? [scope.clubId] : source.base.clubs.filter((club) => !excludedClubIds.includes(club.id)).map((club) => club.id);
      const cadence = reconcileCadence(source.cycle, source.base.clubs, includedIds, id);
      const dateExcluded = source.base.clubs.map((club) => club.id).filter((clubId) => !includedIds.includes(clubId));
      const dated = dateRegeneratedSlots(source.base, cadence.cycle, dateExcluded);
      const droppedSlotIds = new Set([...cadence.removed, ...cadence.moved.map((move) => move.slot)].map((slot) => slot.id));
      const cadenceRemoved = source.assignments.filter((assignment) => droppedSlotIds.has(assignment.slotId));
      const scopedSlotIds = new Set(dated.cycle.slots.filter((slot) => includedIds.includes(slot.clubId)).map((slot) => slot.id));
      const redraft = source.assignments.filter((assignment) => scopedSlotIds.has(assignment.slotId) && !assignment.locked);
      const redraftIds = new Set(redraft.map((assignment) => assignment.id));
      const allAssignments = [...source.base.assignments.filter((a) => a.cycleId !== source.cycle.id),
        ...source.assignments.filter((a) => !droppedSlotIds.has(a.slotId) && !redraftIds.has(a.id))];
      const input = prepareDraftExclusions({ ...source.base, cycles: source.base.cycles.map((cycle) => cycle.id === dated.cycle.id ? dated.cycle : cycle), assignments: allAssignments }, dated.cycle, excludedClubIds);
      const result = await draftAsync(input.data, input.cycle, true, scope, generationMode);
      const generated = result.assignments.filter((a) => a.cycleId === source.cycle.id);
      const unlockIds = exclusionUnlockIds(source.base.assignments.filter((assignment) => assignment.cycleId === source.cycle.id), [...cadenceRemoved, ...redraft], source.unlockIds);
      const cycle = preserveUnassignedMeetingDates(dated.cycle, source.assignments, generated);
      const problems = [...new Set([...result.problems, ...dated.problems])];
      setWorkspace({ ...source, cycle, assignments: generated, unlockIds, generationProblems: problems });
      setValidation(null); closeSlot();
      if (scope) {
        const before = unassignedInScope(dated.cycle, source.assignments, scope);
        const after = unassignedInScope(dated.cycle, generated, scope);
        const name = source.base.clubs.find((club) => club.id === scope.clubId)?.name ?? 'this club';
        const text = before === 0 ? `No unassigned meetings for ${name}.`
          : `Assigned ${before - after} of ${before} unassigned meetings for ${name}.${after ? ' See the reasons in Generate.' : ''}`;
        setMessage('');
        setClubResult({ clubId: scope.clubId, text, problems: problems.filter((problem) => problem.startsWith(`${name} in `)) });
      } else { setMessage(''); setClubResult(null); }
    } catch (error: unknown) {
      setMessage(error instanceof Error ? `Unable to generate schedule: ${error.message}` : 'Unable to generate schedule.');
    } finally {
      generatingRef.current = false;
      setGenerating(false);
    }
  }

  function cadenceConfirmation(source: Workspace, clubIds: readonly string[]) {
    const cadence = reconcileCadence(source.cycle, source.base.clubs, clubIds, id);
    const details = cadence.removed.map((slot) => {
      const club = source.base.clubs.find((item) => item.id === slot.clubId);
      const assignment = source.assignments.find((item) => item.slotId === slot.id);
      const sharedLock = assignment && source.base.assignments.some((item) => item.id === assignment.id && item.locked);
      const date = assignment?.meeting ?? slot.meeting;
      return `${club?.name ?? slot.clubId} ${slot.month}${date ? ` (dated ${date})` : ''}${assignment ? assignment.locked || sharedLock ? ' (locked assignment will be unlocked and removed)' : ' (assignment will be removed)' : ''}`;
    });
    const moves = cadence.moved.map(({ slot, from, to }) => {
      const club = source.base.clubs.find((item) => item.id === slot.clubId);
      const assignment = source.assignments.find((item) => item.slotId === slot.id);
      const sharedLock = assignment && source.base.assignments.some((item) => item.id === assignment.id && item.locked);
      return `${club?.name ?? slot.clubId} ${slot.month} (${from} to ${to})${assignment ? assignment.locked || sharedLock ? ' (locked assignment will be unlocked and removed)' : ' (assignment will be removed)' : ''}`;
    });
    const additions = cadence.added.map((slot) => `${source.base.clubs.find((club) => club.id === slot.clubId)?.name ?? slot.clubId} ${slot.month}`);
    return [
      details.length ? `Cadence removes meetings: ${details.join('; ')}.` : '',
      moves.length ? `Cadence moves meetings to the club's current rule: ${moves.join('; ')}.` : '',
      additions.length ? `Cadence adds undated meetings: ${additions.join('; ')}. Club meeting rules will be used.` : '',
    ].filter(Boolean).join('\n');
  }

  function requestGenerate(shownClubIds: readonly string[]) {
    if (busy || generatingRef.current || (stale && dirty)) return;
    const source = workspace && (dirty || !stale) ? workspace : currentCycle ? createWorkspace(currentCycle) : null;
    if (!source) return;
    const scope = generationClubScope(source.base, source.cycle, source.assignments, shownClubIds);
    if (scope.missingClubIds.length) {
      setMessage('Some meetings or assignments reference unavailable clubs. Refresh the schedule before generating.');
      return;
    }
    if (!scope.shownCount) {
      setMessage('Show at least one club before generating a schedule.');
      return;
    }
    const excluded = scope.excludedClubIds;
    const cadenceDescription = cadenceConfirmation(source, source.base.clubs.filter((club) => !excluded.includes(club.id)).map((club) => club.id));
    const describe = (keepLocked: boolean) => [generationConfirmation(scope.shownCount, excluded, source.assignments, source.base.assignments,
      dirty, hasPending, source.cycle, source.base.clubs, source.base.kits, keepLocked), cadenceDescription].filter(Boolean).join('\n');
    const description = describe(true);
    const capturedData = snapshot(data);
    const run = (keepLocked: boolean) => () => {
      if (latest.current.workspace !== workspace || latest.current.currentCycle?.id !== currentCycle?.id || snapshot(latest.current.data) !== capturedData) {
        setMessage('The schedule changed while confirmation was open. Review the current selection and generate again.');
        return;
      }
      void regenerate(undefined, excluded, keepLocked);
    };
    const hasLocks = source.assignments.some((assignment) => assignment.locked && !excluded.includes(assignment.clubId));
    if (description) {
      setPendingAction({ kind: 'regenerate', description, confirmLabel: hasLocks ? 'Regenerate, keep locked' : 'Confirm regenerate', run: run(true),
        alternative: hasLocks ? { label: 'Start over (replace locked too)', description: describe(false), run: run(false) } : undefined });
    } else run(true)();
  }

  // Keeps every existing assignment and only fills empty slots of the scoped club.
  function requestGenerateClub(scope: DraftScope) {
    if (stale && dirty) { setMessage('The schedule changed elsewhere. Refresh, then discard local changes before generating.'); return; }
    if (busy || generatingRef.current) return;
    const source = workspace && (dirty || !stale) ? workspace : currentCycle ? createWorkspace(currentCycle) : null;
    if (!source) return;
    const description = cadenceConfirmation(source, [scope.clubId]);
    const capturedData = snapshot(data);
    const run = () => {
      if (latest.current.workspace !== workspace || latest.current.currentCycle?.id !== currentCycle?.id || snapshot(latest.current.data) !== capturedData) {
        setMessage('The schedule changed while confirmation was open. Review and generate again.');
        return;
      }
      void regenerate(scope);
    };
    if (hasPending || description) setPendingAction({ kind: 'regenerate', description: [description, hasPending ? 'Discard unapplied selections?' : 'Generate assignments for this club?'].filter(Boolean).join('\n'), confirmLabel: 'Confirm generate', run });
    else run();
  }

  // Adds or removes a meeting slot locally; the server only sees it on Save.
  function toggleSlot(clubId: string, month: string) {
    if (busy || generatingRef.current || !currentCycle) return;
    if (hasPending) { setMessage('Apply or discard the open selection before changing meetings.'); return; }
    if (stale && dirty) { setMessage('Shared data changed. Discard local changes and start again from refreshed data before saving.'); return; }
    const source = workspace && (dirty || !stale) ? workspace : createWorkspace(currentCycle);
    if (!['collecting', 'drafted', 'published'].includes(source.cycle.status)) { setMessage('Start collecting preferences on Cycles before changing meetings.'); return; }
    const existing = source.cycle.slots.find((slot) => slot.clubId === clubId && slot.month === month);
    if (existing && source.assignments.some((item) => item.slotId === existing.id)) { setMessage('Clear the assignment before removing this meeting.'); return; }
    const slots = existing ? source.cycle.slots.filter((slot) => slot.id !== existing.id) : [...source.cycle.slots, { id: id(), clubId, month, meeting: null }];
    setWorkspace({ ...source, cycle: { ...source.cycle, slots }, generationProblems: [] });
    if (existing && selectedSlotId === existing.id) closeSlot();
    setValidation(null); setMessage('');
  }

  // Checks the saved draft exactly as publishing would, without publishing.
  async function validate() {
    if (!workspace || busy) return;
    if (stale) { setMessage('The live schedule changed. Choose whether to keep your draft first.'); return; }
    closeSlot();
    setChecking(true); setMessage('');
    try {
      const revision = await flushDraft();
      if (!revision) { setMessage('There are no draft changes to check.'); return; }
      const result = await validateDraft(workspace.cycle.id, revision);
      setValidation(result);
      if (!result.warnings.length) setMessage('No conflicts found. The draft is ready to publish.');
    } catch (error: unknown) {
      setMessage(errorText(error, 'Unable to check the draft.'));
      void shared.refresh().catch(() => undefined);
    } finally { setChecking(false); }
  }

  // Saves any pending edits and validates the draft for publication.
  async function preparePublication(): Promise<{ cycleId: string; revision: number; validation: ScheduleValidation }> {
    if (!workspace) throw new Error('There are no draft changes to publish.');
    if (stale) throw new Error('The live schedule changed. Choose whether to keep your draft first.');
    const cycleId = workspace.cycle.id;
    const revision = await flushDraft();
    if (!revision) throw new Error('There are no draft changes to publish.');
    return { cycleId, revision, validation: await validateDraft(cycleId, revision) };
  }

  // Replaces the live schedule with the draft. The server checkpoints the live schedule first.
  async function publish(cycleId: string, revision: number, token: string) {
    await shared.mutate(() => publishDraft(cycleId, revision, token));
    reset();
  }

  function reconcile() {
    if (busy || !currentCycle) return;
    if (stale && dirty) { setMessage('The live schedule changed. Choose whether to keep your draft before reconciling.'); return; }
    const source = workspace && (dirty || !stale) ? workspace : createWorkspace(currentCycle);
    if (!['collecting', 'drafted', 'published'].includes(source.cycle.status)) { setMessage('Start collecting preferences on Cycles before changing meetings.'); return; }
    const result = reconcileSchedule(source);
    const notes = [...result.skipped.map((item) => `Not moved: ${item}`), ...result.warnings.map((item) => `Check: ${item}`)];
    if (!result.changes.length) {
      setMessage(['All meetings already match the club rules. Nothing was changed.', ...notes].join('\n'));
      return;
    }
    const apply = () => {
      if (latest.current.workspace !== workspace || latest.current.currentCycle?.id !== currentCycle.id) {
        setMessage('The schedule changed while confirmation was open. Reconcile again to review the current changes.');
        return;
      }
      if (selectedSlotId) closeSlot();
      setWorkspace({ ...source, cycle: result.cycle, assignments: result.assignments, generationProblems: [] });
      setValidation(null);
      setMessage([`Re-dated ${result.changes.length} meeting${result.changes.length === 1 ? '' : 's'} to the club rules in the draft. Kits and titles are unchanged. Check for conflicts before publishing.`, ...notes].join('\n'));
    };
    // Show every move before making it, so nothing is re-dated by surprise.
    const moves = result.changes.map((change) => {
      const slot = source.cycle.slots.find((item) => item.id === change.slotId);
      const club = source.base.clubs.find((item) => item.id === slot?.clubId)?.name ?? slot?.clubId ?? change.slotId;
      return `${club}: ${change.from} to ${change.to}`;
    });
    setPendingAction({
      description: [`Re-date ${moves.length} meeting${moves.length === 1 ? '' : 's'} to the club rules? Pickup and return dates move with them; kits and titles stay.`,
        ...moves, ...notes, 'Changes go into the draft; the published schedule is unchanged until you publish.'].join('\n'),
      confirmLabel: 'Re-date meetings', run: apply,
    });
  }

  function renderSelectedSlot() {
    if (!workspace || !selectedSlotId) return null;
    const { base, cycle, assignments } = workspace;
    const slot = cycle.slots.find((item) => item.id === selectedSlotId);
    if (!slot) return null;
    const selectedSlot = slot;
    const selected = assignments.find((item) => item.slotId === selectedSlotId);
    const allAssignments = [...base.assignments.filter((a) => a.cycleId !== cycle.id), ...assignments];
    const currentKit = base.kits.find((kit) => kit.id === selected?.kitId);
    const currentTitle = base.titles.find((title) => title.id === currentKit?.titleId);
    const pendingKit = base.kits.find((kit) => kit.id === kitId);
    const pendingTitle = base.titles.find((title) => title.id === pendingKit?.titleId);
    const selectionChanged = !!kitId && (!selected || kitId !== selected.kitId || meeting !== selected.meeting);
    const swapOptions = assignments.filter((item) => item.id !== selected?.id && !item.locked).map((item) => ({
      id: item.id, label: `${base.clubs.find((value) => value.id === item.clubId)?.name ?? 'Club'} · ${item.meeting}`,
      detail: base.titles.find((title) => title.id === base.kits.find((kit) => kit.id === item.kitId)?.titleId)?.name ?? 'Unavailable title', group: 'all',
    }));
    if (activePicker === 'title') return <ScheduleTitlePicker data={base} cycle={cycle} slot={slot} assignments={assignments} selected={selected}
      pendingKitId={kitId} meeting={meeting} stale={stale} onSelect={setKitId} onClose={() => setActivePicker(null)} />;
    if (activePicker === 'swap') return <SearchPickerPanel label="Swap with meeting" selectedId={swapId} groups={[{ value: 'all', label: 'All' }]}
      options={swapOptions} onSelect={setSwapId} onClose={() => setActivePicker(null)} closeLabel="Close picker" />;
    function setKit() {
      if (!pendingKit || !pendingTitle) { setMessage('Select an available title and kit first.'); return; }
      if (selected?.locked) { setMessage('Unlock this assignment before changing it.'); return; }
      if (!validDate(meeting) || !meeting.startsWith(`${selectedSlot.month}-`) || meeting <= cycle.deadline || (selectedSlot.meeting && meeting !== selectedSlot.meeting)) {
        setMessage('The meeting must be in the slot month, after the deadline, and match the configured meeting date.'); return;
      }
      const club = base.clubs.find((item) => item.id === selectedSlot.clubId);
      if (!club) { setMessage('The club for this slot is unavailable.'); return; }
      const previousMeeting = previousMeetingFor(cycle, selectedSlot, club, (slotId) => assignments.find((a) => a.slotId === slotId && a.cycleId === cycle.id)?.meeting);
      const pickupWindow = windowFor(base, club, meeting, previousMeeting);
      if (pickupWindow.ready <= cycle.deadline && !(selected && selected.meeting === meeting)) {
        setMessage(`The pickup date ${pickupWindow.ready} must be after the preference deadline.`); return;
      }
      const next: Assignment = { id: selected?.id ?? id(), cycleId: cycle.id, slotId: selectedSlot.id, clubId: selectedSlot.clubId,
        kitId, ...pickupWindow, locked: false };
      if (selected && selected.meeting === meeting) { next.ready = selected.ready; next.due = selected.due; }
      change([...assignments.filter((item) => item.slotId !== selectedSlot.id), next]);
    }
    const manualNow = manualDatesFor(workspace, selectedSlot.id);
    const moveChanged = !!slot.meeting && (moveDate !== slot.meeting || movePickup.trim() !== manualNow.pickup || moveReturn.trim() !== manualNow.return);
    const movePreview = moveChanged ? moveSlotDate(workspace, selectedSlot.id, moveDate, movePickup, moveReturn) : null;
    const requestMove = () => {
      const result = moveSlotDate(workspace, selectedSlot.id, moveDate, movePickup, moveReturn);
      if ('error' in result) { setMessage(result.error); return; }
      const apply = () => {
        setWorkspace({ ...workspace, cycle: result.cycle, assignments: result.assignments, generationProblems: [] });
        const manual = manualDatesFor({ base: workspace.base, cycle: result.cycle, assignments: result.assignments }, selectedSlot.id);
        setMeeting(moveDate); setInitialMeeting(moveDate); setMovePickup(manual.pickup); setMoveReturn(manual.return); setValidation(null); setMessage('');
      };
      if (result.problems.length) setPendingAction({ description: [...result.problems, 'Move this meeting anyway?'].join('\n'), confirmLabel: 'Move anyway', run: apply });
      else apply();
    };
    return <View style={{ gap: 14 }}>
      {stale && <Message>The live schedule changed. Close this editor and choose whether to keep your draft.</Message>}
      {message ? <Text>{message}</Text> : null}
      {selected ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <AssignmentCover title={currentTitle} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text>{currentTitle?.name ?? 'Unavailable title'}</Text>
          <Note>{currentKit ? `${currentKit.barcode} · ${currentKit.branch} · ${currentKit.status}` : 'Kit unavailable'}{selected.locked ? ' · Locked' : ''}</Note>
          <Note>{`Out ${formatDay(selected.ready)} to ${formatDay(selected.due)}`}</Note>
        </View>
        <Actions>
        {selected.locked ? <Action title="Unlock" disabled={busy} onPress={() => {
          const unlockIds = base.assignments.some((item) => item.id === selected.id && item.locked) && !workspace.unlockIds.includes(selected.id)
            ? [...workspace.unlockIds, selected.id] : workspace.unlockIds;
          change(assignments.map((item) => item.id === selected.id ? { ...item, locked: false } : item), unlockIds);
        }} /> : <Action title="Lock" description="Generating keeps a locked meeting as it is" disabled={busy || hasPending} onPress={() => {
          change(assignments.map((item) => item.id === selected.id ? { ...item, locked: true } : item));
          setKitId(selected.kitId); setMeeting(selected.meeting);
        }} />}
        <Action title="Clear" accessibilityLabel="Clear this book" disabled={busy || selected.locked} onPress={() => {
          const clear = () => { change(assignments.filter((item) => item.id !== selected.id)); setInitialMeeting(meeting); setKitId(''); setSwapId(''); };
          if (hasPending) setPendingAction({ description: 'Discard the unapplied selection and clear this assignment?', confirmLabel: 'Clear assignment', run: clear });
          else clear();
        }} />
        </Actions>
      </View> : <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <Note>No book chosen yet.</Note>
        <Action title="Remove meeting" disabled={busy || hasPending} onPress={() => toggleSlot(slot.clubId, slot.month)} />
      </View>}
      {selected && assignmentProblems(base, selected, allAssignments).map((problem) => <Message key={problem}>{problem}</Message>)}
      {selected && loanOverrun(base, selected) && <Message tone="warning">{loanOverrun(base, selected)}</Message>}
      <View style={{ gap: 5 }}><Label>Book and kit</Label>
        <Pressable accessibilityRole="button" accessibilityLabel="Choose a title and kit" disabled={busy || !!selected?.locked}
          onPress={() => openPicker('title')} style={({ pressed }) => [uiStyles.input, pressed && uiStyles.pressed, (busy || !!selected?.locked) && uiStyles.disabled]}>
          <Text>{pendingKit ? `${pendingTitle?.name ?? 'Unavailable title'} · ${pendingKit.barcode}` : 'Select a title and kit'}</Text>
        </Pressable>
      </View>
      {pendingKit && (!selected || pendingKit.id !== selected.kitId) && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <AssignmentCover title={pendingTitle} />
        <View style={{ flex: 1 }}><Label>Pending selection</Label><Text>{pendingTitle?.name ?? 'Unavailable title'} · {pendingKit.barcode}</Text></View>
      </View>}
      {selectionChanged && <Action title="Save selection" tone="primary" disabled={busy || !!selected?.locked} onPress={setKit} />}
      {!slot.meeting && <Field label="Meeting date (YYYY-MM-DD)" value={meeting} onChangeText={setMeeting} editable={!busy && !selected?.locked} />}
      {slot.meeting && <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <View style={dateField}><Field label="Meeting date" placeholder="YYYY-MM-DD" value={moveDate} onChangeText={(value) => { setMoveDate(value); setMovePickup(''); setMoveReturn(''); }} editable={!busy && !selected?.locked} /></View>
        <View style={dateField}><Field label="Pickup date" placeholder="Automatic" value={movePickup} onChangeText={setMovePickup} editable={!busy && !selected?.locked && !!selected} /></View>
        <View style={dateField}><Field label="Return date" placeholder="Automatic" value={moveReturn} onChangeText={setMoveReturn} editable={!busy && !selected?.locked && !!selected} /></View>
        </View>
        <Note>Enter dates as YYYY-MM-DD. Leave pickup and return blank to work them out from the meeting.</Note>
        {movePreview && !('error' in movePreview) && movePreview.assignments.find((item) => item.slotId === selectedSlot.id) && <Note>
          Pickup {movePreview.assignments.find((item) => item.slotId === selectedSlot.id)?.ready}, return {movePreview.assignments.find((item) => item.slotId === selectedSlot.id)?.due}
        </Note>}
        {movePreview && 'error' in movePreview && <Message>{movePreview.error}</Message>}
        {movePreview && !('error' in movePreview) && movePreview.problems.map((problem) => <Message key={problem} tone="warning">{problem}</Message>)}
        <Action title="Move meeting" tone="primary" disabled={busy || hasPending || !movePreview || 'error' in movePreview || !moveChanged} onPress={requestMove} />
      </View>}
      {selected && !selected.locked && <View style={{ gap: 8 }}>
        <Label>Swap with another meeting</Label>
        <Pressable accessibilityRole="button" accessibilityLabel="Swap with meeting" disabled={busy}
          onPress={() => openPicker('swap')} style={({ pressed }) => [uiStyles.input, pressed && uiStyles.pressed, busy && uiStyles.disabled]}>
          <Text>{swapOptions.find((option) => option.id === swapId)?.label ?? 'Select a meeting'}</Text>
        </Pressable>
        {pending.selection && <Note>Save or revert the title and date selection before swapping or locking.</Note>}
        {!pending.selection && pending.swap && <Note>Complete the swap or close the editor before locking.</Note>}
        <Action title="Swap books" disabled={busy || !swapId || pending.selection} onPress={() => {
          const other = assignments.find((item) => item.id === swapId);
          if (!other || other.locked) { setMessage('Choose another unlocked assignment.'); return; }
          change(assignments.map((item) => item.id === selected.id ? { ...item, kitId: other.kitId } : item.id === other.id ? { ...item, kitId: selected.kitId } : item));
          setKitId(other.kitId); setSwapId('');
        }} />
      </View>}
      <Note>Changes are saved to the draft automatically. Members see them after you publish.</Note>
    </View>;
  }

  return {
    workspace, proposalData, dirty, stale, busy, message, clubResult, validation, selectedSlotId, pendingAction, activePicker, hasPending, generationMode,
    draft, draftStatus, draftNotice, rebase, unsaved, hasDraft: dirty || !!draft,
    setGenerationMode,
    selectSlot, closeSlot, requestCloseSlot, requestDiscard, requestCycleChange, requestGenerate, requestGenerateClub, toggleSlot, validate, reconcile, renderSelectedSlot,
    preparePublication, publish, keepDraft, loadLatestDraft, keepMyDraft, retrySave,
    cancelValidation: () => setValidation(null),
    clearMessage: () => { setMessage(''); setClubResult(null); },
    confirmAction: () => { const action = pendingAction; setPendingAction(null); action?.run(); },
    confirmAlternative: () => { const action = pendingAction; setPendingAction(null); action?.alternative?.run(); },
    cancelAction: () => setPendingAction(null),
  };
}
