import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { makeStyles } from '../theme/make-styles';
import { ClubHeaderCell, GRID_CELL_WIDTH, GRID_HEADER_HEIGHT, GRID_ROW_HEIGHT, PriorityCellView, TitleCell, gridTitleWidth, usePriorityGrid, type PriorityGridProps } from './priority-grid-shared';
import { StickyGrid } from './sticky-grid';
import { Text } from './text';

// Every club's ranking of every title. Club names and titles stay in view while it scrolls.
export const PriorityGridView = React.memo(function PriorityGridView({ matrix, clubNameFor, titleFor, hiddenTitleIds, sort, clubActions, titleActions }: PriorityGridProps) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const { activeClub, activeTitle, sorted } = usePriorityGrid(matrix, hiddenTitleIds, sort);
  const rows = useMemo(() => sorted.rows.map((row) => ({
    key: row.titleId, height: GRID_ROW_HEIGHT,
    first: <TitleCell title={titleFor(row.titleId)} row={row} direction={activeTitle?.id === row.titleId ? activeTitle.direction : null} actions={titleActions(row.titleId)} />,
    cells: row.cells.map((cell) => <PriorityCellView key={cell.clubId} cell={cell} titleName={titleFor(row.titleId)?.name ?? 'Unavailable title'} clubName={clubNameFor(cell.clubId)} />),
  })), [sorted, titleFor, activeTitle, titleActions, clubNameFor]);
  return <View style={styles.fill} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
    {width > 0 && <StickyGrid firstWidth={gridTitleWidth(width)} contentWidth={sorted.clubIds.length * GRID_CELL_WIDTH} headerHeight={GRID_HEADER_HEIGHT} rows={rows}
      corner={<View style={styles.corner}><Text style={styles.heading}>Title</Text></View>}
      header={sorted.clubIds.map((clubId) => <ClubHeaderCell key={clubId} name={clubNameFor(clubId)} direction={activeClub?.id === clubId ? activeClub.direction : null} actions={clubActions(clubId)} />)} />}
  </View>;
});

const useStyles = makeStyles((colors) => ({
  fill: { flex: 1, minHeight: 0 },
  corner: { height: GRID_HEADER_HEIGHT, justifyContent: 'flex-end', paddingBottom: 6, borderBottomWidth: 1, borderRightWidth: 1, borderColor: colors.border },
  heading: { fontSize: 12, lineHeight: 16, fontWeight: '700', color: colors.muted },
}));
