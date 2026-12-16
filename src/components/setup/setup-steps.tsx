import React from 'react';
import { View } from 'react-native';
import { formatDay } from '../../domain/assignment-issue';
import { branchNames, clubBranch, clubSummary, hasPlan, opensVoting, setupSlots, type SetupClub, type SetupPlan } from '../../domain/library-setup';
import { id } from '../../domain/logic';
import { meetingOccurrences, meetingWeekdays } from '../../domain/meeting-rule';
import { DateField } from '../date-field';
import { MonthField } from '../month-field';
import { Text } from '../text';
import { Segmented } from '../toolbar';
import { Action, Actions, Card, Field, IconButton, Input, Label, Note } from '../ui';
import type { StepProps } from './books-step';

const many = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const monthName = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function LibraryStep({ draft, change, disabled }: StepProps) {
  const { branches } = draft;
  return <>
    <Field label="What is your library service called?" value={draft.name} onChangeText={(name) => change({ name })} placeholder="Riverside Libraries" editable={!disabled} />
    <Label>Branches</Label>
    <Note>The places that keep your book kits. One is enough.</Note>
    {branches.map((branch, index) => <View key={index} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Input accessibilityLabel={`Branch ${index + 1}`} value={branch} placeholder={index ? 'Another branch' : 'Central'} maxLength={200} editable={!disabled} style={{ flex: 1 }}
        onChangeText={(value) => change({ branches: branches.map((item, position) => position === index ? value : item) })} />
      {branches.length > 1 && <IconButton icon="close" label={`Remove branch ${index + 1}`} disabled={disabled} onPress={() => change({ branches: branches.filter((_, position) => position !== index) })} />}
    </View>)}
    <Action title="Add another branch" disabled={disabled || branches.length >= 100} onPress={() => change({ branches: [...branches, ''] })} />
  </>;
}

export function ClubsStep({ draft, change, disabled }: StepProps) {
  const branches = branchNames(draft);
  const edit = (clubId: string, next: Partial<SetupClub>) => change({ clubs: draft.clubs.map((club) => club.id === clubId ? { ...club, ...next } : club) });
  function add() {
    const previous = draft.clubs.at(-1);
    change({ clubs: [...draft.clubs, { id: id(), name: '', size: '10', branch: previous?.branch ?? branches[0] ?? '',
      meetingWeekday: previous?.meetingWeekday ?? 2, meetingOccurrence: previous?.meetingOccurrence ?? 1 }] });
  }
  return <>
    <Note>Each club gets its own code to share with its members, who then add themselves. You can add more clubs later.</Note>
    {draft.clubs.map((club, index) => <Card key={club.id} soft>
      <Field label={`Club ${index + 1} name`} value={club.name} onChangeText={(name) => edit(club.id, { name })} placeholder="Tuesday Evening Readers" editable={!disabled} />
      <Field label="About how many people?" value={club.size} onChangeText={(size) => edit(club.id, { size })} editable={!disabled} />
      {branches.length > 1 && <>
        <Label>Branch</Label>
        <Actions>{branches.map((branch) => <Action key={branch} title={branch} selected={clubBranch(draft, club) === branch} disabled={disabled} onPress={() => edit(club.id, { branch })} />)}</Actions>
      </>}
      <Label>Meets each month on the</Label>
      <Actions>{meetingOccurrences.map((item) => <Action key={item.value} title={item.label} selected={club.meetingOccurrence === item.value} disabled={disabled} onPress={() => edit(club.id, { meetingOccurrence: item.value })} />)}</Actions>
      <Actions>{meetingWeekdays.map((item) => <Action key={item.value} title={item.label} selected={club.meetingWeekday === item.value} disabled={disabled} onPress={() => edit(club.id, { meetingWeekday: item.value })} />)}</Actions>
      <Action title="Remove club" accessibilityLabel={`Remove ${club.name || `club ${index + 1}`}`} tone="quiet" disabled={disabled} onPress={() => change({ clubs: draft.clubs.filter((item) => item.id !== club.id) })} />
    </Card>)}
    <Action title={draft.clubs.length ? 'Add another club' : 'Add a club'} disabled={disabled || draft.clubs.length >= 50} onPress={add} />
  </>;
}

const dateChoices = [{ value: 'now', title: 'Set dates now' }, { value: 'later', title: 'Later' }] as const;
const votingChoices = [{ value: 'now', title: 'Open voting now' }, { value: 'later', title: 'Open it later' }] as const;

export function PlanStep({ draft, change, disabled }: StepProps) {
  const { plan } = draft;
  const set = (next: Partial<SetupPlan>) => change({ plan: { ...plan, ...next } });
  if (!draft.clubs.length) return <Note>Dates and voting need a club. Go back to add one, or carry on: you can set this up later from Admin.</Note>;
  return <>
    <Note>Choose the months your clubs will meet. Members vote on the books, then you use their votes to decide who reads what, and when.</Note>
    <Actions><Segmented label="When to set dates" options={dateChoices} value={plan.wanted ? 'now' : 'later'} onChange={(value) => set({ wanted: value === 'now' })} disabled={disabled} /></Actions>
    {!plan.wanted ? <Note>You can create a plan from Admin whenever you’re ready.</Note> : <>
      <Field label="Name" value={plan.name} onChangeText={(name) => set({ name })} editable={!disabled} />
      <MonthField label="First month" value={plan.startMonth} onChange={(startMonth) => set({ startMonth })} editable={!disabled} />
      <MonthField label="Last month" value={plan.endMonth} onChange={(endMonth) => set({ endMonth })} editable={!disabled} />
      {!draft.books.length ? <Note>Voting needs at least one book. Go back to add some, or open voting later from Admin.</Note> : <>
        <Label>Voting</Label>
        <Actions><Segmented label="When to open voting" options={votingChoices} value={plan.openVoting ? 'now' : 'later'} onChange={(value) => set({ openVoting: value === 'now' })} disabled={disabled} /></Actions>
        {plan.openVoting && <>
          <DateField label="Members can vote until" value={plan.deadline} onChange={(deadline) => set({ deadline })} editable={!disabled} />
          <Note>Members can vote as soon as you send them their club’s code.</Note>
        </>}
      </>}
    </>}
  </>;
}

export function ReviewStep({ draft, disabled, onEdit }: StepProps & { onEdit: (step: number) => void }) {
  const { plan } = draft;
  const section = (title: string, step: number, lines: string[]) => <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
    <View style={{ flex: 1, gap: 2 }}><Label>{title}</Label>{lines.map((line) => <Text key={line}>{line}</Text>)}</View>
    <Actions><Action title="Edit" accessibilityLabel={`Edit ${title.toLowerCase()}`} disabled={disabled} onPress={() => onEdit(step)} /></Actions>
  </View>;
  return <>
    {section('Library', 0, [draft.name.trim(), branchNames(draft).join(', ')])}
    {section('Books', 1, [draft.books.length ? draft.books.map((book) => book.name).join(', ') : 'None yet. Add them later in Catalog.'])}
    {section('Clubs', 2, draft.clubs.length ? draft.clubs.map((club) => `${club.name.trim()} · ${clubSummary(draft, club)}`) : ['None yet. Add them later in Clubs.'])}
    {section('Dates and voting', 3, hasPlan(draft) ? [
      `${plan.name.trim()}: ${monthName(plan.startMonth)} to ${monthName(plan.endMonth)}, ${many(setupSlots(draft).length, 'meeting')}`,
      opensVoting(draft) ? `Voting opens now, until ${formatDay(plan.deadline)}` : 'Voting isn’t open yet',
    ] : ['Not set yet. Create a plan later in Admin.'])}
    <Note>Next you’ll get codes to share. Everything here can be changed later.</Note>
  </>;
}
