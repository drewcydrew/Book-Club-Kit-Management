import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from './icon';
import { OverflowMenu, type MenuItem } from './menu';
import { TitleCover } from './title-cover';
import { StickyGrid } from './sticky-grid';
import { SCHEDULE_HEADER_HEIGHT, scheduleClubWidth, scheduleCoverHeight, scheduleGridSizing, scheduleRowGap, scheduleRowHeight, scheduleShowsCover, scheduleStop, type ScheduleDensity } from './schedule-layout';
import { FadeCell, HighlightPath, useReduceMotion } from './schedule-highlight';
import { highlightedGrid, type ScheduleGrid as ScheduleGridData, type GridCell } from '../domain/cycle-overview';
import { formatMonth } from '../domain/assignment-issue';
import type { Assignment, Title } from '../domain/model';
import { makeStyles } from '../theme/make-styles';
import { useTheme } from '../theme/theme-provider';
import { radius } from '../theme/tokens';
import { Text } from './text';

interface ScheduleGridProps {
  grid: ScheduleGridData;
  wide: boolean;
  density: ScheduleDensity;
  clubNameFor: (clubId: string) => string;
  titleFor: (assignment: Assignment) => Title | undefined;
  // Opens an assigned meeting's details.
  onOpen: (assignment: Assignment) => void;
  onSelectSlot?: (slotId: string) => void;
  onAddSlot?: (clubId: string, month: string) => void;
  priorityFor: (clubId: string, titleId: string) => number | null;
  clubSummaryFor: (clubId: string) => string;
  clubActions: (clubId: string) => MenuItem[];
  highlightTitleId: string | null;
  // Meetings that differ from the published schedule, marked on their cells.
  changedSlotIds: ReadonlySet<string>;
  // Meetings to outline, for example the ones in a chosen conflict.
  markedSlotIds: ReadonlySet<string>;
  // Brings a meeting into view. Change `key` to do it again.
  target: { slotId: string; key: string } | null;
}

export function ScheduleGridView({ grid, wide, density, clubNameFor, titleFor, onOpen, onSelectSlot, onAddSlot, priorityFor, clubSummaryFor, clubActions, highlightTitleId, changedSlotIds, markedSlotIds, target }: ScheduleGridProps) {
  const styles = useStyles();
  const [containerWidth, setContainerWidth] = useState(0);
  const reduceMotion = useReduceMotion();
  const { cellWidth, gap } = scheduleGridSizing(containerWidth, wide, density);
  const clubWidth = scheduleClubWidth(wide);
  const isMatch = (cell: GridCell) => !!highlightTitleId && !!cell.assignment && titleFor(cell.assignment)?.id === highlightTitleId;
  const highlight = highlightTitleId ? highlightedGrid(grid.rows, (row) => row.cells, isMatch, (cell) => cell.assignment?.meeting) : null;
  const rows = highlight?.rows ?? grid.rows;
  const rowHeight = scheduleRowHeight(cellWidth, density);
  const rowStep = rowHeight + scheduleRowGap(density);
  const contentWidth = grid.months.length * (cellWidth + gap);
  const stopAt = (column: number, row: number) => scheduleStop(column, row, cellWidth, gap, density);
  const stops = highlight?.stops.map(({ row, column }) => stopAt(column, row)) ?? [];

  const targetRow = target ? rows.findIndex((row) => row.cells.some((cell) => cell.slot?.id === target.slotId)) : -1;
  const targetColumn = targetRow >= 0 ? rows[targetRow].cells.findIndex((cell) => cell.slot?.id === target?.slotId) : -1;

  if (rows.length === 0) return <Text style={styles.muted}>{highlightTitleId ? 'No meetings use this title in the selected cycle.' : 'No clubs to show.'}</Text>;
  return <StickyGrid firstWidth={clubWidth} contentWidth={contentWidth} headerHeight={SCHEDULE_HEADER_HEIGHT} onViewportWidth={setContainerWidth}
    target={target && targetRow >= 0 ? { key: target.key, ...stopAt(targetColumn, targetRow) } : null}
    corner={<Text style={styles.heading}>Club</Text>}
    header={grid.months.map((month) => <View key={month} style={{ width: cellWidth, marginRight: gap }}>
      <Text numberOfLines={1} accessibilityLabel={formatMonth(month)} style={styles.heading}>{monthHeading(month, grid.months)}</Text>
    </View>)}
    overlay={stops.length > 0 && <HighlightPath key={highlightTitleId} stops={stops} width={contentWidth} height={rows.length * rowStep} reduceMotion={reduceMotion} />}
    rows={rows.map((row) => ({
      key: row.clubId, height: rowStep,
      first: <View style={styles.club}>
        <View style={styles.clubText}>
          <Text numberOfLines={density === 'compact' ? 1 : 3} style={styles.clubName}>{clubNameFor(row.clubId)}</Text>
          <Text numberOfLines={density === 'compact' ? 1 : 2} style={styles.summary}>{clubSummaryFor(row.clubId)}</Text>
        </View>
        <OverflowMenu label={`Actions for ${clubNameFor(row.clubId)}`} items={clubActions(row.clubId)} />
      </View>,
      cells: row.cells.map((cell) => <FadeCell key={cell.month} dimmed={!!highlightTitleId && !isMatch(cell)} reduceMotion={reduceMotion} style={{ width: cellWidth, marginRight: gap }}>
        <GridCellView cell={cell} title={cell.assignment ? titleFor(cell.assignment) : undefined} cellWidth={cellWidth} density={density} clubName={clubNameFor(row.clubId)}
          priority={cell.assignment ? priorityFor(row.clubId, titleFor(cell.assignment)?.id ?? '') : null}
          marked={!!cell.slot && markedSlotIds.has(cell.slot.id)} changed={!!cell.slot && changedSlotIds.has(cell.slot.id)}
          onOpen={onOpen} onSelectSlot={onSelectSlot} onAddSlot={onAddSlot ? () => onAddSlot(row.clubId, cell.month) : undefined} />
      </FadeCell>),
    }))} />;
}

// "Jan", with the year added where a cycle crosses into another one.
function monthHeading(month: string, months: readonly string[]): string {
  const name = formatMonth(month).slice(0, 3);
  return new Set(months.map((item) => item.slice(0, 4))).size > 1 ? `${name} ${month.slice(2, 4)}` : name;
}

function GridCellView({ cell, title, cellWidth, density, priority, marked, changed, onOpen, onSelectSlot, onAddSlot, clubName }: {
  cell: GridCell; title: Title | undefined; cellWidth: number; density: ScheduleDensity; priority: number | null;
  marked: boolean; changed: boolean; clubName: string;
  onOpen: (assignment: Assignment) => void; onSelectSlot?: (slotId: string) => void; onAddSlot?: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [hovered, setHovered] = useState(false);
  const hover = { onHoverIn: () => setHovered(true), onHoverOut: () => setHovered(false) };
  const compact = density === 'compact';
  const coverHeight = scheduleCoverHeight(cellWidth, density);
  const height = compact ? scheduleRowHeight(cellWidth, density) : coverHeight;
  const month = formatMonth(cell.month);
  const changedText = changed ? ', changed in draft' : '';
  const changedDot = changed && <View style={[styles.changed, compact && styles.compactChanged]} />;

  if (!cell.slot) {
    if (!onAddSlot) return <View style={[styles.none, { height }]} accessibilityLabel={`${month}, no meeting`}><Text style={styles.muted}>—</Text></View>;
    return <Pressable {...hover} accessibilityRole="button" accessibilityLabel={`${clubName}, ${month}, no meeting. Add a meeting`} onPress={onAddSlot}
      style={[styles.none, { height }, hovered && styles.noneHovered]}><Icon name="plus" size={16} color={hovered ? colors.primaryText : colors.controlBorder} /></Pressable>;
  }
  if (!cell.assignment || !title) {
    const { assignment, slot } = cell;
    const label = assignment ? 'Unavailable title' : 'Not assigned';
    const open = assignment ? () => onOpen(assignment) : onSelectSlot ? () => onSelectSlot(slot.id) : undefined;
    return <Pressable {...hover} disabled={!open} accessibilityRole="button" accessibilityLabel={`${clubName}, ${month}, ${label.toLowerCase()}${changedText}`} onPress={open}
      style={[styles.empty, { height }, hovered && styles.noneHovered, marked && styles.marked]}>
      <Text style={styles.emptyText}>{label}</Text>{changedDot}
    </Pressable>;
  }
  const { assignment } = cell;
  const clash = !!cell.problem;
  const label = `${clubName}, ${title.name}, ${month}${priority === null ? ', unranked' : `, priority ${priority}`}${clash ? ', needs review' : ''}${changedText}`;
  if (compact) return <Pressable {...hover} accessibilityRole="button" accessibilityLabel={label} onPress={() => onOpen(assignment)}
    style={[styles.compact, { height }, clash && styles.compactClash, hovered && styles.compactHovered, marked && styles.marked]}>
    {scheduleShowsCover(cellWidth, density) && <TitleCover coverUrl={title.coverUrl} isbn={title.isbn} style={{ width: 28, height: coverHeight, marginRight: 0 }} />}
    <View style={styles.compactText}>
      <Text numberOfLines={2} style={styles.compactTitle}>{title.name}</Text>
      <Text numberOfLines={1} style={[styles.compactRank, clash && { color: colors.dangerText }]}>{clash ? '! ' : ''}{priority === null ? 'Unranked' : `#${priority}`}</Text>
    </View>
    {changedDot}
  </Pressable>;
  return <Pressable {...hover} accessibilityRole="button" accessibilityLabel={label} onPress={() => onOpen(assignment)}>
    <View style={[styles.cover, clash && styles.coverClash, hovered && styles.coverHovered, marked && styles.marked]}>
      <TitleCover coverUrl={title.coverUrl} isbn={title.isbn} style={{ width: cellWidth - 4, height: coverHeight - 4, marginRight: 0, marginBottom: 0 }} />
      <View style={styles.rank}><Text style={styles.rankText}>{priority === null ? '—' : `#${priority}`}</Text></View>
      {clash && <View style={styles.clash}><Text style={styles.clashText}>!</Text></View>}
      {changedDot}
    </View>
    <Text numberOfLines={2} style={styles.title}>{title.name}</Text>
  </Pressable>;
}

const useStyles = makeStyles((colors) => ({
  heading: { fontSize: 12, lineHeight: SCHEDULE_HEADER_HEIGHT, fontWeight: '700', color: colors.muted },
  muted: { color: colors.muted },
  club: { flexDirection: 'row', alignItems: 'flex-start', paddingRight: 4 },
  clubText: { flex: 1, minWidth: 0, paddingTop: 2 },
  clubName: { fontWeight: '600', fontSize: 14, lineHeight: 18 },
  summary: { fontSize: 12, lineHeight: 16, color: colors.muted },
  none: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.small },
  noneHovered: { backgroundColor: colors.hover },
  empty: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.small, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.controlBorder, padding: 4 },
  emptyText: { color: colors.muted, fontSize: 12, textAlign: 'center' },
  cover: { borderRadius: radius.small, borderWidth: 2, borderColor: 'transparent', overflow: 'hidden' },
  coverHovered: { borderColor: colors.primaryText },
  coverClash: { borderColor: colors.dangerText },
  marked: { borderStyle: 'solid', borderWidth: 2, borderColor: colors.primaryText, boxShadow: `0 0 0 3px ${colors.primaryText}` },
  rank: { position: 'absolute', top: 4, right: 4, minWidth: 22, height: 22, paddingHorizontal: 4, borderRadius: 11, backgroundColor: colors.overlay, boxShadow: colors.shadowOverlay, alignItems: 'center', justifyContent: 'center' },
  rankText: { fontWeight: '700', fontSize: 12 },
  clash: { position: 'absolute', top: 4, left: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
  clashText: { color: colors.onDanger, fontWeight: '700', fontSize: 12 },
  changed: { position: 'absolute', bottom: 5, right: 5, width: 12, height: 12, borderRadius: 6, backgroundColor: colors.purpleText, borderWidth: 2, borderColor: colors.surface },
  compactChanged: { top: 3, bottom: undefined, right: 3, width: 10, height: 10 },
  title: { fontSize: 11, lineHeight: 14, fontWeight: '600', marginTop: 3 },
  compact: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4, borderRadius: radius.small, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  compactHovered: { backgroundColor: colors.hover },
  compactClash: { borderColor: colors.dangerText },
  compactText: { flex: 1, minWidth: 0 },
  compactTitle: { fontSize: 11, lineHeight: 14, fontWeight: '600' },
  compactRank: { fontSize: 11, lineHeight: 14, color: colors.muted },
}));
