import { View } from 'react-native';
import { animateLayout, useReducedMotion } from './motion';
import { DragCell, DragHandle, RankingDrag } from './ranking-drag';
import { RankingRow } from './ranking-row';
import type { RankingListProps } from './ranking-types';
import { makeStyles } from '../theme/make-styles';
import { Text } from './text';

// The ranking as a compact list, for narrow screens. Native: rows move with their buttons, or by dragging the handle.
export function RankingRows({ items, disabled, onReorder, onRemove, onShowDetails }: RankingListProps) {
  const styles = useStyles();
  const reduced = useReducedMotion();
  return <RankingDrag items={items} disabled={disabled} onReorder={onReorder}>{(drag) => <View style={styles.list}>
    {items.map((item, index) => {
      const dragging = drag?.from === index;
      return <DragCell key={item.id} id={item.id} lifted={dragging}>
        <RankingRow item={item} index={index} count={items.length} disabled={disabled} active={dragging} target={!!drag && drag.to === index && !dragging}
          // Hidden from screen readers, which use the buttons.
          handle={disabled ? undefined : <DragHandle id={item.id} disabled={disabled} style={styles.handle}>
            <Text accessibilityElementsHidden importantForAccessibility="no" style={styles.grip}>⠿</Text>
          </DragHandle>}
          onMove={(to) => { animateLayout(reduced); onReorder(index, to); }}
          onRemove={() => { animateLayout(reduced); onRemove(item.id); }}
          onShowDetails={() => onShowDetails(item.id)} />
      </DragCell>;
    })}
  </View>}</RankingDrag>;
}

const useStyles = makeStyles((colors) => ({
  list: { gap: 8 },
  handle: { alignSelf: 'stretch', width: 36, alignItems: 'center', justifyContent: 'center' },
  grip: { color: colors.muted, fontSize: 20 },
}));
