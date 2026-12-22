import { useEffect, useRef, type ComponentRef } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { FadeIn } from './fade-in';
import { useReducedMotion } from './motion';
import type { RankedItem } from './ranking-types';
import { TitleCover } from './title-cover';
import { makeStyles } from '../theme/make-styles';
import { Text } from './text';

// The member's ranking as a strip of small numbered covers, kept in view while they add titles on a narrow screen.
// A newly added title appears at the end, and the strip scrolls to show it. Pressing the strip opens the ranking.
export function RankingTray({ items, onOpen }: { items: RankedItem[]; onOpen: () => void }) {
  const styles = useStyles();
  const reduced = useReducedMotion();
  const strip = useRef<ComponentRef<typeof ScrollView>>(null);
  const count = useRef(items.length);
  useEffect(() => {
    if (items.length > count.current) strip.current?.scrollToEnd({ animated: !reduced });
    count.current = items.length;
  }, [items.length, reduced]);

  return <View style={styles.tray}>
    <Pressable accessibilityRole="button" accessibilityLabel="Open your ranking" onPress={onOpen} style={({ pressed }) => [styles.head, pressed && styles.pressed]}>
      <Text style={styles.heading}>{`Your ranking (${items.length})`}</Text>
      <Text style={styles.open}>{items.length ? 'Reorder ›' : ''}</Text>
    </Pressable>
    {items.length === 0 ? <Text style={styles.empty}>{Platform.OS === 'web' ? 'Tap a book to add it to your ranking.' : 'Tap + on a book to start your ranking.'}</Text>
      : <ScrollView ref={strip} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
        {items.map((item, index) => <FadeIn key={item.id} style={styles.item}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${item.label}, choice ${index + 1}. Open your ranking`} onPress={onOpen} style={styles.coverWrap}>
            <TitleCover coverUrl={item.coverUrl} isbn={item.isbn} style={styles.cover} />
          </Pressable>
          <View pointerEvents="none" style={styles.badge}><Text style={[styles.badgeText, index < 3 && styles.topText]}>{index + 1}</Text></View>
        </FadeIn>)}
      </ScrollView>}
  </View>;
}

const useStyles = makeStyles((colors) => ({
  tray: { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface, paddingTop: 6, paddingBottom: 8, marginHorizontal: -16, paddingHorizontal: 16, gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 },
  pressed: { opacity: 0.7 },
  heading: { fontSize: 15, fontWeight: '700', color: colors.text },
  open: { fontSize: 14, fontWeight: '600', color: colors.primaryText },
  empty: { color: colors.muted, fontSize: 14, paddingBottom: 6 },
  strip: { gap: 8, paddingRight: 8 },
  item: { width: 48, height: 72 },
  coverWrap: { width: 48, height: 72, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.coverBackground },
  cover: { width: '100%', height: '100%', borderRadius: 0, marginRight: 0 },
  badge: { position: 'absolute', top: 3, left: 3, minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', boxShadow: colors.shadowOverlay },
  badgeText: { fontSize: 12, fontWeight: '700', color: colors.text },
  topText: { color: colors.primaryText },
}));
