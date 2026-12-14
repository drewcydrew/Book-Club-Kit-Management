import { useState } from 'react';
import { View } from 'react-native';
import { formatDay } from '../../domain/assignment-issue';
import type { ArchivedCycle } from '../../domain/model';
import { deleteCycle, restoreCycle } from '../../state/api';
import { useShared } from '../../state/shared';
import { Text } from '../text';
import { Action, Actions, Note } from '../ui';

// Archived plans, with Restore and, for administrators, permanent deletion.
export function ArchivedPlans({ plans, admin, saving, onMessage }: { plans: ArchivedCycle[]; admin: boolean; saving: boolean; onMessage: (message: string) => void }) {
  const shared = useShared();
  const [deleteId, setDeleteId] = useState('');
  return <>{plans.map((plan) => <View key={plan.id} style={{ gap: 6 }}>
    <Text>{`${plan.name} · archived ${formatDay(plan.archivedAt.slice(0, 10))}`}</Text>
    {deleteId === plan.id ? <>
      <Note>{`Delete ${plan.name} permanently? Its meetings, votes, club rankings and schedule are removed for everyone. This can’t be undone.${plan.wasActive ? ' Members have used this plan.' : ''}`}</Note>
      <Actions>
        <Action tone="danger" title="Confirm permanent deletion" disabled={saving} onPress={() => {
          void shared.mutate(() => deleteCycle(plan.id, plan.revision)).then(() => { setDeleteId(''); onMessage(`${plan.name} deleted permanently.`); })
            .catch((error: unknown) => onMessage(error instanceof Error ? error.message : 'Unable to delete the plan.'));
        }} />
        <Action title="Cancel" disabled={saving} onPress={() => setDeleteId('')} />
      </Actions>
    </> : <Actions>
      <Action title="Restore plan" accessibilityLabel={`Restore ${plan.name}`} disabled={saving} onPress={() => {
        void shared.mutate(() => restoreCycle(plan.id, plan.revision)).then((removedClubs) => onMessage(`${plan.name} restored.${removedClubs.length
          ? ` Meetings of archived clubs (${removedClubs.join(', ')}) were taken out; restoring those clubs brings them back.` : ''}`))
          .catch((error: unknown) => onMessage(error instanceof Error ? error.message : 'Unable to restore the plan.'));
      }} />
      {admin && <Action tone="danger" title="Delete permanently" accessibilityLabel={`Delete ${plan.name} permanently`} disabled={saving} onPress={() => setDeleteId(plan.id)} />}
    </Actions>}
  </View>)}</>;
}
