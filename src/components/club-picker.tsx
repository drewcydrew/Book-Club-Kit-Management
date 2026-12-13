import { useMemo, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { filterClubs, sortClubs, type ClubListItem, type ClubSortOrder } from '../domain/club-list';
import { Action, Actions, Note, useUiStyles, Input } from './ui';
import { makeStyles } from '../theme/make-styles';
import { Text } from './text';
import { radius } from '../theme/tokens';

export function ClubPicker<T extends ClubListItem>({ clubs, onPress, isSelected, disabled = false, order: controlledOrder, onOrderChange }: {
  clubs: readonly T[]; onPress: (club: T) => void; isSelected?: (club: T) => boolean; disabled?: boolean;
  order?: ClubSortOrder; onOrderChange?: (order: ClubSortOrder) => void;
}) {
  const styles = useStyles();
  const uiStyles = useUiStyles();
  const [query, setQuery] = useState('');
  const [localOrder, setLocalOrder] = useState<ClubSortOrder>('az');
  const order = controlledOrder ?? localOrder;
  const setOrder = onOrderChange ?? setLocalOrder;
  const isWeb = Platform.OS === 'web';
  const visible = useMemo(() => sortClubs(filterClubs(clubs, query), order), [clubs, query, order]);

  return <View style={styles.picker}>
    <Input accessibilityLabel="Search clubs" placeholder="Search by club or branch" value={query} onChangeText={setQuery}
      autoCapitalize="none" autoCorrect={false} />
    <Actions>
      <Action title={order === 'az' ? 'Sort Z to A' : 'Sort A to Z'} onPress={() => setOrder(order === 'az' ? 'za' : 'az')} />
      <Note>{`Showing ${visible.length} of ${clubs.length} ${clubs.length === 1 ? 'club' : 'clubs'}`}</Note>
    </Actions>
    {visible.length === 0 && clubs.length > 0 ? <Note>No clubs match “{query.trim()}”.</Note> : null}
    <View style={isWeb ? styles.chips : styles.list}>
      {visible.map((club) => {
        const selected = isSelected?.(club);
        return <Pressable key={club.id} accessibilityRole="button" accessibilityLabel={`${club.name}, ${club.branch}`}
          accessibilityState={{ disabled, ...(selected === undefined ? {} : { selected }) }} disabled={disabled}
          onPress={() => onPress(club)}
          style={({ pressed }) => [isWeb ? styles.chip : styles.row, selected && (isWeb ? styles.selectedChip : styles.selectedRow),
            pressed && uiStyles.pressed, disabled && uiStyles.disabled]}>
          <Text numberOfLines={1} style={[styles.name, selected && styles.selectedName]}>{club.name}</Text>
          <Text numberOfLines={1} style={styles.branch}>{club.branch}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}

const useStyles = makeStyles((colors) => ({
  picker: { gap: 12 },
  list: { gap: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { backgroundColor: colors.surface, borderRadius: radius.control, borderWidth: 1, borderColor: colors.controlBorder, paddingHorizontal: 12, paddingVertical: 8, maxWidth: 280, gap: 1 },
  selectedChip: { backgroundColor: colors.primarySoft, borderColor: colors.primaryText },
  row: { backgroundColor: colors.surface, borderRadius: radius.control, borderWidth: 1, borderColor: colors.controlBorder, paddingHorizontal: 14, paddingVertical: 10, minHeight: 44, gap: 2 },
  selectedRow: { backgroundColor: colors.primarySoft, borderColor: colors.primaryText },
  name: { color: colors.text, fontWeight: '700', fontSize: 15 },
  selectedName: { color: colors.primaryText },
  branch: { color: colors.muted, fontSize: 13 },
}));
