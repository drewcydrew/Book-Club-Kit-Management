import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { lastDayOfMonth, monthsInRange } from '../../domain/cycle-overview';
import { validDate } from '../../domain/dates';
import type { Club, Cycle, Data, Slot } from '../../domain/model';
import { DateField } from '../date-field';
import { MonthField } from '../month-field';
import { SearchPicker } from '../search-picker';
import { Text } from '../text';
import { Action, Actions, Field, Label, Note } from '../ui';

export function validMonth(month: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

export function ClubChoice({ label, clubs, clubId, disabled, onChange }: { label: string; clubs: readonly Club[]; clubId: string; disabled: boolean; onChange: (clubId: string) => void }) {
  return <View style={{ gap: 6 }}>
    <Label>{label}</Label>
    <SearchPicker label={label} options={clubs.map((club) => ({ id: club.id, label: club.name, detail: club.branch, group: 'all' }))} selectedId={clubId} groups={[]} summary="Select a club" disabled={disabled} onSelect={onChange} />
  </View>;
}

export function EditSlot({ data, cycle, slot, saving, onSave, onCancel, onDirtyChange }: {
  data: Data; cycle: Cycle; slot: Slot; saving: boolean; onSave: (value: Cycle) => Promise<void>; onCancel: () => void; onDirtyChange: (dirty: boolean) => void;
}) {
  const [clubId, setClubId] = useState(slot.clubId);
  const [month, setMonth] = useState(slot.month);
  const [meeting, setMeeting] = useState(slot.meeting ?? '');
  const [revision] = useState(cycle.revision);
  const [message, setMessage] = useState('');
  const stale = revision !== cycle.revision;
  const dirty = clubId !== slot.clubId || month !== slot.month || meeting !== (slot.meeting ?? '');
  useEffect(() => { onDirtyChange(dirty); return () => onDirtyChange(false); }, [dirty, onDirtyChange]);

  function save() {
    if (!data.clubs.some((club) => club.id === clubId) || !validMonth(month)) {
      setMessage('Select a club and a valid month.'); return;
    }
    if (!monthsInRange(cycle.startsOn, cycle.endsOn).includes(month)) {
      setMessage('That month is outside the cycle range.'); return;
    }
    if (cycle.slots.some((item) => item.id !== slot.id && item.clubId === clubId && item.month === month)) {
      setMessage('This club already has a kit slot for that month.'); return;
    }
    if (meeting && (!validDate(meeting) || !meeting.startsWith(`${month}-`) || meeting <= cycle.deadline)) {
      setMessage('Meeting date must be a valid date in the selected month and after the preference deadline.'); return;
    }
    const updated = { ...slot, clubId, month, meeting: meeting || null };
    void onSave({ ...cycle, revision, slots: cycle.slots.map((item) => item.id === slot.id ? updated : item) });
  }

  return <View style={{ gap: 8 }}>
    <ClubChoice label="Club for this slot" clubs={data.clubs} clubId={clubId} disabled={saving} onChange={setClubId} />
    <MonthField label="Edit slot month" value={month} onChange={setMonth} editable={!saving} />
    <DateField label="Edit meeting date, optional" value={meeting} onChange={setMeeting} editable={!saving} optional initialDate={`${month}-01`} />
    {stale && <Note>The cycle changed. Cancel and reopen this slot to use the latest data.</Note>}
    {message ? <Text>{message}</Text> : null}
    <Actions><Action tone="primary" title="Save slot" disabled={saving || stale} onPress={save} />
      <Action title="Cancel slot edit" disabled={saving} onPress={onCancel} /></Actions>
  </View>;
}

export function EditCycle({ cycle, saving, onSave, onDirtyChange }: { cycle: Cycle; saving: boolean; onSave: (value: Cycle) => Promise<Cycle | undefined>; onDirtyChange: (dirty: boolean) => void }) {
  const [name, setName] = useState(cycle.name);
  const [deadline, setDeadline] = useState(cycle.deadline);
  const [startMonth, setStartMonth] = useState(cycle.startsOn.slice(0, 7));
  const [endMonth, setEndMonth] = useState(cycle.endsOn.slice(0, 7));
  const [revision, setRevision] = useState(cycle.revision);
  const [message, setMessage] = useState('');
  const stale = revision !== cycle.revision;
  const dirty = name !== cycle.name || deadline !== cycle.deadline || startMonth !== cycle.startsOn.slice(0, 7) || endMonth !== cycle.endsOn.slice(0, 7);
  useEffect(() => { onDirtyChange(dirty); return () => onDirtyChange(false); }, [dirty, onDirtyChange]);
  function save() {
    if (!name.trim() || !validDate(deadline) || !validMonth(startMonth) || !validMonth(endMonth) || endMonth < startMonth) {
      setMessage('Enter a cycle name and select a valid deadline, first month and last month.');
      return;
    }
    const inRange = new Set(monthsInRange(`${startMonth}-01`, lastDayOfMonth(endMonth)));
    if (cycle.slots.some((slot) => !inRange.has(slot.month))) { setMessage('Every kit slot must fall within the new month range. Remove the slots outside it first.'); return; }
    if (cycle.slots.some((slot) => slot.meeting !== null && slot.meeting <= deadline)) { setMessage('The deadline must be before every meeting date.'); return; }
    void onSave({ ...cycle, name: name.trim(), deadline, startsOn: `${startMonth}-01`, endsOn: lastDayOfMonth(endMonth), revision }).then((saved) => {
      if (saved) { setRevision(saved.revision); setName(saved.name); }
    });
    setMessage('');
  }
  return <><Field label="Edit cycle name" value={name} onChangeText={setName} editable={!saving} />
    <MonthField label="First month" value={startMonth} onChange={setStartMonth} editable={!saving} />
    <MonthField label="Last month" value={endMonth} onChange={setEndMonth} editable={!saving} />
    <DateField label="Edit deadline" value={deadline} onChange={setDeadline} editable={!saving} />
    {stale && <Note>The cycle changed. Reload cycle fields before editing; this discards unsaved changes to these fields.</Note>}
    <Actions><Action tone="primary" title="Save cycle" disabled={saving || stale} onPress={save} /><Action title="Reload cycle fields" disabled={saving} onPress={() => {
      setName(cycle.name); setDeadline(cycle.deadline); setStartMonth(cycle.startsOn.slice(0, 7)); setEndMonth(cycle.endsOn.slice(0, 7));
      setRevision(cycle.revision); setMessage('');
    }} /></Actions>{message ? <Text>{message}</Text> : null}</>;
}
