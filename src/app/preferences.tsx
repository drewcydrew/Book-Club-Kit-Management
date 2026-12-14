import { useState } from "react";
import { Platform } from "react-native";
import { ClubPicker } from "../components/club-picker";
import { LostChoices, MemberPreferences, useMemberPreferences } from "../components/member-preferences";
import { StaffPreferences } from "../components/preferences/staff-page";
import { SCHEDULE_DESKTOP_WIDTH } from "../components/schedule-layout";
import { ScreenGate } from "../components/screen-gate";
import { Note } from "../components/ui";
import { WorkspacePage } from "../components/workspace-page";
import { today } from "../domain/dates";
import { sortPlans, votingPlan } from "../domain/plans";
import { votingStatus } from "../domain/voting";
import { useShared } from "../state/shared";
import { useStore } from "../state/store";
import { useContentWidth } from "../theme/layout";

export default function Preferences() {
  return <ScreenGate><PreferencesContent /></ScreenGate>;
}

function PreferencesContent() {
  const width = useContentWidth();
  const { data } = useStore();
  const shared = useShared();
  const person = data.people.find((p) => p.id === data.selectedPersonId);
  const [selectedId, setSelectedId] = useState("");
  const [clubId, setClubId] = useState("");
  const staff = person?.role === "staff" || person?.role === "admin";
  // Members vote on the one plan that is open. Staff start there, and can look at any plan.
  const open = votingPlan(data.cycles);
  const cycle = staff ? data.cycles.find((c) => c.id === selectedId) ?? open ?? sortPlans(data.cycles)[0] : open;
  const memberships = person ? data.memberships.filter((membership) => membership.personId === person.id) : [];
  const clubs = data.clubs.filter((club) => memberships.some((membership) => membership.clubId === club.id));
  const club = staff ? undefined : clubs.find((value) => value.id === clubId) ?? (clubs.length === 1 ? clubs[0] : undefined);
  const isLeader = memberships.some((membership) => membership.clubId === club?.id && membership.leader);
  const day = today();
  const voting = cycle ? votingStatus(cycle, day) : null;
  // Kept above both views, so unsaved choices survive a refresh that changes who is shown.
  const member = useMemberPreferences({ data, shared, person, cycle, club, isMember: !!club, isLeader, editable: !!voting?.open });

  if (!person || !cycle || !voting) return <WorkspacePage title="Preferences" banner={<LostChoices controller={member} />}>
    <Note>{!person ? "No demo user is selected on this device. Choose a shared user on Home; no user is selected automatically."
      : staff ? "No plans yet. Create one in Admin, then open voting on it." : "No plan is open for voting at the moment."}</Note>
  </WorkspacePage>;

  if (staff) return <StaffPreferences data={data} cycle={cycle} voting={voting} onCycle={setSelectedId} />;

  const change = (apply: () => void) => { member.resetContext(); apply(); };
  if (!club) return <WorkspacePage title="Preferences">
    {clubs.length === 0 ? <Note>This user has no club memberships. Manage enrolment on Home.</Note> : <>
      <Note>Choose a club. You have a separate ranking for each one.</Note>
      <ClubPicker clubs={clubs} isSelected={() => false} onPress={(value) => change(() => setClubId(value.id))} />
    </>}
  </WorkspacePage>;

  return <MemberPreferences controller={member} wide={Platform.OS === "web" && width >= SCHEDULE_DESKTOP_WIDTH} clubs={clubs}
    status={{ label: voting.label, detail: voting.detail, editable: voting.open, deadline: voting.open ? voting.detail : null }}
    onClub={(id) => change(() => setClubId(id))} />;
}
