import { useMemo, useState, type ReactNode } from 'react';
import { ScrollView, View, type DimensionValue } from 'react-native';
import { titleLabelSummary, preferenceMatches } from '../domain/kit-label-search';
import type { KitLabel, Mark, Title } from '../domain/model';
import { useGalleryColumns } from './gallery-columns';
import { TitleCard } from './title-card';
import { SearchInput, Segmented, ToolButton } from './toolbar';
import { Action, Note } from './ui';
import { makeStyles } from '../theme/make-styles';

const PAGE_SIZE = 18;
export type GalleryTab = 'browse' | 'wont' | 'read';

// The titles a member can still choose, and the ones they have set aside.
export function TitleGallery({ titles, labels, marks, disabled, columns: panelColumns, tab, onTab, labelIds, filterOpen, onFilter, onMark, onShowDetails, footer }: {
  titles: Title[]; labels: KitLabel[]; marks: Record<string, Mark>; disabled: boolean;
  columns?: number;
  // Without `onTab`, the page shows the tabs itself.
  tab: GalleryTab; onTab?: (tab: GalleryTab) => void;
  // The genre and vibe filter is kept by the page, which shows it in a panel.
  labelIds: string[]; filterOpen: boolean; onFilter: () => void;
  onMark: (titleId: string, value: Mark | null) => void;
  onShowDetails: (titleId: string) => void;
  footer?: ReactNode;
}) {
  const styles = useStyles();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);
  const defaultColumns = useGalleryColumns();
  const columns = panelColumns ?? defaultColumns;
  const cardWidth: DimensionValue = `${100 / columns}%`;

  const labelById = useMemo(() => new Map(labels.map((label) => [label.id, label])), [labels]);
  const wont = titles.filter((title) => marks[title.id] === 'wont');
  const read = titles.filter((title) => marks[title.id] === 'read');
  const shown = tab === 'wont' ? wont : tab === 'read' ? read
    : titles.filter((title) => !marks[title.id] && preferenceMatches(title, labelById, query, labelIds));
  const empty = tab === 'wont' ? 'Titles you mark as Won’t read are kept here, and can be restored.'
    : tab === 'read' ? 'Titles you mark as Already read are kept here. This is separate from your club’s reading history.'
      : query || labelIds.length ? 'No matching titles to add.' : 'No more titles to add.';

  return <View style={styles.fill}>
    {onTab && <View style={styles.tabs}>
      <Segmented label="Titles" value={tab} onChange={(next) => { onTab(next); setLimit(PAGE_SIZE); }}
        options={[{ value: 'browse', title: 'Browse' }, { value: 'wont', title: `Won’t read (${wont.length})` }, { value: 'read', title: `Already read (${read.length})` }]} />
    </View>}
    {tab === 'browse' && <View style={styles.search}>
      <SearchInput label="Find a title" value={query} placeholder="Title, author, ISBN or genre" onChangeText={(value) => { setQuery(value); setLimit(PAGE_SIZE); }} />
      {labels.length > 0 && <ToolButton title="Filter" icon="filter" label={`Filter by genre or vibe${labelIds.length ? `, ${labelIds.length} selected` : ''}`} count={labelIds.length || undefined}
        active={labelIds.length > 0} open={filterOpen} onPress={onFilter} />}
    </View>}
    <ScrollView key={tab} style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {shown.length === 0 && <Note>{empty}</Note>}
      <View style={styles.grid}>
        {shown.slice(0, limit).map((title, index) => <TitleCard key={title.id} title={title} width={cardWidth} disabled={disabled} hidden={tab === 'browse' ? undefined : tab}
          enterDelay={Math.min(index % PAGE_SIZE, 10) * 30}
          kitLabels={titleLabelSummary(title, labelById)}
          onSelect={() => onMark(title.id, 'selected')} onDismiss={() => onMark(title.id, 'wont')} onRead={() => onMark(title.id, 'read')}
          onRestore={() => onMark(title.id, null)} onShowDetails={() => onShowDetails(title.id)} />)}
      </View>
      {shown.length > limit && <Action title={`Show more titles (${shown.length - limit} remaining)`} onPress={() => setLimit(limit + PAGE_SIZE)} />}
      {footer}
    </ScrollView>
  </View>;
}

const useStyles = makeStyles(() => ({
  fill: { flex: 1, minHeight: 0 },
  tabs: { flexDirection: 'row', paddingBottom: 8 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 8 },
  content: { gap: 12, paddingTop: 4, paddingBottom: 32 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
}));
