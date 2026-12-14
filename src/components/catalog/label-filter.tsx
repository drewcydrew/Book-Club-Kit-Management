import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { KitLabel, Title } from '../../domain/model';
import { makeStyles } from '../../theme/make-styles';
import { useTheme } from '../../theme/theme-provider';
import { radius } from '../../theme/tokens';
import { Icon } from '../icon';
import { Text } from '../text';
import { Action, Note } from '../ui';
import { PanelSection } from '../workspace-page';

const sections = [['genre', 'Genres'], ['vibe', 'Vibes']] as const;

// Narrows a list of titles to those with every chosen genre and vibe.
export function LabelFilter({ labels, titles, selectedIds, onChange }: {
  labels: readonly KitLabel[]; titles: readonly Title[]; selectedIds: readonly string[]; onChange: (labelIds: string[]) => void;
}) {
  // How many titles would be left after adding each label to the ones already chosen.
  const counts = new Map<string, number>();
  for (const title of titles) {
    if (!selectedIds.every((id) => title.labelIds.includes(id))) continue;
    for (const id of title.labelIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return <>
    {selectedIds.length > 0 ? <Action title="Clear filters" onPress={() => onChange([])} /> : <Note>Titles must have everything you choose.</Note>}
    {sections.map(([category, title]) => {
      const own = labels.filter((label) => label.category === category).sort((a, b) => a.name.localeCompare(b.name));
      return <PanelSection key={category} title={title}>
        {own.length === 0 && <Note>None yet.</Note>}
        <View>{own.map((label) => <LabelRow key={label.id} name={label.name} count={counts.get(label.id) ?? 0} checked={selectedIds.includes(label.id)}
          onPress={() => onChange(selectedIds.includes(label.id) ? selectedIds.filter((id) => id !== label.id) : [...selectedIds, label.id])} />)}</View>
      </PanelSection>;
    })}
  </>;
}

function LabelRow({ name, count, checked, onPress }: { name: string; count: number; checked: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [hovered, setHovered] = useState(false);
  const disabled = !checked && count === 0;
  return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} accessibilityLabel={`${name}, ${count} ${count === 1 ? 'title' : 'titles'}`} disabled={disabled}
    onPress={onPress} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} style={[styles.row, hovered && !disabled && styles.hovered, disabled && styles.dim]}>
    <View style={[styles.box, checked && styles.boxChecked]}>{checked && <Icon name="check" size={13} color={colors.onPrimary} strokeWidth={3} />}</View>
    <Text style={styles.name}>{name}</Text>
    <Text style={styles.count}>{count}</Text>
  </Pressable>;
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40, paddingHorizontal: 6, borderRadius: radius.small },
  hovered: { backgroundColor: colors.hover },
  dim: { opacity: 0.5 },
  box: { width: 18, height: 18, borderRadius: 4, borderWidth: 1, borderColor: colors.controlBorder, alignItems: 'center', justifyContent: 'center' },
  boxChecked: { backgroundColor: colors.primary, borderColor: colors.primary },
  name: { flex: 1, fontSize: 14, lineHeight: 19 },
  count: { fontSize: 13, lineHeight: 18, color: colors.muted },
}));
