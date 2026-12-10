import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { MemberSchedulePage } from '../components/member-schedule-page';
import { StaffSchedule } from '../components/staff-schedule';
import { useScheduleWorkspace } from '../components/schedule-workspace';
import { ScreenGate } from '../components/screen-gate';
import { useStore } from '../state/store';

export default function Schedule() {
  return <ScreenGate><ScheduleContent /></ScreenGate>;
}

// The editor and selected cycle live here. Staff edits are kept in a server draft, which is never loaded for members.
function ScheduleContent() {
  const { data } = useStore();
  const person = data.people.find((p) => p.id === data.selectedPersonId);
  // The Cycles page links here with ?cycle= to open that cycle's schedule.
  const { cycle: linkedCycle } = useLocalSearchParams<{ cycle?: string | string[] }>();
  const [selectedId, setSelectedId] = useState(typeof linkedCycle === 'string' && data.cycles.some((c) => c.id === linkedCycle) ? linkedCycle : data.cycles[0]?.id ?? '');
  const selectedCycle = data.cycles.find((c) => c.id === selectedId) ?? data.cycles[0];
  const staff = person?.role === 'staff' || person?.role === 'admin';
  const editor = useScheduleWorkspace(data, selectedCycle, staff);

  return staff
    ? <StaffSchedule editor={editor} selectedCycle={selectedCycle} onSelectCycle={setSelectedId} />
    : <MemberSchedulePage editor={editor} cycle={selectedCycle} />;
}
