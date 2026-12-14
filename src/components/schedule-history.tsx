import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Action, Actions, Field, Note } from './ui';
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
  clubMissing: 'its club no longer exists', clubArchived: 'its club is archived', outsideCycle: 'its month is outside the plan',
  idInUse: 'it is now used in another plan', meetingNotRestored: 'its meeting could not come back', kitMissing: 'its kit no longer exists',
};

// The plan's checkpoints, newest first. Each can be compared with the saved plan and restored
// into the working draft, where it is reviewed like any other change.
export function ScheduleHistory({ cycle, disabled, draftOpen, clubName, kitName, onRestored }: {
  cycle: Cycle; disabled: boolean; draftOpen: boolean;
  clubName: (clubId: string) => string; kitName: (kitId: string) => string; onRestored: () => void;
}) {
  const { colors } = useTheme();
  const shared = useShared();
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
  // Reload whenever the saved plan changes (each change may add a checkpoint).
  // The parent remounts this panel per plan, so comparisons never carry over between plans.
  useEffect(() => {
    let cancelled = false;
    listCheckpoints(cycle.id).then(
      (list) => { if (!cancelled) { setCheckpoints(list); setError(''); } },
      (reason: unknown) => { if (!cancelled) setError(errorText(reason, 'Unable to load the history.')); });
    return () => { cancelled = true; };
  }, [cycle.id, cycle.revision]);

  async function run(action: () => Promise<void>) {
    setWorking(true); setError(''); setMessage('');
    try { await action(); } catch (reason: unknown) { setError(errorText(reason, 'Something went wrong.')); }
    finally { setWorking(false); }
  }
  const busy = disabled || working;
  const saved = cycle.active ? 'published schedule' : 'saved plan';

  return <View style={{ gap: 12 }}>
    <Note>{`The ${saved} is kept here before every change that could lose work. Restoring a checkpoint loads it into the draft.`}</Note>
    <>
      <View style={{ gap: 6 }}>
        <Field label={`Name a checkpoint of the ${saved}`} value={label} onChangeText={setLabel} placeholder="For example: Before term 2 changes" editable={!busy} />
        <Actions><Action title="Save checkpoint" disabled={busy || !label.trim()} onPress={() => { void run(async () => {
          await createCheckpoint(cycle.id, label.trim());
          setLabel(''); setMessage(cycle.active ? 'Checkpoint saved. Draft changes are not included until they are published.' : 'Checkpoint saved. Draft changes are not included until you use Save to plan.');
          await load();
        }); }} /></Actions>
      </View>
      {checkpoints === null && !error && <Note>Loading history…</Note>}
      {checkpoints?.length === 0 && <Note>No checkpoints yet. One is saved the first time this plan is changed.</Note>}
      {checkpoints?.map((checkpoint) => <View key={checkpoint.id} style={{ gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 }}>
        <Text style={{ fontWeight: '600' }}>{checkpointReason(checkpoint)}</Text>
        <Text>{`${new Date(checkpoint.createdAt).toLocaleString()}${checkpoint.createdByName ? ` · ${checkpoint.createdByName}` : ''}`}</Text>
        <Note>{`${checkpoint.summary.slots} meetings, ${checkpoint.summary.assignments} assignments (${checkpoint.summary.locked} locked)`}</Note>
        {compare?.checkpoint.id === checkpoint.id ? <View style={{ gap: 4 }}>
          {compare.preview.changes.length === 0
            ? <Note>{`The ${saved} already matches this checkpoint.`}</Note>
            : <>
              <Note>{`Compared with the ${saved}, restoring would make these changes:`}</Note>
              {compare.preview.changes.slice(0, 30).map((change, index) => <Text key={`${change.slotId}-${change.change}-${index}`}>
                {`${clubName(change.clubId)} · ${change.month} · ${describeChange(change, kitName)}`}
              </Text>)}
              {compare.preview.changes.length > 30 && <Note>{`…and ${compare.preview.changes.length - 30} more.`}</Note>}
            </>}
          {compare.preview.dropped.map((drop) => <Message key={`${drop.kind}:${drop.id}`} tone="warning">
            {`Can't restore a ${drop.kind} for ${clubName(drop.clubId)}, because ${droppedReason[drop.reason] ?? drop.reason}.`}
          </Message>)}
          {compare.preview.warnings.length > 0 && <Message>{`${compare.preview.warnings.length} conflict${compare.preview.warnings.length === 1 ? '' : 's'} to review after restoring.`}</Message>}
          {(compare.preview.replacesDraft || draftOpen) && <Message tone="warning">This replaces the current draft for this plan.</Message>}
          <Actions>
            {compare.preview.changes.length > 0 && <Action tone="primary" title="Restore into draft" disabled={busy} onPress={() => { void run(async () => {
              await shared.mutate(() => restoreCheckpoint(checkpoint.id, compare.preview.token));
              setCompare(null);
              setMessage('Checkpoint loaded into the draft. Review it and check for conflicts.');
              onRestored();
            }); }} />}
            <Action title="Close comparison" disabled={working} onPress={() => setCompare(null)} />
          </Actions>
        </View> : <Action title="Compare" accessibilityLabel={`Compare ${checkpointReason(checkpoint)} with the ${saved}`} disabled={busy}
          onPress={() => { void run(async () => { setCompare({ checkpoint, preview: await previewRestore(checkpoint.id) }); }); }} />}
      </View>)}
    </>
    {message ? <Text>{message}</Text> : null}
    {error ? <Message accessibilityRole="alert">{error}</Message> : null}
  </View>;
}
