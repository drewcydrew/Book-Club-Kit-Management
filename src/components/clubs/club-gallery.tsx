import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, type DimensionValue, type ScrollViewInstance } from 'react-native';
import { makeStyles } from '../../theme/make-styles';
import { radius } from '../../theme/tokens';
import { cardColumns } from '../list-view';
import { Text } from '../text';
import { TitleCover } from '../title-cover';
import { clubRowLabel, type ClubRow } from './club-table';

const COVERS = 4;

// Every club as a card. Selecting one opens its details.
export function ClubGallery({ rows, selectedId, onSelect, empty }: { rows: ClubRow[]; selectedId: string | null; onSelect: (clubId: string) => void; empty: string }) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const columns = cardColumns(width, 270);
  const cardWidth: DimensionValue = `${100 / columns}%`;
  const scroll = useRef<ScrollViewInstance>(null);
  const heights = useRef({ view: 0, content: 0 });
  // Opening the panel narrows the gallery and moves cards to other rows, so the open club is brought back into view.
  const open = useRef(-1);
  const count = useRef(0);
  useEffect(() => { open.current = rows.findIndex((row) => row.id === selectedId); count.current = rows.length; });
  useEffect(() => {
    const timer = setTimeout(() => {
      if (open.current < 0) return;
      const { view, content } = heights.current;
      const rowHeight = content / Math.ceil(count.current / columns);
      scroll.current?.scrollTo({ y: Math.max(0, (Math.floor(open.current / columns) + 0.5) * rowHeight - view / 2), animated: false });
    }, 50);
    return () => clearTimeout(timer);
  }, [columns]);
  // Left off every card until some club has a reading history, so a new service is not a wall of empty shelves.
  const covers = rows.some((row) => row.read.length > 0);
  return <ScrollView ref={scroll} style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
    onContentSizeChange={(_, height) => { heights.current.content = height; }}
    onLayout={(event) => { heights.current.view = event.nativeEvent.layout.height; setWidth(event.nativeEvent.layout.width); }}>
    {rows.length === 0 && <Text style={styles.empty}>{empty}</Text>}
    {width > 0 && rows.map((row) => <View key={row.id} style={[styles.cell, { width: cardWidth }]}><Card row={row} covers={covers} selected={row.id === selectedId} onPress={() => onSelect(row.id)} /></View>)}
  </ScrollView>;
}

function initials(name: string): string {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter((word) => word && !/^(the|a|an|and|of)$/i.test(word));
  const [first = '', second = ''] = words.length ? words : [name];
  return (second ? first.charAt(0) + second.charAt(0) : first.slice(0, 2)).toUpperCase();
}

function Card({ row, covers, selected, onPress }: { row: ClubRow; covers: boolean; selected: boolean; onPress: () => void }) {
  const styles = useStyles();
  const [hovered, setHovered] = useState(false);
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={clubRowLabel(row)} onPress={onPress}
    onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} style={[styles.card, hovered && styles.hovered, selected && styles.selected]}>
    <View style={styles.top}>
      <View style={[styles.mark, selected && styles.markSelected]}><Text style={styles.markText}>{initials(row.name)}</Text></View>
      <View style={styles.names}>
        <Text numberOfLines={2} style={styles.name}>{row.name}</Text>
        <Text numberOfLines={1} style={styles.detail}>{row.branch}</Text>
      </View>
    </View>
    <View>
      <Text numberOfLines={1} style={row.leader ? styles.detail : styles.warning}>{row.leader ? `Leader: ${row.leader}` : 'No leader'}</Text>
      <Text numberOfLines={1} style={styles.detail}>{row.meets}</Text>
      <Text numberOfLines={1} style={styles.detail}>{`${row.members} ${row.members === 1 ? 'member' : 'members'} · ${row.kits} linked ${row.kits === 1 ? 'kit' : 'kits'}`}</Text>
    </View>
    {covers && <View style={styles.shelf}>
      {row.read.length === 0 ? <Text style={styles.detail}>No books read yet</Text> : <>
        {row.read.slice(0, COVERS).map((title) => <View key={title.id} style={styles.cover}><TitleCover coverUrl={title.coverUrl} isbn={title.isbn} style={styles.image} /></View>)}
        <Text numberOfLines={2} style={[styles.detail, styles.readCount]}>{`${row.read.length} read`}</Text>
      </>}
    </View>}
  </Pressable>;
}

const useStyles = makeStyles((colors) => ({
  fill: { flex: 1, minHeight: 0, marginHorizontal: -6 },
  content: { flexDirection: 'row', flexWrap: 'wrap', paddingBottom: 32 },
  cell: { padding: 6 },
  card: { flexGrow: 1, gap: 10, padding: 14, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  hovered: { backgroundColor: colors.hover, borderColor: colors.primaryText },
  selected: { backgroundColor: colors.primarySoft, borderColor: colors.primaryText },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56 },
  mark: { width: 44, height: 44, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  markSelected: { backgroundColor: colors.surface },
  markText: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: colors.primaryText },
  names: { flex: 1, minWidth: 0 },
  name: { fontSize: 15, lineHeight: 19, fontWeight: '600' },
  detail: { fontSize: 13, lineHeight: 19, color: colors.muted },
  warning: { fontSize: 13, lineHeight: 19, color: colors.warningText, fontWeight: '600' },
  shelf: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 60 },
  cover: { width: 40, height: 60, borderRadius: 3, backgroundColor: colors.coverBackground, overflow: 'hidden' },
  image: { width: 40, height: 60, marginRight: 0, borderRadius: 3 },
  readCount: { flex: 1, textAlign: 'right' },
  empty: { color: colors.muted, paddingVertical: 24, paddingHorizontal: 6 },
}));
