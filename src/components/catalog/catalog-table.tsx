import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { kitAvailability, type CatalogRow, type CatalogSort } from '../../domain/catalog-list';
import { makeStyles } from '../../theme/make-styles';
import { useTheme } from '../../theme/theme-provider';
import { radius } from '../../theme/tokens';
import { Icon } from '../icon';
import { Text } from '../text';
import { TitleCover } from '../title-cover';
import { useArrowSelect } from './use-arrow-select';

type Props = {
  rows: CatalogRow[]; selectedId: string | null; onSelect: (titleId: string) => void;
  sort: CatalogSort; onSort: (sort: CatalogSort) => void; empty: string;
};

// The catalog as a list: a table where there is room for columns, and short stacked rows where there is not.
export function CatalogTable({ rows, selectedId, onSelect, sort, onSort, empty }: Props) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  // Narrower than the list where the browser's scrollbar takes up room, so headings line up with their columns.
  const [rowWidth, setRowWidth] = useState<number | undefined>();
  const list = useRef<FlashListRef<CatalogRow>>(null);
  const table = width >= 640;
  useArrowSelect({ rows, selectedId, onSelect, onMove: (index) => { void list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: false }); } });

  const sortable = (title: string, key: CatalogSort['key'], style: object) => {
    const active = sort.key === key;
    return <Pressable accessibilityRole="button" accessibilityLabel={`Sort by ${title.toLowerCase()}${active ? `, ${sort.descending ? 'descending' : 'ascending'}` : ''}`}
      onPress={() => onSort({ key, descending: active ? !sort.descending : key === 'kits' })} style={style}>
      <Text style={[styles.heading, active && styles.headingActive]}>{title}{active ? (sort.descending ? ' ↓' : ' ↑') : ''}</Text>
    </Pressable>;
  };

  return <View style={styles.fill} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
    {table && <View style={[styles.header, { width: rowWidth }]}>
      {sortable('Title', 'title', styles.titleColumn)}
      {sortable('Author', 'author', styles.authorColumn)}
      <View style={styles.labelColumn}><Text style={styles.heading}>Genres</Text></View>
      <View style={styles.labelColumn}><Text style={styles.heading}>Vibes</Text></View>
      {sortable('Kits', 'kits', styles.kitColumn)}
    </View>}
    {rows.length === 0 ? <Text style={styles.empty}>{empty}</Text>
      : width > 0 && <FlashList ref={list} data={rows} keyExtractor={(row) => row.title.id} extraData={[selectedId, table]} keyboardShouldPersistTaps="handled" onContentSizeChange={setRowWidth}
        renderItem={({ item }) => <Row row={item} table={table} selected={item.title.id === selectedId} onPress={() => onSelect(item.title.id)} />} />}
  </View>;
}

// What a screen reader hears for a title, the same in the list and the gallery.
export function catalogRowLabel({ title, kits, missing }: CatalogRow) {
  const availability = kitAvailability(kits);
  return { availability, label: `${title.name}, ${title.author}, ${availability}${missing.length ? `, ${missing.join(', ')}` : ''}` };
}

function Row({ row, table, selected, onPress }: { row: CatalogRow; table: boolean; selected: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [hovered, setHovered] = useState(false);
  const { title, kits, genres, vibes, missing } = row;
  const { availability, label } = catalogRowLabel(row);
  const none = genres.length || vibes.length ? '—' : 'Not set';
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
    accessibilityLabel={label}
    style={[styles.row, hovered && styles.hovered, selected && styles.selected]}>
    <View style={[styles.titleColumn, styles.titleCell]}>
      <View style={styles.cover}><TitleCover coverUrl={title.coverUrl} isbn={title.isbn} style={styles.coverImage} /></View>
      <View style={styles.names}>
        <Text numberOfLines={table ? 2 : 1} style={styles.name}>{title.name}</Text>
        {table ? !title.isbn.trim() && <Text style={styles.warning}>No ISBN</Text> : <>
          <Text numberOfLines={1} style={styles.cell}>{`${title.author} · ${availability}`}</Text>
          <Text numberOfLines={1} style={missing.length ? styles.warning : styles.cell}>{missing.length ? missing.join(' · ') : [...genres, ...vibes].join(', ')}</Text>
        </>}
      </View>
    </View>
    {table ? <>
      <View style={styles.authorColumn}><Text numberOfLines={2} style={styles.cell}>{title.author}</Text></View>
      <View style={styles.labelColumn}><Text numberOfLines={2} style={styles.cell}>{genres.join(', ') || none}</Text></View>
      <View style={styles.labelColumn}><Text numberOfLines={2} style={styles.cell}>{vibes.join(', ') || none}</Text></View>
      <View style={styles.kitColumn}><Text numberOfLines={2} style={kits.length ? styles.cell : styles.warning}>{availability}</Text></View>
    </> : <Icon name="chevronRight" size={16} color={colors.muted} />}
  </Pressable>;
}

const useStyles = makeStyles((colors) => ({
  fill: { flex: 1, minHeight: 0 },
  header: { flexDirection: 'row', gap: 12, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  heading: { fontSize: 12, lineHeight: 18, fontWeight: '700', color: colors.muted, paddingVertical: 7 },
  headingActive: { color: colors.primaryText },
  titleColumn: { flex: 3, minWidth: 0 },
  authorColumn: { flex: 2, minWidth: 0 },
  labelColumn: { flex: 2, minWidth: 0 },
  kitColumn: { width: 108 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 68, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  hovered: { backgroundColor: colors.hover },
  selected: { backgroundColor: colors.primarySoft, borderRadius: radius.small },
  titleCell: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  cover: { width: 36, height: 54, borderRadius: 3, backgroundColor: colors.coverBackground, overflow: 'hidden' },
  coverImage: { width: 36, height: 54, marginRight: 0, borderRadius: 3 },
  names: { flex: 1, minWidth: 0, gap: 1 },
  name: { fontWeight: '600', fontSize: 14, lineHeight: 19 },
  cell: { fontSize: 13, lineHeight: 18, color: colors.muted },
  warning: { fontSize: 12, lineHeight: 17, color: colors.warningText, fontWeight: '600' },
  empty: { color: colors.muted, paddingVertical: 24 },
}));
