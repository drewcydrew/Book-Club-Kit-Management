import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Modal, View } from 'react-native';
import { Banner, Notice } from '../components/banner';
import { ArchivedCycles } from '../components/cycles/archived-cycles';
import { CycleClub, cycleProgress, CycleTable } from '../components/cycles/cycle-clubs';
import { ClubChoice, EditCycle, EditSlot, validMonth } from '../components/cycles/cycle-forms';
import { DateField } from '../components/date-field';
import { DialogFrame } from '../components/dialog';
import { MenuButton, OverflowMenu } from '../components/menu';
import { MonthField } from '../components/month-field';
import { useDraftNavigationGuard } from '../components/navigation-guard';
import { ScreenGate } from '../components/screen-gate';
import { Text } from '../components/text';
import { TextLink } from '../components/text-link';
import { SearchInput, StatusChip, Toolbar, ToolButton, type ChipTone } from '../components/toolbar';
import { Action, Actions, Field, Label, Note } from '../components/ui';
import { PanelSection, WorkspacePage, type PagePanel } from '../components/workspace-page';
import { formatDay, formatMonth } from '../domain/assignment-issue';
import { cadenceMonths } from '../domain/cadence';
import { lastDayOfMonth, monthsInRange, shiftMonth } from '../domain/cycle-overview';
import { today, validDate } from '../domain/dates';
import { id } from '../domain/logic';
import type { Cycle, CycleStatus } from '../domain/model';
import { archiveCycle, discardCycleSchedule, listCheckpoints, previewRestore, restoreCheckpoint, saveCycle } from '../state/api';
import { useShared } from '../state/shared';
import { useStore } from '../state/store';
import { makeStyles } from '../theme/make-styles';

export default function Cycles() {
  return <ScreenGate staffOnly><CyclesContent /></ScreenGate>;
}

type Panel = { kind: 'club'; id: string } | { kind: 'create' | 'edit' | 'slots' | 'archived' };

const statusChips: Record<CycleStatus, { text: string; tone: ChipTone }> = {
  open: { text: 'Voting not open', tone: 'neutral' }, collecting: { text: 'Collecting votes', tone: 'info' },
  drafted: { text: 'Schedule drafted', tone: 'warning' }, published: { text: 'Published', tone: 'success' },
};

function CyclesContent() {
  const styles = useStyles();
  const { data } = useStore();
  const shared = useShared();
  const person = data.people.find((p) => p.id === data.selectedPersonId);
  const [selectedId, setSelectedId] = useState(data.cycles[0]?.id ?? '');
  const [panel, setPanel] = useState<Panel | null>(null);
  // What to do once unsaved edits in the open panel are discarded.
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const [query, setQuery] = useState('');
  const [noVotesOnly, setNoVotesOnly] = useState(false);
  const [name, setName] = useState('');
  const [deadline, setDeadline] = useState(today());
  const [startMonth, setStartMonth] = useState(today().slice(0, 7));
  const [endMonth, setEndMonth] = useState(shiftMonth(today().slice(0, 7), 11));
  const [meeting, setMeeting] = useState('');
  const [slotMonth, setSlotMonth] = useState(today().slice(0, 7));
  const [clubId, setClubId] = useState(data.clubs[0]?.id ?? '');
  const [message, setMessage] = useState('');
  const [formError, setFormError] = useState('');
  const [archiving, setArchiving] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [removeSlotId, setRemoveSlotId] = useState('');
  // The checkpoint taken when a schedule was cleared, so the clear can be undone.
  const [undo, setUndo] = useState<{ cycleId: string; checkpointId: string } | null>(null);
  const [editingSlotId, setEditingSlotId] = useState('');
  const [editCycleDirty, setEditCycleDirty] = useState(false);
  const [editSlotDirty, setEditSlotDirty] = useState(false);
  const [createBaseline, setCreateBaseline] = useState({ deadline, startMonth, endMonth });
  const [slotBaseline, setSlotBaseline] = useState({ slotMonth, clubId });
  const dirty = !!name || deadline !== createBaseline.deadline || startMonth !== createBaseline.startMonth ||
    endMonth !== createBaseline.endMonth || !!meeting || slotMonth !== slotBaseline.slotMonth || clubId !== slotBaseline.clubId ||
    editCycleDirty || editSlotDirty;
  const navigationConfirmation = useDraftNavigationGuard(dirty, shared.saving);
  const cycle = data.cycles.find((c) => c.id === selectedId) ?? data.cycles[0];
  const editable = cycle?.status === 'open' || cycle?.status === 'collecting';
  const cycleAssignments = data.assignments.filter((assignment) => assignment.cycleId === cycle?.id);
  const lockedCount = cycleAssignments.filter((assignment) => assignment.locked).length;
  const heldKits = cycleAssignments
    .map((assignment) => data.kits.find((kit) => kit.id === assignment.kitId))
    .filter((kit) => kit?.status === 'out' || kit?.status === 'reserved');
  const progress = useMemo(() => cycle ? cycleProgress(data, cycle) : [], [data, cycle]);
  const noVotes = progress.filter((row) => row.ranking === 'No votes').length;
  const rows = progress.filter((row) => (!noVotesOnly || row.ranking === 'No votes') && row.club.name.toLowerCase().includes(query.trim().toLowerCase()));
  const archivedCycles = data.archivedCycles ?? [];

  // Runs `next` now, or after asking when the open panel has unsaved edits.
  function leave(next: () => void) {
    if (shared.saving) return;
    if (dirty) setLeaving(() => next);
    else next();
  }
  function discardEdits() {
    setName(''); setDeadline(createBaseline.deadline); setStartMonth(createBaseline.startMonth); setEndMonth(createBaseline.endMonth);
    setMeeting(''); setSlotMonth(slotBaseline.slotMonth); setClubId(slotBaseline.clubId); setEditingSlotId('');
    const next = leaving;
    setLeaving(null); next?.();
  }
  const show = (next: Panel | null) => leave(() => { setPanel(next); setFormError(''); setEditingSlotId(''); setRemoveSlotId(''); });
  const selectCycle = (cycleId: string) => leave(() => { setSelectedId(cycleId); setPanel(null); setMessage(''); setFormError(''); setEditingSlotId(''); setRemoveSlotId(''); });

  async function persist(value: Cycle, success: string): Promise<Cycle | undefined> {
    setFormError('');
    try {
      const saved = await shared.mutate(() => saveCycle(value));
      setMessage(success);
      return saved;
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Unable to save cycle.');
    }
  }

  function create() {
    if (!name.trim() || !validDate(deadline) || !validMonth(startMonth) || !validMonth(endMonth) || endMonth < startMonth) {
      setFormError('Enter a cycle name and select a valid deadline, first month and last month.');
      return;
    }
    const newCycle = {
      id: id(), name: name.trim(), deadline, startsOn: `${startMonth}-01`, endsOn: lastDayOfMonth(endMonth),
      status: 'open' as const, slots: [], finalized: {},
    };
    setFormError('');
    void shared.mutate(() => saveCycle(newCycle)).then((created) => {
      setSelectedId(created.id); setName(''); setCreateBaseline({ deadline, startMonth, endMonth }); setPanel(null);
      setMessage('Shared cycle created. Open member voting when you are ready.');
    }).catch((error: unknown) => setFormError(error instanceof Error ? error.message : 'Unable to create cycle.'));
  }

  function addSlot() {
    if (!cycle || !editable) return;
    if (!validMonth(slotMonth) || !data.clubs.some((c) => c.id === clubId)) { setFormError('Select a club and a valid month.'); return; }
    if (!monthsInRange(cycle.startsOn, cycle.endsOn).includes(slotMonth)) { setFormError('That month is outside the cycle range.'); return; }
    if (cycle.slots.some((slot) => slot.clubId === clubId && slot.month === slotMonth)) { setFormError('This club already has a kit slot for that month.'); return; }
    if (meeting && (!validDate(meeting) || !meeting.startsWith(`${slotMonth}-`) || meeting <= cycle.deadline)) {
      setFormError('Meeting date must be a valid date in the selected month and after the preference deadline.');
      return;
    }
    void persist({ ...cycle, slots: [...cycle.slots, { id: id(), clubId, month: slotMonth, meeting: meeting || null }] }, 'Kit slot added.')
      .then((saved) => { if (saved) { setMeeting(''); setSlotBaseline({ slotMonth, clubId }); } });
  }

  function fillMonths() {
    if (!cycle || !editable) return;
    const added = data.clubs.flatMap((club) => cadenceMonths(cycle, club)
      .filter((month) => !cycle.slots.some((slot) => slot.clubId === club.id && slot.month === month))
      .map((month) => ({ id: id(), clubId: club.id, month, meeting: null })));
    if (added.length === 0) { setMessage('Every club already has a slot for each cadence month.'); return; }
    void persist({ ...cycle, slots: [...cycle.slots, ...added] }, `Added ${added.length} kit slots.`);
  }

  function undoClear() {
    if (!undo) return;
    void (async () => {
      const preview = await previewRestore(undo.checkpointId);
      await shared.mutate(() => restoreCheckpoint(undo.checkpointId, preview.token));
      setUndo(null);
      setMessage(`The cleared schedule is in the draft${preview.dropped.length ? `, except ${preview.dropped.length} item${preview.dropped.length === 1 ? '' : 's'} that no longer fit` : ''}. Review and publish it from Edit schedule.`);
    })().catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Unable to restore the schedule.'));
  }

  const onClose = () => show(null);
  const openSchedule = () => { if (cycle) leave(() => router.navigate({ pathname: '/schedule', params: { cycle: cycle.id } })); };
  const error = formError ? <Text accessibilityRole="alert" style={styles.error}>{formError}</Text> : null;
  const openClub = panel?.kind === 'club' ? data.clubs.find((club) => club.id === panel.id) : undefined;

  const slotsContent = cycle && <>
    <Note>Each slot is one club&apos;s meeting in a month. Generating the schedule can move manual dates to match a club&apos;s cadence.</Note>
    <Action title="Fill club cadence months" disabled={shared.saving} onPress={fillMonths} />
    <PanelSection title="Add a slot">
      <ClubChoice label="Club" clubs={data.clubs} clubId={clubId} disabled={shared.saving} onChange={setClubId} />
      <MonthField label="Month" value={slotMonth} onChange={setSlotMonth} editable={!shared.saving} />
      <DateField label="Meeting date, optional" value={meeting} onChange={setMeeting} editable={!shared.saving} optional initialDate={`${slotMonth}-01`} />
      {error}
      <Action title="Add kit slot" disabled={shared.saving} onPress={addSlot} />
    </PanelSection>
    {cycle.slots.length === 0 && <Note>No kit slots yet.</Note>}
    {monthsInRange(cycle.startsOn, cycle.endsOn).map((month) => {
      const slots = cycle.slots.filter((slot) => slot.month === month);
      if (!slots.length) return null;
      return <PanelSection key={month} title={`${formatMonth(month)} (${slots.length})`}>
        <View>{slots.map((slot) => {
          const assignment = cycleAssignments.find((item) => item.slotId === slot.id);
          const club = data.clubs.find((item) => item.id === slot.clubId)?.name ?? 'Unavailable club';
          return <View key={slot.id} style={styles.slot}>
            <View style={styles.slotRow}>
              <View style={styles.slotText}>
                <Text numberOfLines={1} style={styles.slotName}>{club}</Text>
                <Text style={styles.detail}>{slot.meeting ?? 'No date'}</Text>
              </View>
              {!assignment && <OverflowMenu label={`Actions for ${club} in ${formatMonth(month)}`} disabled={shared.saving} items={[
                { title: 'Edit slot', icon: 'edit', onPress: () => leave(() => { setRemoveSlotId(''); setEditingSlotId(slot.id); }) },
                { title: 'Remove slot', icon: 'trash', danger: true, onPress: () => setRemoveSlotId(slot.id) },
              ]} />}
            </View>
            {assignment ? <TextLink href={{ pathname: '/schedule', params: { cycle: cycle.id } }}>Assigned · change in the schedule editor →</TextLink>
              : removeSlotId === slot.id ? <Actions>
                <Action tone="danger" title="Confirm remove slot" accessibilityLabel={`Confirm removing the slot for ${club} in ${formatMonth(month)}`} disabled={shared.saving} onPress={() => {
                  void persist({ ...cycle, slots: cycle.slots.filter((item) => item.id !== slot.id) }, 'Kit slot removed.').then((saved) => {
                    setRemoveSlotId(''); if (saved && editingSlotId === slot.id) setEditingSlotId('');
                  });
                }} />
                <Action title="Keep slot" disabled={shared.saving} onPress={() => setRemoveSlotId('')} />
              </Actions> : null}
            {editingSlotId === slot.id && !assignment && <EditSlot key={`${cycle.id}:${slot.id}`} data={data} cycle={cycle} slot={slot} saving={shared.saving}
              onDirtyChange={setEditSlotDirty}
              onCancel={() => setEditingSlotId('')} onSave={(value) => persist(value, 'Kit slot updated.').then((saved) => { if (saved) setEditingSlotId(''); })} />}
          </View>;
        })}</View>
      </PanelSection>;
    })}
  </>;

  const pagePanel: PagePanel | null = panel?.kind === 'create' ? { key: 'create', title: 'Create a cycle', onClose,
    content: <>
      <Field label="Cycle name" value={name} onChangeText={setName} />
      <MonthField label="First month" value={startMonth} onChange={setStartMonth} editable={!shared.saving} />
      <MonthField label="Last month" value={endMonth} onChange={setEndMonth} editable={!shared.saving} />
      <DateField label="Preference deadline" value={deadline} onChange={setDeadline} editable={!shared.saving} />
      <Note>Members can vote up to and including the deadline.</Note>
      {error}
    </>,
    footer: <Action tone="primary" title="Create shared cycle" disabled={shared.saving} onPress={create} />,
  } : panel?.kind === 'archived' ? { key: 'archived', title: 'Archived cycles', onClose,
    content: <ArchivedCycles cycles={archivedCycles} admin={person?.role === 'admin'} saving={shared.saving} onMessage={setMessage} onRestored={setSelectedId} />,
  } : !cycle ? null : openClub ? { key: `club:${openClub.id}`, title: openClub.name, onClose, content: <CycleClub data={data} cycle={cycle} club={openClub} /> }
    : panel?.kind === 'edit' && editable ? { key: `edit:${cycle.id}`, title: 'Edit cycle', onClose,
      content: <EditCycle key={cycle.id} cycle={cycle} saving={shared.saving} onDirtyChange={setEditCycleDirty} onSave={(value) => persist(value, 'Shared cycle saved.')} /> }
      : panel?.kind === 'slots' && editable ? { key: 'slots', title: 'Kit slots', onClose, content: slotsContent } : null;

  const assigned = progress.reduce((total, row) => total + row.assigned, 0);
  const meetings = progress.reduce((total, row) => total + row.meetings, 0);
  const closed = cycle?.status === 'collecting' && today() > cycle.deadline;

  return <WorkspacePage title="Cycles" scroll={false} panel={pagePanel}
    context={cycle && <>
      <MenuButton title={cycle.name} label="Cycle" disabled={shared.saving} items={data.cycles.map((item) => ({ title: item.name, detail: statusChips[item.status].text, selected: item.id === cycle.id, onPress: () => selectCycle(item.id) }))} />
      <StatusChip tone={closed ? 'warning' : statusChips[cycle.status].tone}>{closed ? 'Voting closed' : statusChips[cycle.status].text}</StatusChip>
    </>}
    actions={<>
      {!cycle ? <Action tone="primary" title="Create cycle" onPress={() => show({ kind: 'create' })} />
        : cycle.status === 'open' ? <Action tone="primary" title="Open member voting" disabled={shared.saving} onPress={() => leave(() => { void persist({ ...cycle, status: 'collecting' }, 'Voting opened.'); })} />
          : <Action tone="primary" title="Edit schedule" onPress={openSchedule} />}
      <OverflowMenu label="Cycle actions" disabled={shared.saving} items={[
        ...(cycle ? [{ title: 'Create cycle', icon: 'plus' as const, onPress: () => show({ kind: 'create' }) }] : []),
        ...(editable ? [{ title: 'Edit cycle', icon: 'edit' as const, detail: 'Name, months and deadline', onPress: () => show({ kind: 'edit' }) }] : []),
        ...(archivedCycles.length ? [{ title: 'Archived cycles', icon: 'history' as const, detail: `${archivedCycles.length} archived`, onPress: () => show({ kind: 'archived' }) }] : []),
        ...(cycle && cycleAssignments.length ? [{ title: 'Clear schedule', danger: true, onPress: () => leave(() => { setMessage(''); setDiscarding(true); }) }] : []),
        ...(cycle ? [{ title: 'Archive cycle', danger: true, onPress: () => leave(() => setArchiving(true)) }] : []),
      ]} />
    </>}
    toolbar={cycle && <Toolbar>
      <SearchInput label="Find a club" placeholder="Find a club" value={query} onChangeText={setQuery} />
      {(noVotes > 0 || noVotesOnly) && <ToolButton title="No votes" count={noVotes} active={noVotesOnly} onPress={() => setNoVotesOnly(!noVotesOnly)} />}
      {editable && <ToolButton title="Kit slots" count={cycle.slots.length} open={panel?.kind === 'slots'} onPress={() => show(panel?.kind === 'slots' ? null : { kind: 'slots' })} />}
    </Toolbar>}
    banner={<>
      {closed && <Banner actions={<Action title="Edit deadline" onPress={() => show({ kind: 'edit' })} />}>Voting is closed because the deadline has passed. Change the deadline, and any meeting dates before it, to reopen voting.</Banner>}
      {cycle?.status === 'published' && cycle.slots.length === 0 && <Banner>This cycle is published but has no meetings. Add them in the schedule editor.</Banner>}
      {cycle && undo?.cycleId === cycle.id && <Banner actions={<Action title="Undo: load the cleared schedule into a draft" disabled={shared.saving} onPress={undoClear} />}>The schedule was cleared.</Banner>}
      {message ? <Notice onDismiss={() => setMessage('')}>{message}</Notice> : null}
      {cycle && <Text numberOfLines={2} style={styles.detail}>{[
        `${formatMonth(cycle.startsOn.slice(0, 7))} to ${formatMonth(cycle.endsOn.slice(0, 7))}`, `Preferences close ${formatDay(cycle.deadline)}`,
        `${progress.length - noVotes} of ${progress.length} clubs have votes`, meetings ? `${assigned} of ${meetings} meetings have a kit` : 'No meetings yet',
      ].join(' · ')}</Text>}
    </>}>
    {navigationConfirmation}
    {cycle ? <CycleTable rows={rows} selectedId={openClub?.id ?? null} onSelect={(clubIdToShow) => show({ kind: 'club', id: clubIdToShow })} empty={progress.length ? 'No clubs match.' : 'No clubs yet.'} />
      : <Note>No shared cycles yet. Create one here or run the explicit server demo seed.</Note>}

    <Modal transparent visible={!!leaving} onRequestClose={() => setLeaving(null)} accessibilityLabel="Discard unsaved changes"><DialogFrame>
      <Label>Discard unsaved changes?</Label><Note>Your changes have not been saved.</Note>
      <Actions><Action tone="danger" title="Discard changes" onPress={discardEdits} /><Action title="Keep editing" onPress={() => setLeaving(null)} /></Actions>
    </DialogFrame></Modal>
    {cycle && <Modal transparent visible={discarding} onRequestClose={() => setDiscarding(false)} accessibilityLabel="Clear schedule"><DialogFrame>
      <Label>{`Clear the live schedule for ${cycle.name}?`}</Label>
      <Note>{`This removes ${cycleAssignments.length} assignments (${lockedCount} locked)` +
        `${cycle.status === 'published' ? ', members stop seeing the schedule,' : ''} and the cycle returns to collecting. Meetings, ballots and finalized rankings are kept.`}</Note>
      <Note>A checkpoint is saved first, so you can undo this straight afterwards. To change only some assignments, use Edit schedule instead.</Note>
      {heldKits.length > 0 && <Note>Warning: {heldKits.length} kit{heldKits.length === 1 ? ' is' : 's are'} picked up or reserved under these assignments ({heldKits.map((kit) => kit?.barcode).join(', ')}). {heldKits.length === 1 ? 'It' : 'They'} will have no published assignment until rescheduled.</Note>}
      <Actions>
        <Action tone="danger" title="Confirm clear schedule" disabled={shared.saving} onPress={() => {
          void shared.mutate(() => discardCycleSchedule(cycle.id, cycle.revision)).then(async () => {
            const point = (await listCheckpoints(cycle.id).catch(() => [])).find((item) => item.reason === 'before_discard');
            setUndo(point ? { cycleId: cycle.id, checkpointId: point.id } : null);
            setMessage(point ? 'Schedule cleared. Use Undo to bring it back into a draft.' : 'Schedule cleared.');
          }).catch((reason: unknown) => setMessage(reason instanceof Error ? reason.message : 'Unable to clear the schedule.')).finally(() => setDiscarding(false));
        }} />
        <Action title="Cancel" disabled={shared.saving} onPress={() => setDiscarding(false)} />
      </Actions>
    </DialogFrame></Modal>}
    {cycle && <Modal transparent visible={archiving} onRequestClose={() => setArchiving(false)} accessibilityLabel="Archive cycle"><DialogFrame>
      <Label>{`Archive ${cycle.name}?`}</Label>
      <Note>{'It disappears from cycle lists, member schedules and kit-availability checks, so other cycles can book its kits. ' +
        'Its meetings, assignments, ballots and rankings are kept, and a checkpoint is saved. Restore it at any time from Archived cycles.'}</Note>
      {heldKits.some((kit) => kit?.status === 'out') && <Note>A kit is picked up under this cycle. Record its return first; archiving is refused while a loan is out.</Note>}
      <Actions>
        <Action tone="danger" title="Confirm archive cycle" disabled={shared.saving} onPress={() => {
          void shared.mutate(() => archiveCycle(cycle.id, cycle.revision)).then(() => {
            setSelectedId(''); setPanel(null); setMessage(`${cycle.name} archived. Restore it from Archived cycles at any time.`);
          }).catch((reason: unknown) => setMessage(reason instanceof Error ? reason.message : 'Unable to archive the cycle.')).finally(() => setArchiving(false));
        }} />
        <Action title="Cancel" disabled={shared.saving} onPress={() => setArchiving(false)} />
      </Actions>
    </DialogFrame></Modal>}
  </WorkspacePage>;
}

const useStyles = makeStyles((colors) => ({
  error: { color: colors.dangerText, fontWeight: '600' },
  detail: { fontSize: 13, lineHeight: 18, color: colors.muted },
  slot: { gap: 6, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: colors.border },
  slotRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  slotText: { flex: 1, minWidth: 0 },
  slotName: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
}));
