import { useState } from 'react';
import { overviewClubDetails } from '../domain/club-overview-pdf';
import { memberScheduleMeetings } from '../domain/cycle-overview';
import { today } from '../domain/dates';
import { memberOverviewMonths } from '../domain/member-calendar';
import type { Assignment, Club, Cycle, Data } from '../domain/model';
import { OverviewExport } from './overview-export';
import { Action, Actions, Label } from './ui';

// The printable one-page plans, made for one of the member's clubs at a time.
export function ClubPlanExport({ data, clubs, cycle }: { data: Data; clubs: Club[]; cycle: Cycle }) {
  const [clubId, setClubId] = useState('');
  const club = clubs.find((item) => item.id === clubId) ?? clubs[0];
  if (!club) return null;
  const titles = new Map(data.titles.map((title) => [title.id, title]));
  const kits = new Map(data.kits.map((kit) => [kit.id, kit]));
  const months = memberOverviewMonths(memberScheduleMeetings(data, [club.id]).filter((meeting) => meeting.cycle.id === cycle.id), today(), true);
  return <>
    <Label>Club plan to print</Label>
    {clubs.length > 1 && <Actions>{clubs.map((item) => <Action key={item.id} title={item.name} selected={item.id === club.id} onPress={() => setClubId(item.id)} />)}</Actions>}
    <OverviewExport key={club.id} club={club.name} details={overviewClubDetails(club)} months={months} titleFor={(assignment: Assignment) => titles.get(kits.get(assignment.kitId)?.titleId ?? '')} />
  </>;
}
