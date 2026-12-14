import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { formatMonth } from '../../domain/assignment-issue';
import { today } from '../../domain/dates';
import type { Cycle, Data } from '../../domain/model';
import { planBadges, sortPlans } from '../../domain/plans';
import { archiveCycle, closeVoting, deleteCycle, discardCycleSchedule, listCheckpoints, previewRestore, restoreCheckpoint } from '../../state/api';
import { useShared } from '../../state/shared';
import { makeStyles } from '../../theme/make-styles';
import { Banner, Notice } from '../banner';
import { OverflowMenu, type MenuItem } from '../menu';
import { Text } from '../text';
import { StatusChip } from '../toolbar';
import { Action, Actions, Card, Label, Note } from '../ui';
import { ActivatePlanDialog } from './activate-plan';
import { ArchivedPlans } from './archived-plans';
import { DuplicatePlanDialog, EditPlanDialog, NewPlanDialog, PlanDialog, VotingDialog } from './plan-dialogs';

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

// Counts for a plan's row. Meetings come from its draft where there is one.
function planCounts(data: Data, plan: Cycle) {
  const assignments = data.assignments.filter((assignment) => assignment.cycleId === plan.id);
  const draft = data.planDrafts?.find((item) => item.cycleId === plan.id);
  const ballots = data.ballots.filter((ballot) => ballot.cycleId === plan.id && Object.keys(ballot.marks).length > 0);
  return {
    assignments: assignments.length, locked: assignments.filter((assignment) => assignment.locked).length, hasDraft: !!draft,
    meetings: draft?.meetings ?? plan.slots.length, assigned: draft?.assigned ?? assignments.length, ballots: ballots.length,
  };
}

type PlanAction = 'edit' | 'duplicate' | 'voting' | 'closeVoting' | 'activate' | 'clear' | 'archive' | 'delete';
type Undo = { name: string; checkpointId: string };

// Every plan and what can be done with it. Staff and administrators have the same actions,
// except deleting an archived plan for good, which is for administrators.
export function PlansSection({ data, admin }: { data: Data; admin: boolean }) {
  const styles = useStyles();
  const shared = useShared();
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<{ action: PlanAction; planId: string } | null>(null);
  const [message, setMessage] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  // The checkpoint taken when a schedule was cleared, so the clear can be undone.
  const [undo, setUndo] = useState<Undo | null>(null);
  const plans = sortPlans(data.cycles);
  const archived = data.archivedCycles ?? [];
  const onClose = () => { setOpen(null); setCreating(false); };
  const onDone = (text: string) => { onClose(); setMessage(text); };

  function undoClear() {
    if (!undo) return;
    void (async () => {
      const preview = await previewRestore(undo.checkpointId);
      await shared.mutate(() => restoreCheckpoint(undo.checkpointId, preview.token));
      setUndo(null);
      setMessage(`The cleared schedule is back as draft changes in ${undo.name}${preview.dropped.length ? `, except ${plural(preview.dropped.length, 'item')} that no longer fit` : ''}.`);
    })().catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Unable to restore the schedule.'));
  }

  function menuItems(plan: Cycle): MenuItem[] {
    const { assignments, hasDraft } = planCounts(data, plan);
    const run = (action: PlanAction) => () => { setMessage(''); setOpen({ action, planId: plan.id }); };
    const inUse = plan.active ? 'Activate another plan first' : plan.votingOpen ? 'Close voting first' : undefined;
    return [
      { title: 'Duplicate', icon: 'plus', detail: 'With the same or new dates', onPress: run('duplicate') },
      { title: 'Edit name and months', icon: 'edit', onPress: run('edit') },
      ...(plan.votingOpen
        ? [{ title: 'Change voting deadline', icon: 'schedule' as const, onPress: run('voting') }, { title: 'Close voting', icon: 'close' as const, onPress: run('closeVoting') }]
        : [{ title: 'Open voting', icon: 'preferences' as const, detail: 'Members vote in Preferences', onPress: run('voting') }]),
      ...(plan.active ? [] : [{ title: 'Activate', icon: 'check' as const, detail: 'Members see it in Schedule', onPress: run('activate') }]),
      ...(!plan.active && (assignments > 0 || hasDraft) ? [{ title: 'Clear schedule', danger: true, detail: 'Keeps meetings and votes', onPress: run('clear') }] : []),
      { title: 'Archive', danger: true, detail: inUse ?? 'Can be restored later', disabled: !!inUse, onPress: run('archive') },
      ...(plan.wasActive ? [] : [{ title: 'Delete', icon: 'trash' as const, danger: true, detail: inUse, disabled: !!inUse, onPress: run('delete') }]),
    ];
  }

  const plan = open ? data.cycles.find((item) => item.id === open.planId) : undefined;
  return <Card>
    <View style={styles.heading}>
      <Label>Plans</Label>
      <Action tone="primary" title="New plan" disabled={shared.saving} onPress={() => { setMessage(''); setCreating(true); }} />
    </View>
    <Note>A plan holds the meetings, votes and kits for a set of months. Members see the active plan in Schedule, and the plan open for voting in Preferences. Other plans are only for staff, and plans can overlap.</Note>
    {message ? <Notice onDismiss={() => setMessage('')}>{message}</Notice> : null}
    {undo && <Banner actions={<Action title="Undo: put it back as a draft" disabled={shared.saving} onPress={undoClear} />}>{`The schedule for ${undo.name} was cleared.`}</Banner>}
    {plans.length === 0 && <Note>No plans yet. Create one to start scheduling.</Note>}
    <View>{plans.map((item) => <PlanRow key={item.id} data={data} plan={item} disabled={shared.saving} items={menuItems(item)} />)}</View>
    {archived.length > 0 && <>
      <Actions><Action tone="quiet" title={showArchived ? 'Hide archived plans' : `Show archived plans (${archived.length})`} expanded={showArchived} onPress={() => setShowArchived(!showArchived)} /></Actions>
      {showArchived && <ArchivedPlans plans={archived} admin={admin} saving={shared.saving} onMessage={setMessage} />}
    </>}
    {creating && <NewPlanDialog data={data} onDone={onDone} onClose={onClose} />}
    {plan && open && <ActionDialog key={`${open.action}:${plan.id}`} action={open.action} data={data} plan={plan} onUndo={setUndo} onDone={onDone} onClose={onClose} />}
  </Card>;
}

function PlanRow({ data, plan, disabled, items }: { data: Data; plan: Cycle; disabled: boolean; items: MenuItem[] }) {
  const styles = useStyles();
  const counts = planCounts(data, plan);
  return <View style={styles.row}>
    <View style={styles.text}>
      <View style={styles.title}>
        <Text style={styles.name}>{plan.name}</Text>
        {planBadges(plan, today()).map((badge) => <StatusChip key={badge.text} tone={badge.tone}>{badge.text}</StatusChip>)}
      </View>
      <Text style={styles.detail}>{[
        `${formatMonth(plan.startsOn.slice(0, 7))} to ${formatMonth(plan.endsOn.slice(0, 7))}`,
        counts.meetings ? `${counts.assigned} of ${counts.meetings} meetings have a kit` : 'No meetings',
        counts.ballots ? plural(counts.ballots, 'ballot') : 'No votes', ...(counts.hasDraft ? ['Draft changes'] : []),
      ].join(' · ')}</Text>
    </View>
    <View style={styles.actions}>
      <Action title="Open schedule" accessibilityLabel={`Open the schedule for ${plan.name}`} onPress={() => router.navigate({ pathname: '/schedule', params: { plan: plan.id } })} />
      <OverflowMenu label={`Actions for ${plan.name}`} disabled={disabled} items={items} />
    </View>
  </View>;
}

function ActionDialog({ action, data, plan, onUndo, onDone, onClose }: {
  action: PlanAction; data: Data; plan: Cycle; onUndo: (undo: Undo | null) => void; onDone: (message: string) => void; onClose: () => void;
}) {
  const { mutate } = useShared();
  // Kept from when the dialog opened, so the numbers don't change while the plan is being removed.
  const [{ assignments, locked, meetings, ballots, hasDraft }] = useState(() => planCounts(data, plan));
  const dialog = { onDone, onClose };
  switch (action) {
    case 'edit': return <EditPlanDialog plan={plan} {...dialog} />;
    case 'duplicate': return <DuplicatePlanDialog data={data} plan={plan} {...dialog} />;
    case 'voting': return <VotingDialog data={data} plan={plan} {...dialog} />;
    case 'activate': return <ActivatePlanDialog data={data} plan={plan} onActivated={onDone} onClose={onClose} />;
    case 'closeVoting': return <PlanDialog title={`Close voting on ${plan.name}?`} submit="Close voting" {...dialog}
      note="Members will no longer see this plan in Preferences or be able to change their choices. Votes already made are kept, and you can open voting again."
      onSubmit={async () => { await mutate(() => closeVoting(plan.id, plan.revision)); return `Voting on ${plan.name} is closed.`; }} />;
    case 'clear': return <PlanDialog title={`Clear the schedule for ${plan.name}?`} submit="Clear schedule" danger {...dialog}
      note={`This removes ${plural(assignments, 'assignment')} (${locked} locked)${hasDraft ? ' and all draft changes' : ''}. Meetings, votes and club rankings are kept. ` +
        (assignments ? `A checkpoint is saved first, so you can undo this straight afterwards.${hasDraft ? ' Draft changes can’t be brought back.' : ''}` : 'This can’t be undone.')}
      onSubmit={async () => {
        await mutate(() => discardCycleSchedule(plan.id, plan.revision));
        const point = assignments ? (await listCheckpoints(plan.id).catch(() => [])).find((item) => item.reason === 'before_discard') : undefined;
        onUndo(point ? { name: plan.name, checkpointId: point.id } : null);
        return point ? '' : `The schedule for ${plan.name} was cleared.`;
      }} />;
    case 'archive': return <PlanDialog title={`Archive ${plan.name}?`} submit="Archive plan" danger {...dialog}
      note="It moves to Archived plans with its meetings, kits, votes and rankings. You can restore it at any time."
      onSubmit={async () => { await mutate(() => archiveCycle(plan.id, plan.revision)); return `${plan.name} archived.`; }} />;
    case 'delete': return <PlanDialog title={`Delete ${plan.name}?`} submit="Delete plan" danger {...dialog}
      note={`This removes ${plural(meetings, 'meeting')}, ${plural(assignments, 'assignment')}${hasDraft ? ', all draft changes' : ''} and ${plural(ballots, 'ballot')} for everyone. It can’t be undone. To keep the plan, archive it instead.`}
      onSubmit={async () => { await mutate(() => deleteCycle(plan.id, plan.revision)); return `${plan.name} deleted.`; }} />;
  }
}

const useStyles = makeStyles((colors) => ({
  heading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border },
  text: { flexGrow: 1, flexShrink: 1, flexBasis: 260, gap: 4 },
  title: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  name: { fontWeight: '600', fontSize: 15, lineHeight: 21, flexShrink: 1 },
  detail: { fontSize: 13, lineHeight: 18, color: colors.muted },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
}));
