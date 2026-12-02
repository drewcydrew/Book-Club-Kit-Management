import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { bySeverity, difficultyScore, filterScheduleTitleGroups, kitTier, previewScheduleKit, scheduleTitleGroups, titleTier, type KitPreview, type ScheduleTier, type ScheduleTitleGroup } from '../domain/schedule-options';
import { describeGap } from '../domain/assignment-issue';
import type { Assignment, Cycle, Data, Slot } from '../domain/model';
import { TitleCover } from './title-cover';
import { Action, Actions, Label, Note, styles as uiStyles } from './ui';

type Props = {
  data: Data;
  cycle: Cycle;
  slot: Slot;
  assignments: Assignment[];
  selected: Assignment | undefined;
  pendingKitId: string;
  meeting: string;
  stale: boolean;
  onSelect: (id: string) => void;
  onClose: () => void;
};

export function ScheduleTitlePicker({ data, cycle, slot, assignments, selected, pendingKitId, meeting, stale, onSelect, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [tierFilter, setTierFilter] = useState<ScheduleTier | 'all'>('all');
  const groups = useMemo(() => scheduleTitleGroups(data, cycle, slot, assignments), [data, cycle, slot, assignments]);
  const kitsById = useMemo(() => new Map(data.kits.map((kit) => [kit.id, kit])), [data.kits]);
  const titlesById = useMemo(() => new Map(data.titles.map((title) => [title.id, title])), [data.titles]);
  const allAssignments = useMemo(() => [...data.assignments.filter((a) => a.cycleId !== cycle.id), ...assignments], [data.assignments, cycle.id, assignments]);
  const analysed = useMemo(() => groups.map((group) => {
    const previews = new Map<string, KitPreview>(group.kits.map((kit) =>
      [kit.id, previewScheduleKit(data, cycle, slot, meeting, selected, kit, allAssignments, stale, kitsById, titlesById)]));
    return { group, previews, tier: titleTier([...previews.values()]), score: difficultyScore([...previews.values()]) };
  }), [groups, data, cycle, slot, meeting, selected, allAssignments, stale, kitsById, titlesById]);
  const matchedIds = useMemo(() => new Set(filterScheduleTitleGroups(groups, query).map((group) => group.titleId)), [groups, query]);
  const searched = analysed.filter((item) => matchedIds.has(item.group.titleId));
  const counts: Record<ScheduleTier | 'all', number> = {
    all: searched.length,
    available: searched.filter((item) => item.tier === 'available').length,
    difficult: searched.filter((item) => item.tier === 'difficult').length,
    impossible: searched.filter((item) => item.tier === 'impossible').length,
  };
  const shown = tierFilter === 'all' ? searched : searched.filter((item) => item.tier === tierFilter);
  const ordered = tierFilter === 'difficult' ? [...shown].sort((a, b) => bySeverity(a.score, b.score)) : shown;
  const tierOptions: { value: ScheduleTier | 'all'; label: string }[] = [
    { value: 'all', label: 'All' }, { value: 'available', label: 'Available' },
    { value: 'difficult', label: 'Difficult' }, { value: 'impossible', label: 'Not possible' },
  ];

  return <View style={styles.panel}>
    <Label>Choose a title and kit</Label>
        <TextInput autoFocus accessibilityLabel="Search titles and kits" placeholder="Search title, author, barcode or branch" value={query} onChangeText={setQuery} style={uiStyles.input} />
        <Note>Checked against the other loans and meetings in this schedule. Available titles have no conflicts. Difficult titles can still be chosen, but every kit has a conflict. Not possible titles cannot be chosen. Warnings do not block selection.</Note>
        <View accessibilityRole="tablist" style={styles.tiers}>
          {tierOptions.map((option) => {
            const active = tierFilter === option.value;
            return <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected: active }}
              onPress={() => setTierFilter(option.value)} style={({ pressed }) => [styles.tier, active && styles.tierActive, pressed && uiStyles.pressed]}>
              <Text style={[styles.tierText, active && styles.tierTextActive]}>{option.label} ({counts[option.value]})</Text>
            </Pressable>;
          })}
        </View>
        <Note>{shown.length} of {groups.length} titles shown{tierFilter === 'difficult' ? '. Least problematic first: the longest gap between a return and the next pickup comes first, overlaps last.' : ''}</Note>
        <FlatList data={ordered} keyExtractor={(item) => item.group.titleId} keyboardShouldPersistTaps="handled" style={styles.list}
          ListEmptyComponent={<Note>{query.trim() || tierFilter !== 'all' ? 'Nothing matches this search and filter.' : 'No titles to choose from.'}</Note>}
          renderItem={({ item }) => <TitleGroup group={item.group} tier={item.tier} score={item.score} previews={item.previews} selected={selected} pendingKitId={pendingKitId}
            onSelect={(id) => { onSelect(id); onClose(); }} />} />
        <Actions><Action title="Close picker" onPress={onClose} /></Actions>
  </View>;
}

const tierLabel: Record<ScheduleTier, string> = { available: 'Available', difficult: 'Difficult', impossible: 'Not possible' };
const tierStyle: Record<ScheduleTier, { color: string }> = {
  available: { color: '#2f6b3a' }, difficult: { color: '#9a5b00' }, impossible: { color: '#a22525' },
};
const kitTierText: Record<ScheduleTier, string> = {
  available: 'Available: no conflicts',
  difficult: 'Difficult: can be chosen, but has conflicts',
  impossible: 'Not possible: cannot be checked',
};

function TitleGroup({ group, tier, score, previews, selected, pendingKitId, onSelect }: {
  group: ScheduleTitleGroup; tier: ScheduleTier; score: number | null; previews: Map<string, KitPreview>; selected: Assignment | undefined; pendingKitId: string;
  onSelect: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const reason = tier === 'available' ? null
    : tier === 'difficult' ? `Every kit has a conflict. ${score === null ? 'You can still choose one.' : describeGap(score)}`
    : !group.title ? 'This title is missing from the library.'
    : group.kits.length ? 'Its kits cannot be checked right now.' : 'No physical kits available.';
  return <View style={styles.group}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}
      style={({ pressed }) => [styles.groupHeader, pressed && uiStyles.pressed]}>
      {group.title && (group.title.coverUrl || group.title.isbn.trim())
        ? <TitleCover coverUrl={group.title.coverUrl} isbn={group.title.isbn} style={styles.cover} />
        : <View style={[styles.cover, styles.coverPlaceholder]}><Text style={styles.placeholderText}>No cover</Text></View>}
      <View style={styles.groupDetails}>
        <Text style={styles.title}>{group.title?.name ?? 'Unavailable title'} {expanded ? '−' : '+'}</Text>
        <Text style={[styles.tierBadge, tierStyle[tier]]}>{tierLabel[tier]}</Text>
        <Note>{group.title?.author ?? `Missing title ${group.titleId}`} · {group.rank === null ? 'Unranked' : `Priority ${group.rank}`}
          {group.alreadyAssigned ? ' · Assigned to another meeting' : ''}{group.kits.some((kit) => kit.id === selected?.kitId) ? ' · Current title' : ''}</Note>
        {reason && <Note>{reason}</Note>}
      </View>
    </Pressable>
    {expanded && group.kits.map((kit) => {
      const result = previews.get(kit.id);
      if (!result) return null;
      const kitLevel = kitTier(result);
      const blocked = !group.title || kitLevel === 'impossible';
      return <Pressable key={kit.id} accessibilityRole="button" accessibilityState={{ selected: kit.id === pendingKitId, disabled: blocked }}
        disabled={blocked} onPress={() => onSelect(kit.id)}
        style={({ pressed }) => [styles.kit, kit.id === pendingKitId && styles.selected, pressed && uiStyles.pressed, blocked && uiStyles.disabled]}>
        <Text style={styles.kitName}>{kit.barcode} · {kit.branch} · {kit.status}{kit.id === selected?.kitId ? ' · Current' : ''}{kit.id === pendingKitId ? ' · Selected' : ''}</Text>
        <Text style={kitLevel === 'difficult' ? styles.warning : styles.preview}>{kitTierText[kitLevel]}</Text>
        {result.messages.map((message) => <Text key={message} style={styles.preview}>{message}</Text>)}
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  panel: { flexShrink: 1, gap: 10 },
  list: { flexShrink: 1 },
  tiers: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tier: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 16, borderWidth: 1, borderColor: '#a9beb5' },
  tierActive: { backgroundColor: '#183a36', borderColor: '#183a36' },
  tierText: { color: '#183a36', fontWeight: '600' },
  tierTextActive: { color: '#ffffff' },
  tierBadge: { fontWeight: '700', fontSize: 13 },
  group: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#c9d6d1' },
  groupHeader: { minHeight: 48, paddingVertical: 10, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  groupDetails: { flex: 1, gap: 3 },
  cover: { width: 40, height: 60, marginRight: 0, borderRadius: 4 },
  coverPlaceholder: { backgroundColor: '#e5e7eb', alignItems: 'center', justifyContent: 'center' },
  placeholderText: { fontSize: 10, color: '#6b7280', textAlign: 'center' },
  title: { color: '#183a36', fontWeight: '700', fontSize: 16 },
  kit: { minHeight: 48, marginLeft: 12, padding: 10, gap: 3, borderLeftWidth: 2, borderLeftColor: '#a9beb5' },
  selected: { backgroundColor: '#d6e5d8' },
  kitName: { color: '#183a36', fontWeight: '600' },
  warning: { color: '#a22525', fontWeight: '700' },
  preview: { color: '#465c56' },
});
