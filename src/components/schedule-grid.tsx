import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { TitleCover } from './title-cover';
import { Action } from './ui';
import { SCHEDULE_CLUB_WIDTH, SCHEDULE_CELL_LABEL_HEIGHT, SCHEDULE_ROW_GAP, scheduleCoverHeight, scheduleGridSizing, scheduleRowHeight } from './schedule-layout';
import { FadeCell, HighlightPath, useReduceMotion, type HighlightStop } from './schedule-highlight';
import { highlightedGrid, type ScheduleGrid as ScheduleGridData, type GridCell } from '../domain/cycle-overview';
import type { Assignment, Title } from '../domain/model';
import { useTheme } from '../theme/theme-provider';
import { Text } from './text';


interface ScheduleGridProps {
  grid: ScheduleGridData;
  wide: boolean;
  clubNameFor: (clubId: string) => string;
  titleFor: (assignment: Assignment) => Title | undefined;
  expandedId: string | null;
  showProblems: boolean;
  onToggle: (assignmentId: string) => void;
  renderDetail: (assignment: Assignment) => React.ReactNode;
  selectedSlotId?: string | null;
  onSelectSlot?: (slotId: string) => void;
  onAddSlot?: (clubId: string, month: string) => void;
  onGenerateClub?: (clubId: string) => void;
  clubActionsDisabled?: boolean;
  priorityFor?: (clubId: string, titleId: string) => number | null;
  clubResult?: { clubId: string; text: string; problems: string[] } | null;
  clubSummaryFor?: (clubId: string) => string;
  onHideClub?: (clubId: string) => void;
  sharedLayout?: boolean;
  highlightTitleId?: string | null;
  // Meetings that differ from the published schedule, marked on their cells.
  changedSlotIds?: ReadonlySet<string>;
}

export function ScheduleGridView({ grid, wide, clubNameFor, titleFor, expandedId, showProblems, onToggle, renderDetail, selectedSlotId, onSelectSlot, onAddSlot, onGenerateClub, clubActionsDisabled = false, priorityFor, clubResult = null, clubSummaryFor, onHideClub, sharedLayout = false, highlightTitleId = null, changedSlotIds }: ScheduleGridProps) {
  const { colors } = useTheme();
  const [containerWidth, setContainerWidth] = useState(0);
  const [detailHeight, setDetailHeight] = useState(0);
  const reduceMotion = useReduceMotion();
  const { cellWidth, gap } = scheduleGridSizing(containerWidth, wide);
  if (grid.rows.length === 0) return null;
  const highlighting = !!highlightTitleId;
  const isMatch = (cell: GridCell) => highlighting && !!cell.assignment && titleFor(cell.assignment)?.id === highlightTitleId;
  const highlight = highlighting ? highlightedGrid(grid.rows, (row) => row.cells, isMatch, (cell) => cell.assignment?.meeting) : null;
  const rows = highlight?.rows ?? grid.rows;
  const expandedCellFor = (row: ScheduleGridData['rows'][number]) => row.cells.find((cell) => cell.assignment && cell.assignment.id === expandedId);
  const cellsFor = (row: ScheduleGridData['rows'][number]) => row.cells.map((cell) => <FadeCell key={cell.month} dimmed={highlighting && !isMatch(cell)} reduceMotion={reduceMotion}
    style={{ width: cellWidth, marginRight: wide && cell === row.cells[row.cells.length - 1] ? 0 : gap }}>
    <GridCellView cell={cell} title={cell.assignment ? titleFor(cell.assignment) : undefined} cellWidth={cellWidth}
      priority={priorityFor && cell.assignment ? priorityFor(row.clubId, titleFor(cell.assignment)?.id ?? '') : undefined}
      expanded={cell.assignment ? cell.assignment.id === expandedId : !!onSelectSlot && cell.slot?.id === selectedSlotId}
      showProblems={showProblems} onToggle={onToggle} onSelectSlot={onSelectSlot}
      onAddSlot={onAddSlot ? () => onAddSlot(row.clubId, cell.month) : undefined} clubName={clubNameFor(row.clubId)}
      changed={!!cell.slot && !!changedSlotIds?.has(cell.slot.id)} />
  </FadeCell>);
  const clubColumn = (row: ScheduleGridData['rows'][number]) => <View style={{ width: SCHEDULE_CLUB_WIDTH, paddingRight: 8 }}>
    <Text numberOfLines={3} style={{ fontWeight: '600', lineHeight: 17 }}>{clubNameFor(row.clubId)}</Text>
    {clubSummaryFor && <Text style={{ fontSize: 12, lineHeight: 16, color: colors.muted }}>{clubSummaryFor(row.clubId)}</Text>}
    {onHideClub && <View style={{ marginTop: 6, alignSelf: 'flex-start' }}>
      <Action title="Hide" accessibilityLabel={`Hide ${clubNameFor(row.clubId)}`} disabled={clubActionsDisabled} onPress={() => onHideClub(row.clubId)} />
    </View>}
    {onGenerateClub && <View style={{ marginTop: 6, alignSelf: 'flex-start' }}>
      <Action title="Generate assignments" accessibilityLabel={`Generate assignments for ${clubNameFor(row.clubId)}`}
        disabled={clubActionsDisabled} onPress={() => onGenerateClub(row.clubId)} />
    </View>}
    {clubResult?.clubId === row.clubId && <View style={{ marginTop: 6 }}>
      <Text style={{ color: colors.text }}>{clubResult.text}</Text>
      {clubResult.problems.map((problem, index) => <Text key={`${problem}-${index}`} style={{ color: colors.dangerText }}>{problem}</Text>)}
    </View>}
  </View>;
  const detail = (row: ScheduleGridData['rows'][number]) => {
    const expandedCell = expandedCellFor(row);
    return expandedCell?.assignment ? <View style={{ marginLeft: SCHEDULE_CLUB_WIDTH }}>{renderDetail(expandedCell.assignment)}</View> : null;
  };

  if (!sharedLayout) {
    return <View onLayout={(event) => setContainerWidth(event.nativeEvent.layout.width)}>
      {grid.rows.map((row) => <View key={row.clubId} style={{ marginBottom: SCHEDULE_ROW_GAP }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          {clubColumn(row)}
          <ScrollView horizontal showsHorizontalScrollIndicator style={wide ? { flex: 1, minWidth: 0 } : undefined}>
            <View style={{ flexDirection: 'row' }}>{cellsFor(row)}</View>
          </ScrollView>
        </View>
        {detail(row)}
      </View>)}
    </View>;
  }

  const rowHeight = scheduleRowHeight(cellWidth);
  const coverHeight = scheduleCoverHeight(cellWidth);
  const columnStep = cellWidth + gap;
  const contentWidth = grid.months.length * columnStep;
  const rowStep = rowHeight + SCHEDULE_ROW_GAP;
  const expandedRowIndex = rows.findIndex((row) => !!expandedCellFor(row));
  const expandedAssignment = expandedRowIndex >= 0 ? expandedCellFor(rows[expandedRowIndex])?.assignment : undefined;
  const detailOffset = expandedAssignment ? detailHeight : 0;
  const rowTop = (index: number) => index * rowStep + (expandedAssignment && index > expandedRowIndex ? detailOffset : 0);
  const contentHeight = rows.length * rowStep + detailOffset;
  const stops: HighlightStop[] = [];
  highlight?.stops.forEach(({ row, column }) => stops.push({
    x: column * columnStep + cellWidth / 2,
    y: rowTop(row) + SCHEDULE_CELL_LABEL_HEIGHT + coverHeight / 2,
  }));
  return <View onLayout={(event) => setContainerWidth(event.nativeEvent.layout.width)}>
    {highlighting && rows.length === 0 && <Text style={{ color: colors.muted, marginBottom: 12 }}>No meetings use this title in the selected cycle.</Text>}
    <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
      <View>
        {rows.map((row, index) => <React.Fragment key={row.clubId}>
          <View style={{ height: rowHeight, marginBottom: SCHEDULE_ROW_GAP }}>{clubColumn(row)}</View>
          {index === expandedRowIndex && expandedAssignment && <View style={{ height: detailOffset }} />}
        </React.Fragment>)}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator style={wide ? { flex: 1, minWidth: 0 } : undefined}>
        <View style={{ width: contentWidth, height: contentHeight }}>
          {rows.map((row, index) => <React.Fragment key={row.clubId}>
            <View style={{ flexDirection: 'row', height: rowHeight, marginBottom: SCHEDULE_ROW_GAP }}>{cellsFor(row)}</View>
            {index === expandedRowIndex && expandedAssignment && <View key={expandedAssignment.id}
              onLayout={(event) => setDetailHeight(event.nativeEvent.layout.height)}
              style={{ width: Math.max(0, containerWidth - SCHEDULE_CLUB_WIDTH) }}>
              {renderDetail(expandedAssignment)}
            </View>}
          </React.Fragment>)}
          {stops.length > 0 && <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
            <HighlightPath key={highlightTitleId} stops={stops} width={contentWidth} height={contentHeight} reduceMotion={reduceMotion} />
          </View>}
        </View>
      </ScrollView>
    </View>
  </View>;
}


// The month, plus a marker when the meeting differs from the published schedule.
function MonthLabel({ month, changed }: { month: string; changed: boolean }) {
  const { colors } = useTheme();
  return <Text style={{ fontSize: 11, lineHeight: 15, color: colors.muted, marginBottom: 4 }}>{month}{changed ? <Text style={{ color: colors.purpleText, fontWeight: '700' }}> · changed</Text> : null}</Text>;
}

function GridCellView({ cell, title, cellWidth, priority, expanded, showProblems, onToggle, onSelectSlot, onAddSlot, clubName, changed = false }: {
  cell: GridCell;
  title: Title | undefined;
  cellWidth: number;
  priority?: number | null;
  expanded: boolean;
  showProblems: boolean;
  onToggle: (assignmentId: string) => void;
  onSelectSlot?: (slotId: string) => void;
  onAddSlot?: () => void;
  clubName: string;
  changed?: boolean;
}) {
  const { colors } = useTheme();
  const cellStyle = { width: cellWidth };
  const coverHeight = scheduleCoverHeight(cellWidth);
  if (!cell.slot) {
    const body = <>
      <Text style={{ fontSize: 11, lineHeight: 15, color: colors.muted, marginBottom: 4 }}>{cell.month}</Text>
      <View style={{ height: coverHeight, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center' }}>{onAddSlot ? 'No meeting · tap to add' : '—'}</Text>
      </View>
    </>;
    return onAddSlot
      ? <Pressable style={cellStyle} accessibilityRole="button" accessibilityLabel={`${clubName}, ${cell.month}, no meeting. Add a meeting`} onPress={onAddSlot}>{body}</Pressable>
      : <View style={cellStyle} accessibilityLabel={`${cell.month}, no meeting in this month`}>{body}</View>;
  }
  if (!cell.assignment || !title) {
    const unavailable = !!cell.assignment;
    const changedText = changed ? ', changed in draft' : '';
    const content = <>
      <MonthLabel month={cell.month} changed={changed} />
      <View style={{ height: coverHeight, borderRadius: 6, borderWidth: expanded ? 2 : 1, borderStyle: 'dashed', borderColor: expanded ? colors.primaryText : colors.controlBorder, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.muted, textAlign: 'center', fontSize: 12 }}>{unavailable ? 'Unavailable title' : onSelectSlot ? 'Not assigned · tap to choose a title' : 'Not assigned'}</Text>
      </View>
    </>;
    if (cell.assignment) return <Pressable style={cellStyle} accessibilityRole="button" accessibilityLabel={`${clubName}, ${cell.month}, unavailable title${changedText}`} accessibilityState={{ expanded }} onPress={() => onToggle(cell.assignment!.id)}>{content}</Pressable>;
    return onSelectSlot
      ? <Pressable style={cellStyle} accessibilityRole="button" accessibilityLabel={`${clubName}, ${cell.month}, not assigned${changedText}`} accessibilityState={{ selected: expanded }} onPress={() => onSelectSlot(cell.slot!.id)}>{content}</Pressable>
      : <View style={cellStyle} accessibilityLabel={`${cell.month}, not yet assigned`}>{content}</View>;
  }
  const clash = showProblems && !!cell.problem;
  const assignment = cell.assignment;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${clubName}, ${title.name}, ${cell.month}${priority === undefined ? '' : priority === null ? ', unranked' : `, priority ${priority}`}${clash ? ', needs review' : ''}${changed ? ', changed in draft' : ''}`}
    accessibilityState={{ expanded }} onPress={() => onToggle(assignment.id)} style={cellStyle}>
    <MonthLabel month={cell.month} changed={changed} />
    <View style={{ borderRadius: 6, borderWidth: 2, borderColor: clash ? colors.dangerText : expanded ? colors.primaryText : 'transparent', overflow: 'hidden' }}>
      <TitleCover coverUrl={title.coverUrl} isbn={title.isbn} style={{ width: cellWidth - 4, height: coverHeight, marginRight: 0, marginBottom: 0 }} />
      {priority !== undefined && <View style={{ position: 'absolute', top: 4, right: 4, minWidth: 22, height: 22, paddingHorizontal: 4, borderRadius: 11, backgroundColor: colors.overlay, boxShadow: colors.shadowOverlay, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.text, fontWeight: '700', fontSize: 12 }}>{priority === null ? '—' : `#${priority}`}</Text>
      </View>}
      {clash && <View style={{ position: 'absolute', top: 4, left: 4, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.onDanger, fontWeight: '700', fontSize: 12 }}>!</Text>
      </View>}
    </View>
    <Text numberOfLines={2} style={{ fontSize: 11, lineHeight: 14, fontWeight: '600', marginTop: 4 }}>{title.name}</Text>
  </Pressable>;
}
