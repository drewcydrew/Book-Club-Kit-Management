import { useCallback, useMemo, useState } from 'react';
import { Animated, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import type { PriorityRow } from '../domain/cycle-overview';
import {
  ClubHeaderCell, GRID_CELL_WIDTH, GRID_HEADER_HEIGHT, GRID_ROW_HEIGHT,
  PriorityCellView, TitleCell, gridTitleWidth, usePriorityGrid, type PriorityGridProps,
} from './priority-grid-shared';
import { useTheme } from '../theme/theme-provider';
import { Text } from './text';

type GridItem = { kind: 'club-header' } | { kind: 'row'; row: PriorityRow };

const STICKY_HEADER_INDICES = [0];
const CLUB_HEADER_ITEM: GridItem = { kind: 'club-header' };

// The same grid as the web one, drawing only the rows in view.
export function NativePriorityGridView({ matrix, clubNameFor, titleFor, hiddenTitleIds, sort, clubActions, titleActions }: PriorityGridProps) {
  const { colors } = useTheme();
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const titleWidth = gridTitleWidth(viewport.width);
  const { activeClub, activeTitle, sorted } = usePriorityGrid(matrix, hiddenTitleIds, sort);
  const contentWidth = titleWidth + sorted.clubIds.length * GRID_CELL_WIDTH;
  const [scrollX] = useState(() => new Animated.Value(0));
  const onScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true }), [scrollX]);

  const data = useMemo<GridItem[]>(() => [CLUB_HEADER_ITEM, ...sorted.rows.map((row) => ({ kind: 'row' as const, row }))], [sorted]);
  const extraData = useMemo(() => ({ activeClub, activeTitle, colors }), [activeClub, activeTitle, colors]);

  const renderItem = useCallback(({ item }: { item: GridItem }) => {
    if (item.kind === 'club-header') {
      return <View style={{ flexDirection: 'row', width: contentWidth, height: GRID_HEADER_HEIGHT, backgroundColor: colors.background }}>
        <Animated.View style={{ width: titleWidth, height: GRID_HEADER_HEIGHT, zIndex: 1, justifyContent: 'flex-end', paddingBottom: 6,
          backgroundColor: colors.background, borderRightWidth: 1, borderBottomWidth: 1, borderColor: colors.border,
          transform: [{ translateX: scrollX }] }}>
          <Text style={{ fontWeight: '700', fontSize: 12, color: colors.muted }}>Title</Text>
        </Animated.View>
        {sorted.clubIds.map((clubId) => <ClubHeaderCell key={clubId} name={clubNameFor(clubId)}
          direction={activeClub?.id === clubId ? activeClub.direction : null} actions={clubActions(clubId)} />)}
      </View>;
    }
    const { row } = item;
    const title = titleFor(row.titleId);
    return <View style={{ flexDirection: 'row', width: contentWidth, height: GRID_ROW_HEIGHT }}>
      <Animated.View style={{ width: titleWidth, height: GRID_ROW_HEIGHT, zIndex: 1, backgroundColor: colors.background, transform: [{ translateX: scrollX }] }}>
        <TitleCell title={title} row={row} direction={activeTitle?.id === row.titleId ? activeTitle.direction : null} actions={titleActions(row.titleId)} />
      </Animated.View>
      {row.cells.map((cell) => <PriorityCellView key={cell.clubId} cell={cell}
        titleName={title?.name ?? 'Unavailable title'} clubName={clubNameFor(cell.clubId)} />)}
    </View>;
  }, [activeClub, activeTitle, clubActions, clubNameFor, colors, contentWidth, scrollX, sorted.clubIds, titleActions, titleFor, titleWidth]);

  return <View style={{ flex: 1 }} onLayout={(event) => { const { width, height } = event.nativeEvent.layout; setViewport({ width, height }); }}>
    {viewport.height > 0 && <Animated.ScrollView horizontal showsHorizontalScrollIndicator scrollEventThrottle={16} onScroll={onScroll} style={{ height: viewport.height }}>
      <FlashList style={{ width: contentWidth, height: viewport.height }}
        data={data}
        renderItem={renderItem}
        keyExtractor={(item) => item.kind === 'club-header' ? 'club-header' : item.row.titleId}
        getItemType={(item) => item.kind}
        extraData={extraData}
        stickyHeaderIndices={STICKY_HEADER_INDICES} />
    </Animated.ScrollView>}
  </View>;
}
