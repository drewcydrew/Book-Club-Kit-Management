import React, { useMemo } from 'react';
import { View, type TextStyle, type ViewStyle } from 'react-native';
import { formatMonth } from '../domain/assignment-issue';
import { sortPriorityMatrix, type PriorityCell, type PriorityMatrix, type PriorityRow, type PrioritySort } from '../domain/cycle-overview';
import type { Title } from '../domain/model';
import { makeStyles } from '../theme/make-styles';
import { useTheme } from '../theme/theme-provider';
import type { ThemeColors } from '../theme/tokens';
import { Icon } from './icon';
import { MenuArea, type MenuItem } from './menu';
import { Text } from './text';
import { TitleCover } from './title-cover';

export const GRID_CELL_WIDTH = 88;
export const GRID_ROW_HEIGHT = 64;
export const GRID_HEADER_HEIGHT = 62;

export function gridTitleWidth(width: number): number {
  return Math.min(270, Math.max(160, Math.floor(width * 0.42)));
}

export type GridSort = { club: PrioritySort | null; title: PrioritySort | null };

export function nextSort(current: PrioritySort | null, id: string): PrioritySort {
  return { id, direction: current?.id === id && current.direction === 'ascending' ? 'descending' : 'ascending' };
}

export interface PriorityGridProps {
  matrix: PriorityMatrix;
  clubNameFor: (clubId: string) => string;
  titleFor: (titleId: string) => Title | undefined;
  hiddenTitleIds: readonly string[];
  sort: GridSort;
  clubActions: (clubId: string) => MenuItem[];
  titleActions: (titleId: string) => MenuItem[];
}

export function usePriorityGrid(matrix: PriorityMatrix, hiddenTitleIds: readonly string[], sort: GridSort) {
  const visibleMatrix = useMemo(() => ({ ...matrix, rows: matrix.rows.filter((row) => !hiddenTitleIds.includes(row.titleId)) }), [matrix, hiddenTitleIds]);
  const activeClub = sort.club && matrix.clubIds.includes(sort.club.id) ? sort.club : null;
  const activeTitle = sort.title && visibleMatrix.rows.some((row) => row.titleId === sort.title?.id) ? sort.title : null;
  const sorted = useMemo(() => sortPriorityMatrix(visibleMatrix, activeClub, activeTitle), [visibleMatrix, activeClub, activeTitle]);
  return { activeClub, activeTitle, sorted };
}

// Stronger colours for higher ranks, in the same three bands as the HTML export.
export function rankTint(colors: ThemeColors, rank: number): { box: ViewStyle; text: TextStyle } {
  if (rank <= 3) return { box: { backgroundColor: colors.primary }, text: { color: colors.onPrimary } };
  if (rank <= 6) return { box: { backgroundColor: colors.primarySoft }, text: { color: colors.primaryText } };
  return { box: { backgroundColor: colors.sunken }, text: { color: colors.muted } };
}

const sortArrow = (direction: PrioritySort['direction'] | null | undefined) => direction ? (direction === 'ascending' ? ' ↑' : ' ↓') : '';
const sortText = (direction: PrioritySort['direction'] | null | undefined) => direction ? `, sorted ${direction}` : '';

export function TitleCell({ title, row, direction, actions }: { title: Title | undefined; row: PriorityRow; direction: PrioritySort['direction'] | null; actions: MenuItem[] }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const name = title?.name ?? 'Unavailable title';
  const clubs = row.rankedClubCount === 1 ? '1 club' : `${row.rankedClubCount} clubs`;
  return <MenuArea label={`${name}, ranked by ${clubs}${sortText(direction)}. Title actions`} items={actions} style={styles.title}>
    <TitleCover coverUrl={title?.coverUrl} isbn={title?.isbn ?? ''} style={styles.cover} />
    <View style={styles.titleText}>
      <Text numberOfLines={2} style={styles.name}>{name}{sortArrow(direction)}</Text>
      <Text numberOfLines={1} style={styles.detail}>{clubs}</Text>
    </View>
    <Icon name="chevronDown" size={13} color={colors.muted} />
  </MenuArea>;
}

export function ClubHeaderCell({ name, direction, actions }: { name: string; direction: PrioritySort['direction'] | null; actions: MenuItem[] }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return <MenuArea label={`${name}${sortText(direction)}. Club actions`} items={actions} style={styles.club}>
    <Text numberOfLines={4} style={[styles.clubName, direction && { color: colors.primaryText }]}>{name}{sortArrow(direction)}</Text>
    <Icon name="chevronDown" size={13} color={colors.muted} />
  </MenuArea>;
}

export const PriorityCellView = React.memo(function PriorityCellView({ cell, titleName, clubName }: { cell: PriorityCell; titleName: string; clubName: string }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const tint = cell.rank === null ? null : rankTint(colors, cell.rank);
  const label = `${clubName}, ${titleName}, ${cell.rank === null ? 'not ranked' : `rank ${cell.rank}`}${cell.assignment ? ', assigned' : ''}${cell.month ? `, scheduled ${formatMonth(cell.month)}` : ''}`;
  return <View style={styles.cell} accessible accessibilityLabel={label}>
    {tint ? <View style={[styles.rank, tint.box]}><Text style={[styles.rankText, tint.text]}>{cell.rank}</Text></View>
      : !cell.assignment && <Text style={styles.unranked}>·</Text>}
    {cell.assignment && <Text numberOfLines={1} style={styles.month}>{cell.month ? formatMonth(cell.month).slice(0, 3) : 'Scheduled'}</Text>}
  </View>;
});

const useStyles = makeStyles((colors) => ({
  title: { height: GRID_ROW_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 8, borderBottomWidth: 1, borderRightWidth: 1, borderColor: colors.border },
  cover: { width: 34, height: 51, marginRight: 0, borderRadius: 3 },
  titleText: { flex: 1, minWidth: 0 },
  name: { fontSize: 13, lineHeight: 17, fontWeight: '600' },
  detail: { fontSize: 12, lineHeight: 16, color: colors.muted },
  club: { width: GRID_CELL_WIDTH, height: GRID_HEADER_HEIGHT, flexDirection: 'row', alignItems: 'flex-end', gap: 2, paddingHorizontal: 5, paddingBottom: 6, borderBottomWidth: 1, borderRightWidth: 1, borderColor: colors.border },
  clubName: { flex: 1, fontSize: 11, lineHeight: 13, fontWeight: '600' },
  cell: { width: GRID_CELL_WIDTH, height: GRID_ROW_HEIGHT, alignItems: 'center', justifyContent: 'center', gap: 2, borderBottomWidth: 1, borderRightWidth: 1, borderColor: colors.border },
  rank: { minWidth: 36, height: 26, borderRadius: 6, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  rankText: { fontSize: 14, lineHeight: 18, fontWeight: '700' },
  unranked: { color: colors.controlBorder },
  month: { fontSize: 11, lineHeight: 14, fontWeight: '600', color: colors.purpleText },
}));
