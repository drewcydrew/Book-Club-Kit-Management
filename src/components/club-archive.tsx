import { useState } from 'react';
import { View } from 'react-native';
import { Action, Actions, Label, Note } from './ui';
import type { ArchivedClub, Club, Data } from '../domain/model';
import { clubArchiveSummary } from '../domain/archive';
import { archiveClub, previewRestore, restoreCheckpoint, restoreClub, type ArchivedMeetings, type RestorePreview } from '../state/api';
import { useShared } from '../state/shared';
import { Message } from './message';
import { Text } from './text';

const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;
const plural = (count: number, word: string, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;

export function ArchiveClubAction({ club, data, disabled, blockedReason, onArchived }: {
  club: Club; data: Data; disabled: boolean; blockedReason: () => string | null; onArchived: (message: string) => void;
}) {
  const shared = useShared();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  if (!open) {
    return <Action tone="danger" title="Archive club" disabled={disabled} onPress={() => {
      const reason = blockedReason();
      if (reason) { setError(reason); return; }
      setError(''); setOpen(true);
    }} />;
  }
  const summary = clubArchiveSummary(data, club.id);
  const meetings = summary.cycles.reduce((total, item) => total + item.meetings, 0);
  const assignments = summary.cycles.reduce((total, item) => total + item.assignments.length, 0);
  return <View style={{ gap: 8 }}>
    <Label>Archive {club.name}?</Label>
    {meetings > 0
      ? <Note>{`This removes the club's ${plural(meetings, 'meeting')} and ${plural(assignments, 'assignment')} from ${summary.cycles.map((item) => item.cycle.name).join(', ')}. ` +
        'A checkpoint of each schedule is saved first, so they can be brought back when the club is restored.'}</Note>
      : <Note>The club has no meetings in any current cycle.</Note>}
    {summary.upcoming > 0 && <Note>{`${plural(summary.upcoming, 'upcoming meeting')} will disappear from members' schedules straight away.`}</Note>}
    <Note>Members, ballots, kit links and reading history are kept. The club is hidden from lists and schedule generation until it is restored.</Note>
    {summary.kitsOut.length > 0 && <Message>
      {`Kit ${summary.kitsOut.join(', ')} is picked up for this club. Record the return before archiving; the server will refuse until then.`}
    </Message>}
    {error ? <Message accessibilityRole="alert">{error}</Message> : null}
    <Actions>
      <Action tone="danger" title="Confirm archive" disabled={disabled} onPress={() => {
        void shared.mutate(() => archiveClub(club.id, club.revision)).then((result) => {
          setOpen(false);
          onArchived(result.removed.slots
            ? `${club.name} archived. ${plural(result.removed.slots, 'meeting')} removed from ${plural(result.removed.cycles, 'cycle')}; restore the club from Archived clubs to bring them back.`
            : `${club.name} archived. Restore it from Archived clubs at any time.`);
        }).catch((reason: unknown) => setError(errorText(reason, 'Unable to archive the club.')));
      }} />
      <Action title="Cancel" disabled={disabled} onPress={() => { setOpen(false); setError(''); }} />
    </Actions>
  </View>;
}

const droppedReason: Record<string, string> = {
  clubMissing: 'the club no longer exists', clubArchived: 'the club is archived', outsideCycle: 'the month is outside the cycle',
  idInUse: 'it is now used elsewhere', meetingNotRestored: 'its meeting could not come back', kitMissing: 'the kit no longer exists',
};

export type RestoredMeetings = { clubId: string; clubName: string; items: ArchivedMeetings[] };

// Lists archived clubs with Restore and, for administrators, permanent deletion. Restoring a
// club offers to load its archived meetings into each cycle's working draft for review.
export function ArchivedClubs({ clubs, admin, disabled, restoredMeetings, onRestoredMeetings: setRestoredMeetings, onDeletePermanently, onMessage }: {
  restoredMeetings: RestoredMeetings | null; onRestoredMeetings: (value: RestoredMeetings | null) => void;
  clubs: ArchivedClub[]; admin: boolean; disabled: boolean; onDeletePermanently: (club: ArchivedClub) => void; onMessage: (message: string) => void;
}) {
  const shared = useShared();
  const [preview, setPreview] = useState<{ item: ArchivedMeetings; value: RestorePreview } | null>(null);
  const [error, setError] = useState('');

  async function restore(club: ArchivedClub) {
    setError('');
    try {
      const items = await shared.mutate(() => restoreClub(club.id, club.revision));
      setRestoredMeetings(items.length ? { clubId: club.id, clubName: club.name, items } : null);
      onMessage(items.length ? `${club.name} restored. Choose whether to bring back its archived meetings.` : `${club.name} restored.`);
    } catch (reason: unknown) { setError(errorText(reason, 'Unable to restore the club.')); }
  }

  async function review(item: ArchivedMeetings) {
    if (!restoredMeetings) return;
    setError('');
    try { setPreview({ item, value: await previewRestore(item.checkpointId, restoredMeetings.clubId) }); }
    catch (reason: unknown) { setError(errorText(reason, 'Unable to preview the restore.')); }
  }

  async function load() {
    if (!preview || !restoredMeetings) return;
    try {
      await shared.mutate(() => restoreCheckpoint(preview.item.checkpointId, preview.value.token, restoredMeetings.clubId));
      const remaining = restoredMeetings.items.filter((item) => item.checkpointId !== preview.item.checkpointId);
      setRestoredMeetings(remaining.length ? { ...restoredMeetings, items: remaining } : null);
      setPreview(null);
      onMessage(`${restoredMeetings.clubName}'s meetings are in the ${preview.item.cycleName} draft. Review and publish it on the Schedule page.`);
    } catch (reason: unknown) { setError(errorText(reason, 'Unable to restore the meetings.')); }
  }

  return <>
    {!clubs.length && !restoredMeetings && <Note>No archived clubs.</Note>}
    {restoredMeetings && <View style={{ gap: 8 }}>
      <Note>{`Bring back ${restoredMeetings.clubName}'s meetings from when it was archived? Each cycle's meetings go into that cycle's draft, so you can check them before publishing.`}</Note>
      {restoredMeetings.items.map((item) => <View key={item.checkpointId} style={{ gap: 6 }}>
        <Text>{`${item.cycleName}: ${plural(item.meetings, 'meeting')}, ${plural(item.assignments, 'assignment')}`}</Text>
        {preview?.item.checkpointId === item.checkpointId ? <>
          <Note>{`${plural(preview.value.changes.length, 'change')} to the schedule.` +
            (preview.value.warnings.length ? ` ${plural(preview.value.warnings.length, 'conflict')} to review before publishing.` : '') +
            (preview.value.replacesDraft ? ' This replaces the cycle\'s current draft, which is based on the published schedule.' : '')}</Note>
          {preview.value.dropped.map((drop) => <Note key={`${drop.kind}:${drop.id}`}>
            {`Not restored: a ${drop.kind}, because ${droppedReason[drop.reason] ?? drop.reason}.`}
          </Note>)}
          <Actions>
            <Action tone="primary" title="Load into draft" disabled={disabled} onPress={() => { void load(); }} />
            <Action title="Cancel" disabled={disabled} onPress={() => setPreview(null)} />
          </Actions>
        </> : <Action title={`Review ${item.cycleName} meetings`} disabled={disabled} onPress={() => { void review(item); }} />}
      </View>)}
      <Action title="Don't bring them back" disabled={disabled} onPress={() => { setRestoredMeetings(null); setPreview(null); }} />
    </View>}
    {clubs.map((club) => <View key={club.id} style={{ gap: 6 }}>
      <Text>{`${club.name} · ${club.branch} · archived ${club.archivedAt.slice(0, 10)}`}</Text>
      <Actions>
        <Action title="Restore club" accessibilityLabel={`Restore ${club.name}`} disabled={disabled} onPress={() => { void restore(club); }} />
        {admin && <Action tone="danger" title="Delete permanently" accessibilityLabel={`Delete ${club.name} permanently`} disabled={disabled} onPress={() => onDeletePermanently(club)} />}
      </Actions>
    </View>)}
    {error ? <Message accessibilityRole="alert">{error}</Message> : null}
  </>;
}
