import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { Title } from '../../domain/model';
import { makeStyles } from '../../theme/make-styles';
import { useTheme } from '../../theme/theme-provider';
import { radius } from '../../theme/tokens';
import { rankTint } from '../priority-grid-shared';
import { Text } from '../text';
import { TitleCover } from '../title-cover';

// One title in a ranked or plain list. Selecting it opens its details.
export function TitleRow({ title, rank, detail, onPress }: { title: Title | undefined; rank?: number; detail?: string; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [hovered, setHovered] = useState(false);
  const tint = rank === undefined ? null : rankTint(colors, rank);
  const name = title?.name ?? 'Unavailable title';
  return <Pressable accessibilityRole="button" accessibilityLabel={`${rank === undefined ? '' : `${rank}. `}${name}${detail ? `, ${detail}` : ''}. Show details`} disabled={!title} onPress={onPress}
    onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} style={[styles.row, hovered && styles.hovered]}>
    {tint && <View style={[styles.rank, tint.box]}><Text style={[styles.rankText, tint.text]}>{rank}</Text></View>}
    <TitleCover coverUrl={title?.coverUrl} isbn={title?.isbn ?? ''} style={styles.cover} />
    <View style={styles.text}>
      <Text numberOfLines={2} style={styles.name}>{name}</Text>
      <Text numberOfLines={1} style={styles.detail}>{[title?.author, detail].filter(Boolean).join(' · ')}</Text>
    </View>
  </Pressable>;
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: colors.border },
  hovered: { backgroundColor: colors.hover },
  rank: { width: 32, height: 26, borderRadius: radius.small, alignItems: 'center', justifyContent: 'center' },
  rankText: { fontSize: 14, lineHeight: 18, fontWeight: '700' },
  cover: { width: 34, height: 51, marginRight: 0, borderRadius: 3 },
  text: { flex: 1, minWidth: 0 },
  name: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  detail: { fontSize: 13, lineHeight: 18, color: colors.muted },
}));
