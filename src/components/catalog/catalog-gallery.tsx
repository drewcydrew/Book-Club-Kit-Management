import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { CatalogRow } from '../../domain/catalog-list';
import { makeStyles } from '../../theme/make-styles';
import { radius } from '../../theme/tokens';
import { cardColumns } from '../list-view';
import { Text } from '../text';
import { TitleCover } from '../title-cover';
import { catalogRowLabel } from './catalog-table';
import { useArrowSelect } from './use-arrow-select';

// The catalog as covers, for finding a book by sight. The same titles, in the same order, as the list.
export function CatalogGallery({ rows, selectedId, onSelect, empty }: {
  rows: CatalogRow[]; selectedId: string | null; onSelect: (titleId: string) => void; empty: string;
}) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const columns = cardColumns(width, 168, 2);
  const list = useRef<FlashListRef<CatalogRow>>(null);
  const center = (index: number) => { void list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: false }); };
  useArrowSelect({ rows, selectedId, columns, onSelect, onMove: center });

  // Opening the panel narrows the gallery and moves cards to other rows, so the open title is brought back into view.
  const open = useRef(-1);
  useEffect(() => { open.current = rows.findIndex((row) => row.title.id === selectedId); });
  useEffect(() => {
    const timer = setTimeout(() => { if (open.current >= 0) center(open.current); }, 50);
    return () => clearTimeout(timer);
  }, [columns]);

  return <View style={styles.fill} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
    {rows.length === 0 ? <Text style={styles.empty}>{empty}</Text>
      : width > 0 && <FlashList ref={list} data={rows} numColumns={columns} keyExtractor={(row) => row.title.id} extraData={selectedId} keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        renderItem={({ item }) => <Card row={item} selected={item.title.id === selectedId} onPress={() => onSelect(item.title.id)} />} />}
  </View>;
}

function Card({ row, selected, onPress }: { row: CatalogRow; selected: boolean; onPress: () => void }) {
  const styles = useStyles();
  const [hovered, setHovered] = useState(false);
  const { title, kits, genres, vibes, missing } = row;
  const { availability, label } = catalogRowLabel(row);
  const labels = [...genres, ...vibes].join(', ');
  // A missing genre, ISBN or kit is what staff need to see first.
  const gaps = missing.filter((text) => text !== 'No kits');
  return <View style={styles.cell}>
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={label} onPress={onPress}
      onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} style={[styles.card, hovered && styles.hovered, selected && styles.selected]}>
      <View style={styles.cover}>
        {title.coverUrl || title.isbn.trim() ? <TitleCover coverUrl={title.coverUrl} isbn={title.isbn} style={styles.image} /> : <Text style={styles.noCover}>No cover</Text>}
      </View>
      <View style={styles.text}>
        <Text numberOfLines={2} style={styles.name}>{title.name}</Text>
        <Text numberOfLines={1} style={styles.detail}>{title.author || 'Unknown author'}</Text>
        <Text numberOfLines={1} style={gaps.length ? styles.warning : styles.detail}>{gaps.length ? gaps.join(' · ') : labels}</Text>
        <Text numberOfLines={1} style={kits.length ? styles.detail : styles.warning}>{kits.length ? `Kits: ${availability}` : availability}</Text>
      </View>
    </Pressable>
  </View>;
}

const useStyles = makeStyles((colors) => ({
  fill: { flex: 1, minHeight: 0, marginHorizontal: -6 },
  content: { paddingBottom: 32 },
  cell: { padding: 6 },
  card: { borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  hovered: { backgroundColor: colors.hover, borderColor: colors.primaryText },
  selected: { backgroundColor: colors.primarySoft, borderColor: colors.primaryText },
  cover: { width: '100%', aspectRatio: 2 / 3, backgroundColor: colors.coverBackground, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%', borderRadius: 0, marginRight: 0 },
  noCover: { fontSize: 12, lineHeight: 17, color: colors.muted },
  text: { padding: 10, gap: 1 },
  // Always two lines tall, so the text under each cover lines up across a row.
  name: { fontSize: 14, lineHeight: 19, minHeight: 38, fontWeight: '600' },
  detail: { fontSize: 12, lineHeight: 17, minHeight: 17, color: colors.muted },
  warning: { fontSize: 12, lineHeight: 17, color: colors.warningText, fontWeight: '600' },
  empty: { color: colors.muted, paddingVertical: 24, paddingHorizontal: 6 },
}));
