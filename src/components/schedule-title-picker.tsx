import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { compareScheduleTitles, difficultyScore, filterScheduleTitleGroups, kitTier, previewScheduleKit, scheduleTitleGroups, titleReason, titleTier, type KitPreview, type ScheduleTier, type ScheduleTitleGroup } from '../domain/schedule-options';
import { titlePickerCsv, type TitlePickerRow } from '../domain/schedule-export';
import type { Assignment, Cycle, Data, Slot } from '../domain/model';
import { TitleCover } from './title-cover';
import { deliver } from './export-files';
import { Action, Actions, Label, Note, useUiStyles, Input } from './ui';
import { useTheme } from '../theme/theme-provider';
import { makeStyles } from '../theme/make-styles';
import { Message } from './message';
import { Text } from './text';
import type { ThemeColors } from '../theme/tokens';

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

type ListFilter = 'all' | 'ranked' | 'unranked';

export function ScheduleTitlePicker({ data, cycle, slot, assignments, selected, pendingKitId, meeting, stale, onSelect, onClose }: Props) {
  const styles = useStyles();
  const uiStyles = useUiStyles();
  const [query, setQuery] = useState('');
  const [listFilter, setListFilter] = useState<ListFilter>('all');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const groups = useMemo(() => scheduleTitleGroups(data, cycle, slot, assignments).filter((group) => !group.alreadyAssigned), [data, cycle, slot, assignments]);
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
  const counts: Record<ListFilter, number> = {
    all: searched.length,
    ranked: searched.filter((item) => item.group.rank !== null).length,
    unranked: searched.filter((item) => item.group.rank === null).length,
  };
  const shown = listFilter === 'all' ? searched : searched.filter((item) => (item.group.rank !== null) === (listFilter === 'ranked'));
  const ordered = [...shown].sort((a, b) => compareScheduleTitles(
    { tier: a.tier, rank: a.group.rank, score: a.score }, { tier: b.tier, rank: b.group.rank, score: b.score }));
  const listOptions: { value: ListFilter; label: string }[] = [
    { value: 'all', label: 'All' }, { value: 'ranked', label: 'Ranked' }, { value: 'unranked', label: 'Unranked' },
  ];

  async function exportCsv() {
    setExporting(true);
    setExportError('');
    try {
      const rows: TitlePickerRow[] = ordered.map((item) => ({
        title: item.group.title?.name ?? `Missing title ${item.group.titleId}`,
        author: item.group.title?.author ?? '',
        isbn: item.group.title?.isbn ?? '',
        rank: item.group.rank,
        availability: tierLabel[item.tier],
        reason: titleReason(item.group, item.tier, [...item.previews.values()], item.score) ?? 'No conflicts',
        kits: item.group.kits.map((kit) => `${kit.barcode} · ${kit.branch} · ${kit.status}`),
      }));
      const date = new Date().toISOString().slice(0, 10);
      const club = data.clubs.find((item) => item.id === slot.clubId)?.name ?? 'club';
      const slug = club.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'club';
      await deliver(titlePickerCsv(rows), `book-club-titles-${slug}-${slot.month}-${date}.csv`, 'text/csv', 'Export titles');
    } catch (cause: unknown) {
      setExportError(cause instanceof Error ? cause.message : 'Unable to export titles.');
    } finally {
      setExporting(false);
    }
  }

  return <View style={styles.panel}>
    <Label>Choose a title and kit</Label>
        <Input autoFocus accessibilityLabel="Search titles and kits" placeholder="Search title, author, barcode or branch" value={query} onChangeText={setQuery} />
        <Note>Checked against the other loans and meetings in this schedule. Available titles have no conflicts. Difficult titles can still be chosen, but every kit has a conflict. Not possible titles cannot be chosen. Warnings do not block selection.</Note>
        <View accessibilityRole="tablist" style={styles.tiers}>
          {listOptions.map((option) => {
            const active = listFilter === option.value;
            return <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected: active }}
              onPress={() => setListFilter(option.value)} style={({ pressed }) => [styles.tier, active && styles.tierActive, pressed && uiStyles.pressed]}>
              <Text style={[styles.tierText, active && styles.tierTextActive]}>{option.label} ({counts[option.value]})</Text>
            </Pressable>;
          })}
        </View>
        <Note>{shown.length} of {groups.length} titles shown. Available first, then difficult, then not possible. Within each, least severe first: the longest gap between a return and the next pickup comes first, overlaps last.</Note>
        <Actions><Action title={exporting ? 'Preparing export…' : 'Export CSV'} disabled={exporting || !ordered.length} onPress={() => { void exportCsv(); }} /></Actions>
        <Note>The CSV lists the titles shown above, with their availability for this meeting, so the list can be shared with the club.</Note>
        {exportError ? <Message>Unable to export titles: {exportError}</Message> : null}
        <FlatList data={ordered} keyExtractor={(item) => item.group.titleId} keyboardShouldPersistTaps="handled" style={styles.list}
          ListEmptyComponent={<Note>{query.trim() || listFilter !== 'all' ? 'Nothing matches this search and filter.' : 'No titles to choose from.'}</Note>}
          renderItem={({ item }) => <TitleGroup group={item.group} tier={item.tier} score={item.score} previews={item.previews} selected={selected} pendingKitId={pendingKitId}
            onSelect={(id) => { onSelect(id); onClose(); }} />} />
        <Actions><Action title="Close picker" onPress={onClose} /></Actions>
  </View>;
}

const tierLabel: Record<ScheduleTier, string> = { available: 'Available', difficult: 'Difficult', impossible: 'Not possible' };
const tierStyle = (colors: ThemeColors): Record<ScheduleTier, { color: string }> => ({
  available: { color: colors.successText }, difficult: { color: colors.warningText }, impossible: { color: colors.dangerText },
});
const kitTierText: Record<ScheduleTier, string> = {
  available: 'Available: no conflicts',
  difficult: 'Difficult: can be chosen, but has conflicts',
  impossible: 'Not possible: cannot be checked',
};

function TitleGroup({ group, tier, score, previews, selected, pendingKitId, onSelect }: {
  group: ScheduleTitleGroup; tier: ScheduleTier; score: number | null; previews: Map<string, KitPreview>; selected: Assignment | undefined; pendingKitId: string;
  onSelect: (id: string) => void;
}) {
  const styles = useStyles();
  const uiStyles = useUiStyles();
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const reason = titleReason(group, tier, [...previews.values()], score);
  return <View style={styles.group}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}
      style={({ pressed }) => [styles.groupHeader, pressed && uiStyles.pressed]}>
      {group.title && (group.title.coverUrl || group.title.isbn.trim())
        ? <TitleCover coverUrl={group.title.coverUrl} isbn={group.title.isbn} style={styles.cover} />
        : <View style={[styles.cover, styles.coverPlaceholder]}><Text style={styles.placeholderText}>No cover</Text></View>}
      <View style={styles.groupDetails}>
        <Text style={styles.title}>{group.title?.name ?? 'Unavailable title'} {expanded ? '−' : '+'}</Text>
        <Text style={[styles.tierBadge, tierStyle(colors)[tier]]}>{tierLabel[tier]}</Text>
        <Note>{group.title?.author ?? `Missing title ${group.titleId}`} · {group.rank === null ? 'Unranked' : `Priority ${group.rank}`}
          {group.kits.some((kit) => kit.id === selected?.kitId) ? ' · Current title' : ''}</Note>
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

const useStyles = makeStyles((colors) => ({
  panel: { flexShrink: 1, gap: 10 },
  list: { flexShrink: 1 },
  tiers: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tier: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.controlBorder },
  tierActive: { backgroundColor: colors.primarySoft, borderColor: colors.primaryText },
  tierText: { color: colors.text, fontWeight: '600' },
  tierTextActive: { color: colors.primaryText },
  tierBadge: { fontWeight: '700', fontSize: 13 },
  group: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  groupHeader: { minHeight: 48, paddingVertical: 10, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  groupDetails: { flex: 1, gap: 3 },
  cover: { width: 40, height: 60, marginRight: 0, borderRadius: 4 },
  coverPlaceholder: { backgroundColor: colors.coverBackground, alignItems: 'center', justifyContent: 'center' },
  placeholderText: { fontSize: 10, color: colors.muted, textAlign: 'center' },
  title: { color: colors.text, fontWeight: '700', fontSize: 16 },
  kit: { minHeight: 48, marginLeft: 12, padding: 10, gap: 3, borderLeftWidth: 2, borderLeftColor: colors.controlBorder },
  selected: { backgroundColor: colors.primarySoft },
  kitName: { color: colors.text, fontWeight: '600' },
  warning: { color: colors.dangerText, fontWeight: '700' },
  preview: { color: colors.muted },
}));
