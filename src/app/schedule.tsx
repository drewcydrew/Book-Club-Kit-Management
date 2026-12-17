import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { MemberSchedulePage } from '../components/member-schedule-page';
import { StaffSchedule } from '../components/staff-schedule';
import { useScheduleWorkspace } from '../components/schedule-workspace';
import { ScreenGate } from '../components/screen-gate';
import { sortPlans, votingPlan } from '../domain/plans';
import { useStore } from '../state/store';

export default function Schedule() {
  return <ScreenGate><ScheduleContent /></ScreenGate>;
}

// The editor and selected cycle live here. Staff edits are kept in a server draft, which is never loaded for members.
function ScheduleContent() {
  const { data } = useStore();
  const person = data.people.find((p) => p.id === data.selectedPersonId);
  // Admin links here with ?plan= to open that plan's schedule, and the demo with ?plan=voting for the one open for voting.
  // Staff otherwise start on the active plan.
  const { plan: linkedPlan } = useLocalSearchParams<{ plan?: string | string[] }>();
  const linked = linkedPlan === 'voting' ? votingPlan(data.cycles) : data.cycles.find((c) => c.id === linkedPlan);
  const [selectedId, setSelectedId] = useState((linked ?? sortPlans(data.cycles)[0])?.id ?? '');
  const selectedCycle = data.cycles.find((c) => c.id === selectedId) ?? sortPlans(data.cycles)[0];
  const staff = person?.role === 'staff' || person?.role === 'admin';
  const editor = useScheduleWorkspace(data, selectedCycle, staff);

  return staff
    ? <StaffSchedule editor={editor} selectedCycle={selectedCycle} onSelectCycle={setSelectedId} />
    : <MemberSchedulePage editor={editor} cycle={selectedCycle} />;
}
