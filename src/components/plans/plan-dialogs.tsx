import React, { useState } from 'react';
import { Modal } from 'react-native';
import { formatDay } from '../../domain/assignment-issue';
import { monthsInRange, shiftMonth } from '../../domain/cycle-overview';
import { addDays, today, validDate } from '../../domain/dates';
import { id } from '../../domain/logic';
import type { Cycle, Data } from '../../domain/model';
import { nextMonths, planDates, ruleSlots, votingPlan } from '../../domain/plans';
import { createPlan, duplicatePlan, openVoting, savePlan } from '../../state/api';
import { useShared } from '../../state/shared';
import { DateField } from '../date-field';
import { DialogFrame } from '../dialog';
import { Message } from '../message';
import { MonthField } from '../month-field';
import { Segmented } from '../toolbar';
import { Action, Actions, Field, Label, Note } from '../ui';

const validMonth = (month: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

type DialogProps = { onDone: (message: string) => void; onClose: () => void };

// Makes one change, then closes with a message once it has been saved.
export function PlanDialog({ title, submit, danger = false, blocked, note, children, onSubmit, onDone, onClose }: DialogProps & {
  title: string; submit: string; danger?: boolean;
  // Why it can't be submitted yet, shown if someone tries.
  blocked?: string; note?: string; children?: React.ReactNode; onSubmit: () => Promise<string>;
}) {
  const shared = useShared();
  const [error, setError] = useState('');
  function run() {
    if (blocked) { setError(blocked); return; }
    setError('');
    onSubmit().then(onDone, (reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to save the change.'));
  }
  return <Modal transparent visible onRequestClose={() => { if (!shared.saving) onClose(); }} accessibilityLabel={title}>
    <DialogFrame scroll>
      <Label>{title}</Label>
      {children}
      {note ? <Note>{note}</Note> : null}
      {error ? <Message accessibilityRole="alert">{error}</Message> : null}
      <Actions>
        <Action tone={danger ? 'danger' : 'primary'} title={submit} disabled={shared.saving} onPress={run} />
        <Action title="Cancel" disabled={shared.saving} onPress={onClose} />
      </Actions>
    </DialogFrame>
  </Modal>;
}

function MonthRange({ start, onStart, end, onEnd }: { start: string; onStart: (value: string) => void; end: string; onEnd: (value: string) => void }) {
  const { saving } = useShared();
  return <>
    <MonthField label="First month" value={start} onChange={onStart} editable={!saving} />
    <MonthField label="Last month" value={end} onChange={onEnd} editable={!saving} />
  </>;
}

const rangeProblem = (start: string, end: string) => !validMonth(start) || !validMonth(end) ? 'Choose a first and last month.'
  : end < start ? 'The last month must not be before the first.' : '';
const nameProblem = (name: string) => name.trim() ? '' : 'Enter a plan name.';

export function NewPlanDialog({ data, onDone, onClose }: DialogProps & { data: Data }) {
  const shared = useShared();
  // Plans usually follow on from each other.
  const latest = [...data.cycles].sort((a, b) => b.endsOn.localeCompare(a.endsOn))[0];
  const thisMonth = today().slice(0, 7);
  const following = latest && latest.endsOn >= today() ? nextMonths(latest) : { startMonth: thisMonth, endMonth: shiftMonth(thisMonth, 11) };
  const [planId] = useState(id);
  const [name, setName] = useState('');
  const [start, setStart] = useState(following.startMonth);
  const [end, setEnd] = useState(following.endMonth);
  const badRange = rangeProblem(start, end);
  const slots = badRange ? [] : ruleSlots(planDates(start, end), data.clubs);
  return <PlanDialog title="New plan" submit="Create plan" blocked={nameProblem(name) || badRange} onDone={onDone} onClose={onClose}
    note={badRange ? undefined : `Adds ${plural(slots.length, 'meeting')} for ${plural(data.clubs.length, 'club')}, from each club's meeting rule. Members can't see the plan until you open voting on it or activate it.`}
    onSubmit={async () => {
      const plan = await shared.mutate(() => createPlan({ id: planId, name: name.trim(), ...planDates(start, end), slots }));
      return `${plan.name} created with ${plural(plan.slots.length, 'meeting')}.`;
    }}>
    <Field label="Plan name" value={name} onChangeText={setName} editable={!shared.saving} />
    <MonthRange start={start} onStart={setStart} end={end} onEnd={setEnd} />
  </PlanDialog>;
}

export function EditPlanDialog({ plan, onDone, onClose }: DialogProps & { plan: Cycle }) {
  const shared = useShared();
  const [name, setName] = useState(plan.name);
  const [start, setStart] = useState(plan.startsOn.slice(0, 7));
  const [end, setEnd] = useState(plan.endsOn.slice(0, 7));
  const badRange = rangeProblem(start, end);
  const months = new Set(badRange ? [] : monthsInRange(`${start}-01`, `${end}-01`));
  const outside = badRange ? 0 : plan.slots.filter((slot) => !months.has(slot.month)).length;
  const longer = !badRange && (start < plan.startsOn.slice(0, 7) || end > plan.endsOn.slice(0, 7));
  return <PlanDialog title={`Edit ${plan.name}`} submit="Save plan" onDone={onDone} onClose={onClose}
    blocked={nameProblem(name) || badRange || (outside ? `${plural(outside, 'meeting')} would fall outside these months. Move or remove ${outside === 1 ? 'it' : 'them'} on the Schedule page first.` : '')}
    note={longer ? 'Added months start without meetings. Add them on the Schedule page, or generate the schedule again.' : undefined}
    onSubmit={async () => {
      const saved = await shared.mutate(() => savePlan({ ...plan, name: name.trim(), ...planDates(start, end) }));
      return `${saved.name} saved.`;
    }}>
    <Field label="Plan name" value={name} onChangeText={setName} editable={!shared.saving} />
    <MonthRange start={start} onStart={setStart} end={end} onEnd={setEnd} />
  </PlanDialog>;
}

const modes = [{ value: 'same', title: 'Same dates' }, { value: 'new', title: 'New dates' }] as const;

export function DuplicatePlanDialog({ data, plan, onDone, onClose }: DialogProps & { data: Data; plan: Cycle }) {
  const shared = useShared();
  const [mode, setMode] = useState<'same' | 'new'>('same');
  const [name, setName] = useState(`Copy of ${plan.name}`);
  const [start, setStart] = useState(nextMonths(plan).startMonth);
  const [end, setEnd] = useState(nextMonths(plan).endMonth);
  const clubs = data.clubs.filter((club) => plan.slots.some((slot) => slot.clubId === club.id));
  return <PlanDialog title={`Duplicate ${plan.name}`} submit="Duplicate plan" onDone={onDone} onClose={onClose}
    blocked={nameProblem(name) || (mode === 'new' ? rangeProblem(start, end) : '')}
    onSubmit={async () => {
      const dates = planDates(start, end);
      const copy = await shared.mutate(() => duplicatePlan(plan.id, plan.revision, mode === 'same' ? { mode, name: name.trim() }
        : { mode, name: name.trim(), ...dates, slots: ruleSlots(dates, clubs).map(({ clubId, month }) => ({ clubId, month })) }));
      return `${copy.name} created. Later changes to either plan don't affect the other.`;
    }}>
    <Segmented label="Dates" options={modes} value={mode} onChange={setMode} disabled={shared.saving} />
    <Note>{mode === 'same' ? 'Copies every meeting, kit, vote and club ranking, so you can try out changes.'
      : "Copies votes and club rankings, and works out new meetings from each club's rule. Kits are left unassigned. Books each club has in this plan are marked as already read, so they aren't chosen again."}</Note>
    <Field label="Plan name" value={name} onChangeText={setName} editable={!shared.saving} />
    {mode === 'new' && <MonthRange start={start} onStart={setStart} end={end} onEnd={setEnd} />}
  </PlanDialog>;
}

// Opens voting on a plan, or changes its deadline when voting is already open.
export function VotingDialog({ data, plan, onDone, onClose }: DialogProps & { data: Data; plan: Cycle }) {
  const shared = useShared();
  const day = today();
  const [deadline, setDeadline] = useState(plan.deadline && plan.deadline >= day ? plan.deadline : addDays(day, 30));
  const current = votingPlan(data.cycles);
  const other = current && current.id !== plan.id ? current : undefined;
  const early = validDate(deadline) ? plan.slots.filter((slot) => slot.meeting ? slot.meeting <= deadline : slot.month < deadline.slice(0, 7)).length : 0;
  return <PlanDialog title={plan.votingOpen ? `Voting deadline for ${plan.name}` : `Open voting on ${plan.name}?`} submit={plan.votingOpen ? 'Save deadline' : 'Open voting'}
    onDone={onDone} onClose={onClose}
    blocked={!validDate(deadline) ? 'Choose a deadline.' : deadline < day ? 'The deadline must be today or later.' : ''}
    note={early ? `${plural(early, 'meeting')} in this plan ${early === 1 ? 'falls' : 'fall'} on or before this deadline.` : undefined}
    onSubmit={async () => {
      await shared.mutate(() => openVoting(plan.id, plan.revision, deadline, !!other));
      return `Members can vote on ${plan.name} until ${formatDay(deadline)}.${other ? ` Voting on ${other.name} is closed.` : ''}`;
    }}>
    {!plan.votingOpen && <Note>Members will see this plan in Preferences and can vote until the end of the deadline day.</Note>}
    {other && <Message tone="warning">{`Voting is open on ${other.name} now. It will close, because only one plan can be open at a time. Votes already made are kept.`}</Message>}
    <DateField label="Voting deadline" value={deadline} onChange={setDeadline} editable={!shared.saving} />
  </PlanDialog>;
}
