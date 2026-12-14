import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { KitLabel } from '../../domain/model';
import { makeStyles } from '../../theme/make-styles';
import { useTheme } from '../../theme/theme-provider';
import { radius } from '../../theme/tokens';
import { Icon } from '../icon';
import { Message } from '../message';
import { Text } from '../text';
import { Action, Input, Note } from '../ui';

const categories = [
  { value: 'genre', title: 'Genres' },
  { value: 'vibe', title: 'Book-club vibes' },
] as const;

type Props = {
  labels: readonly KitLabel[]; selectedIds: readonly string[]; disabled: boolean;
  onChange: (labelIds: string[]) => void; onCreate: (category: KitLabel['category'], name: string) => Promise<KitLabel>;
};

// Chooses a title's genres and vibes from the shared lists, or adds one that is missing.
export function LabelEditor(props: Props) {
  return <View style={{ gap: 14 }}>{categories.map((category) => <CategoryEditor key={category.value} category={category} {...props} />)}</View>;
}

function CategoryEditor({ category, labels, selectedIds, disabled, onChange, onCreate }: Props & { category: typeof categories[number] }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const own = labels.filter((label) => label.category === category.value).sort((a, b) => a.name.localeCompare(b.name));
  const selected = own.filter((label) => selectedIds.includes(label.id));
  const search = query.trim().toLowerCase();
  const choices = own.filter((label) => !selectedIds.includes(label.id) && label.name.toLowerCase().includes(search));
  const exists = own.some((label) => label.name.toLowerCase() === search);

  function add(label: KitLabel) { onChange([...selectedIds, label.id]); setQuery(''); }
  async function create() {
    setCreating(true); setError('');
    try { add(await onCreate(category.value, query.trim())); }
    catch (cause: unknown) { setError(cause instanceof Error ? cause.message : 'Unable to add the label.'); }
    finally { setCreating(false); }
  }

  return <View style={styles.category}>
    <Text style={styles.heading}>{category.title}</Text>
    <View style={styles.chips}>
      {selected.map((label) => <Pressable key={label.id} accessibilityRole="button" accessibilityLabel={`Remove ${label.name}`} disabled={disabled}
        onPress={() => onChange(selectedIds.filter((id) => id !== label.id))} style={[styles.chip, styles.chipSelected, disabled && styles.dim]}>
        <Text style={styles.chipSelectedText}>{label.name}</Text><Icon name="close" size={13} color={colors.primaryText} />
      </Pressable>)}
      <Pressable accessibilityRole="button" accessibilityLabel={open ? `Finish choosing ${category.title.toLowerCase()}` : `Choose ${category.title.toLowerCase()}`}
        accessibilityState={{ expanded: open, disabled }} disabled={disabled} onPress={() => { setOpen(!open); setQuery(''); setError(''); }}
        style={[styles.chip, styles.add, disabled && styles.dim]}>
        {!open && <Icon name="plus" size={13} color={colors.text} />}
        <Text style={styles.addText}>{open ? 'Done' : `Add ${category.value}`}</Text>
      </Pressable>
    </View>
    {open && <View style={styles.picker}>
      <Input autoFocus accessibilityLabel={`Search ${category.title.toLowerCase()}`} placeholder={`Find or create a ${category.value}`} value={query} onChangeText={setQuery} />
      <View style={styles.chips}>
        {choices.map((label) => <Pressable key={label.id} accessibilityRole="button" accessibilityLabel={`Add ${label.name}`} disabled={disabled} onPress={() => add(label)}
          style={[styles.chip, disabled && styles.dim]}><Text style={styles.chipText}>{label.name}</Text></Pressable>)}
      </View>
      {!choices.length && !search && <Note>{own.length ? `Every ${category.value} is already chosen.` : `No ${category.value}s yet. Type a name to create one.`}</Note>}
      {search && !exists ? <Action title={creating ? 'Adding…' : `Create “${query.trim()}”`} accessibilityLabel={`Create ${category.value} ${query.trim()}`}
        disabled={disabled || creating} onPress={() => { void create(); }} /> : null}
      {error ? <Message accessibilityRole="alert">{error}</Message> : null}
    </View>}
  </View>;
}

const useStyles = makeStyles((colors) => ({
  category: { gap: 8 },
  heading: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 32, paddingHorizontal: 11, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.controlBorder, backgroundColor: colors.surface },
  chipSelected: { backgroundColor: colors.primarySoft, borderColor: colors.primaryText },
  chipText: { fontSize: 13, lineHeight: 18 },
  chipSelectedText: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.primaryText },
  add: { borderStyle: 'dashed' },
  addText: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  dim: { opacity: 0.5 },
  picker: { gap: 8, padding: 10, borderRadius: radius.control, backgroundColor: colors.sunken },
}));
