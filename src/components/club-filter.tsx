import { View } from 'react-native';
import type { ClubListItem, ClubSortOrder } from '../domain/club-list';
import { ClubPicker } from './club-picker';
import { Action, Actions, Note } from './ui';

// Chooses which clubs a page shows. It goes in a panel opened from the page's toolbar.
export function ClubFilter<T extends ClubListItem>({ clubs, selectedIds, onChange, disabled = false, emptyMessage = 'No clubs exist yet.', order, onOrderChange }: {
  clubs: readonly T[]; selectedIds: readonly string[]; onChange: (ids: string[]) => void;
  disabled?: boolean; emptyMessage?: string; order?: ClubSortOrder; onOrderChange?: (order: ClubSortOrder) => void;
}) {
  const selectedCount = clubs.filter((club) => selectedIds.includes(club.id)).length;
  if (clubs.length === 0) return <Note>{emptyMessage}</Note>;
  return <View style={{ gap: 12 }}>
    <Actions>
      <Action title="Show all" disabled={disabled || selectedCount === clubs.length} onPress={() => onChange(clubs.map((club) => club.id))} />
      <Action title="Hide all" disabled={disabled || selectedCount === 0} onPress={() => onChange([])} />
    </Actions>
    <ClubPicker clubs={clubs} disabled={disabled} order={order} onOrderChange={onOrderChange} isSelected={(club) => selectedIds.includes(club.id)}
      onPress={(club) => onChange(selectedIds.includes(club.id) ? selectedIds.filter((id) => id !== club.id) : [...selectedIds, club.id])} />
  </View>;
}

// "38", or "12 of 38" once some are hidden.
export function clubCount(selected: number, total: number): string {
  return selected === total ? String(total) : `${selected} of ${total}`;
}
