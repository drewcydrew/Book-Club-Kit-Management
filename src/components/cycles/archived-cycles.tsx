import { useState } from 'react';
import { View } from 'react-native';
import type { ArchivedCycle } from '../../domain/model';
import { deleteCycle, restoreCycle } from '../../state/api';
import { useShared } from '../../state/shared';
import { Text } from '../text';
import { Action, Actions, Note } from '../ui';

// Archived cycles, with Restore and, for administrators, permanent deletion.
export function ArchivedCycles({ cycles, admin, saving, onMessage, onRestored }: {
  cycles: ArchivedCycle[]; admin: boolean; saving: boolean; onMessage: (message: string) => void; onRestored: (cycleId: string) => void;
}) {
  const shared = useShared();
  const [purgeId, setPurgeId] = useState('');
  return <>
    {!cycles.length && <Note>No archived cycles.</Note>}
    {cycles.map((item) => <View key={item.id} style={{ gap: 6 }}>
      <Text>{`${item.name} · ${item.status} · archived ${item.archivedAt.slice(0, 10)}`}</Text>
      {purgeId === item.id ? <>
        <Note>{`Delete ${item.name} permanently? Its meetings, member preferences, finalized rankings and schedule are removed for everyone. This cannot be undone; its checkpoints are kept for reference.`}</Note>
        <Actions>
          <Action tone="danger" title="Confirm permanent deletion" disabled={saving} onPress={() => {
            void shared.mutate(() => deleteCycle(item.id, item.revision)).then(() => {
              setPurgeId(''); onMessage(`${item.name} deleted permanently.`);
            }).catch((error: unknown) => onMessage(error instanceof Error ? error.message : 'Unable to delete the cycle.'));
          }} />
          <Action title="Cancel" disabled={saving} onPress={() => setPurgeId('')} />
        </Actions>
      </> : <Actions>
        <Action title="Restore cycle" accessibilityLabel={`Restore ${item.name}`} disabled={saving} onPress={() => {
          void shared.mutate(() => restoreCycle(item.id, item.revision)).then((removedClubs) => {
            onRestored(item.id);
            onMessage(`${item.name} restored.${removedClubs.length ? ` Meetings of archived clubs (${removedClubs.join(', ')}) were taken out; restoring those clubs brings them back.` : ''}` +
              ' Other cycles may have booked its kits meanwhile, so check its schedule for conflicts.');
          }).catch((error: unknown) => onMessage(error instanceof Error ? error.message : 'Unable to restore the cycle.'));
        }} />
        {admin && <Action tone="danger" title="Delete permanently" accessibilityLabel={`Delete ${item.name} permanently`} disabled={saving} onPress={() => setPurgeId(item.id)} />}
      </Actions>}
    </View>)}
  </>;
}
