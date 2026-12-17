import { memberVisibleCycle } from '../../domain/cycle-overview';
import type { Club, Cycle } from '../../domain/model';
import { useMemberSession } from '../../state/member-session';
import { ClubInvite, ShareNeedsAccount } from '../access/club-invite';
import { Action, Actions, Note } from '../ui';

// Members see their schedule after joining with their club's code, so sharing a schedule means sharing the code.
export function SharePanel({ clubs, cycle, onGoToClubs }: { clubs: Club[]; cycle: Cycle; onGoToClubs: () => void }) {
  const { guest } = useMemberSession();
  // Said once, rather than for every club.
  if (guest) return <ShareNeedsAccount />;
  if (!clubs.length) return <>
    <Note>This member isn’t in a club yet. Codes belong to clubs, so add them to one first.</Note>
    <Actions><Action title="Go to Clubs" onPress={onGoToClubs} /></Actions>
  </>;
  return <>
    {clubs.map((club) => <ClubInvite key={club.id} clubId={club.id} clubName={club.name} />)}
    {!memberVisibleCycle(cycle) && <Note>{`Members see the active plan, so they won’t see ${cycle.name} yet.`}</Note>}
  </>;
}
