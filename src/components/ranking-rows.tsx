import { View } from 'react-native';
import { animateLayout, useReducedMotion } from './motion';
import { RankingRow } from './ranking-row';
import type { RankingListProps } from './ranking-types';

// The ranking as a compact list, for narrow screens. Native: rows move with their buttons.
export function RankingRows({ items, disabled, onReorder, onRemove, onShowDetails }: RankingListProps) {
  const reduced = useReducedMotion();
  return <View style={{ gap: 8 }}>
    {items.map((item, index) => <RankingRow key={item.id} item={item} index={index} count={items.length} disabled={disabled}
      onMove={(to) => { animateLayout(reduced); onReorder(index, to); }}
      onRemove={() => { animateLayout(reduced); onRemove(item.id); }}
      onShowDetails={() => onShowDetails(item.id)} />)}
  </View>;
}
