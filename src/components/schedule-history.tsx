import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Action, Actions, Card, Field, Label, Note } from './ui';
import type { Cycle } from '../domain/model';
import { checkpointReason } from '../domain/checkpoint-reason';
import { describeChange } from '../domain/schedule-diff';
import { createCheckpoint, listCheckpoints, previewRestore, restoreCheckpoint, type CheckpointSummary, type RestorePreview } from '../state/api';
import { useShared } from '../state/shared';
import { Message } from './message';
import { useTheme } from '../theme/theme-provider';
import { Text } from './text';

const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;
const droppedReason: Record<string, string> = {
  clubMissing: 'its club no longer exists', clubArchived: 'its club is archived', outsideCycle: 'its month is outside the cycle',
  idInUse: 'it is now used in another cycle', meetingNotRestored: 'its meeting could not come back', kitMissing: 'its kit no longer exists',
};

// The cycle's checkpoints, newest first. Each can be compared with the published schedule and
// restored into the working draft, where it is reviewed and published like any other change.
export function ScheduleHistory({ cycle, canRestore, disabled, draftOpen, clubName, kitName, onRestored }: {
  cycle: Cycle; canRestore: boolean; disabled: boolean; draftOpen: boolean;
  clubName: (clubId: string) => string; kitName: (kitId: string) => string; onRestored: () => void;
}) {
  const { colors } = useTheme();
  const shared = useShared();
  const [open, setOpen] = useState(false);
  const [checkpoints, setCheckpoints] = useState<CheckpointSummary[] | null>(null);
  const [compare, setCompare] = useState<{ checkpoint: CheckpointSummary; preview: RestorePreview } | null>(null);
  const [label, setLabel] = useState('');
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try { setCheckpoints(await listCheckpoints(cycle.id)); setError(''); }
    catch (reason: unknown) { setError(errorText(reason, 'Unable to load the history.')); }
  }
  // Reload when opened, and whenever the live schedule changes (each change may add a checkpoint).
  // The parent remounts this panel per cycle, so comparisons never carry over between cycles.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    listCheckpoints(cycle.id).then(
      (list) => { if (!cancelled) { setCheckpoints(list); setError(''); } },
      (reason: unknown) => { if (!cancelled) setError(errorText(reason, 'Unable to load the history.')); });
    return () => { cancelled = true; };
  }, [open, cycle.id, cycle.revision]);

  async function run(action: () => Promise<void>) {
    setWorking(true); setError(''); setMessage('');
    try { await action(); } catch (reason: unknown) { setError(errorText(reason, 'Something went wrong.')); }
    finally { setWorking(false); }
  }
  const busy = disabled || working;

  return <Card>
    <Label>History</Label>
    <Note>A checkpoint of the published schedule is saved automatically before every publish, clear, archive or other change that could lose work. Restoring one loads it into the draft, so you can check it before publishing.</Note>
    <Action title={open ? 'Hide history' : 'Show history'} expanded={open} onPress={() => setOpen(!open)} />
    {open && <>
      <View style={{ gap: 6 }}>
        <Field label="Name a checkpoint of the published schedule" value={label} onChangeText={setLabel} placeholder="For example: Before term 2 changes" editable={!busy} />
        <Actions><Action title="Save checkpoint" disabled={busy || !label.trim()} onPress={() => { void run(async () => {
          await createCheckpoint(cycle.id, label.trim());
          setLabel(''); setMessage('Checkpoint saved. Draft changes are not included until they are published.');
          await load();
        }); }} /></Actions>
      </View>
      {checkpoints === null && !error && <Note>Loading history…</Note>}
      {checkpoints?.length === 0 && <Note>No checkpoints yet. One is saved the first time this schedule is published or changed.</Note>}
      {checkpoints?.map((checkpoint) => <View key={checkpoint.id} style={{ gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 }}>
        <Text style={{ fontWeight: '600' }}>{checkpointReason(checkpoint)}</Text>
        <Text>{`${new Date(checkpoint.createdAt).toLocaleString()}${checkpoint.createdByName ? ` · ${checkpoint.createdByName}` : ''}`}</Text>
        <Note>{`${checkpoint.summary.slots} meetings, ${checkpoint.summary.assignments} assignments (${checkpoint.summary.locked} locked)`}</Note>
        {compare?.checkpoint.id === checkpoint.id ? <View style={{ gap: 4 }}>
          {compare.preview.changes.length === 0
            ? <Note>The published schedule already matches this checkpoint.</Note>
            : <>
              <Note>Restoring would change the published schedule like this:</Note>
              {compare.preview.changes.slice(0, 30).map((change, index) => <Text key={`${change.slotId}-${change.change}-${index}`}>
                {`${clubName(change.clubId)} · ${change.month} · ${describeChange(change, kitName)}`}
              </Text>)}
              {compare.preview.changes.length > 30 && <Note>{`…and ${compare.preview.changes.length - 30} more.`}</Note>}
            </>}
          {compare.preview.dropped.map((drop) => <Message key={`${drop.kind}:${drop.id}`} tone="warning">
            {`Can't restore a ${drop.kind} for ${clubName(drop.clubId)}, because ${droppedReason[drop.reason] ?? drop.reason}.`}
          </Message>)}
          {compare.preview.warnings.length > 0 && <Message>{`${compare.preview.warnings.length} conflict${compare.preview.warnings.length === 1 ? '' : 's'} to review after restoring.`}</Message>}
          {(compare.preview.replacesDraft || draftOpen) && <Message tone="warning">This replaces the current draft for this cycle.</Message>}
          <Actions>
            {canRestore && compare.preview.changes.length > 0 && <Action tone="primary" title="Restore into draft" disabled={busy} onPress={() => { void run(async () => {
              await shared.mutate(() => restoreCheckpoint(checkpoint.id, compare.preview.token));
              setCompare(null);
              setMessage('Checkpoint loaded into the draft. Review it, check for conflicts, then publish.');
              onRestored();
            }); }} />}
            <Action title="Close comparison" disabled={working} onPress={() => setCompare(null)} />
          </Actions>
        </View> : <Action title="Compare" accessibilityLabel={`Compare ${checkpointReason(checkpoint)} with the published schedule`} disabled={busy}
          onPress={() => { void run(async () => { setCompare({ checkpoint, preview: await previewRestore(checkpoint.id) }); }); }} />}
      </View>)}
    </>}
    {message ? <Text>{message}</Text> : null}
    {error ? <Message accessibilityRole="alert">{error}</Message> : null}
  </Card>;
}
