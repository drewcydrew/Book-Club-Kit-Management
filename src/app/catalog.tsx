import { useMemo, useState } from 'react';
import { Notice } from '../components/banner';
import { CatalogDialogs } from '../components/catalog/catalog-forms';
import { CatalogGallery } from '../components/catalog/catalog-gallery';
import { CatalogTable } from '../components/catalog/catalog-table';
import { LabelFilter } from '../components/catalog/label-filter';
import { TitleDetail } from '../components/catalog/title-detail';
import { useCatalogEditor } from '../components/catalog/use-catalog-editor';
import { KitLabelManager } from '../components/kit-label-manager';
import { ListViewSwitch, useListView } from '../components/list-view';
import { MenuButton, OverflowMenu } from '../components/menu';
import { ScreenGate } from '../components/screen-gate';
import { Text } from '../components/text';
import { SearchInput, Toolbar, ToolButton } from '../components/toolbar';
import { Action } from '../components/ui';
import { WorkspacePage, type PagePanel } from '../components/workspace-page';
import { catalogRows, missingDetails, type CatalogSort } from '../domain/catalog-list';
import { indexKits } from '../domain/kit-label-search';
import { useStore } from '../state/store';
import { useTheme } from '../theme/theme-provider';

export default function Catalog() {
  return <ScreenGate staffOnly><CatalogContent /></ScreenGate>;
}

// The list sorts from its headings; the gallery has none, so it offers the same orders in a menu.
const sorts: { title: string; sort: CatalogSort }[] = [
  { title: 'Title A to Z', sort: { key: 'title', descending: false } }, { title: 'Title Z to A', sort: { key: 'title', descending: true } },
  { title: 'Author A to Z', sort: { key: 'author', descending: false } }, { title: 'Author Z to A', sort: { key: 'author', descending: true } },
  { title: 'Most kits', sort: { key: 'kits', descending: true } }, { title: 'Fewest kits', sort: { key: 'kits', descending: false } },
];

type Panel = { kind: 'title'; id: string } | { kind: 'filter' } | { kind: 'labels' };

function CatalogContent() {
  const { colors } = useTheme();
  const { data } = useStore();
  const [query, setQuery] = useState('');
  const [filterIds, setFilterIds] = useState<string[]>([]);
  const [needsDetails, setNeedsDetails] = useState(false);
  const [sort, setSort] = useState<CatalogSort>({ key: 'title', descending: false });
  const [view, setView] = useListView('catalog');
  const [panel, setPanel] = useState<Panel | null>(null);
  // After saving, show the title that was added or changed.
  const editor = useCatalogEditor(data, (id) => { if (id) setPanel({ kind: 'title', id }); });

  const kitsByTitle = useMemo(() => indexKits(data.kits), [data.kits]);
  const labelById = useMemo(() => new Map(data.kitLabels.map((label) => [label.id, label])), [data.kitLabels]);
  // A label deleted from the shared lists stops filtering.
  const labelIds = useMemo(() => filterIds.filter((id) => labelById.has(id)), [filterIds, labelById]);
  const rows = useMemo(() => catalogRows(data.titles, kitsByTitle, labelById, { query, labelIds, needsDetails }, sort),
    [data.titles, kitsByTitle, labelById, query, labelIds, needsDetails, sort]);
  const incomplete = useMemo(() => data.titles.filter((title) => missingDetails(title, kitsByTitle.get(title.id) ?? [], labelById).length > 0).length, [data.titles, kitsByTitle, labelById]);
  // Found even when the filters hide it, so saving a title's genre never closes it.
  const openId = panel?.kind === 'title' ? panel.id : null;
  const openRow = useMemo(() => openId ? rows.find((row) => row.title.id === openId)
    ?? catalogRows(data.titles.filter((title) => title.id === openId), kitsByTitle, labelById, { query: '', labelIds: [], needsDetails: false }, sort)[0] : undefined,
    [openId, rows, data.titles, kitsByTitle, labelById, sort]);
  const filtering = !!query.trim() || labelIds.length > 0 || needsDetails;

  const show = (next: Panel | null) => editor.leaveLabels(() => setPanel(next));
  const toggle = (kind: 'filter' | 'labels') => show(panel?.kind === kind ? null : { kind });
  const onClose = () => show(null);
  const select = (id: string) => { if (id !== openId) show({ kind: 'title', id }); };
  const sortedBy = sorts.find((option) => option.sort.key === sort.key && option.sort.descending === sort.descending)!;
  const empty = filtering ? 'No titles match. Clear the search or filters to see them all.' : 'No titles yet. Add one to start the catalog.';

  const pagePanel: PagePanel | null = openRow ? {
    key: `title:${openRow.title.id}`, title: openRow.title.name, onClose, content: <TitleDetail key={openRow.title.id} row={openRow} labels={data.kitLabels} editor={editor} />,
    footer: <>
      <Action tone="primary" title="Edit details" accessibilityLabel={`Edit title ${openRow.title.name}`} disabled={editor.busy} onPress={() => editor.leaveLabels(() => editor.editTitle(openRow.title.id))} />
      <Action tone="danger" title="Delete" accessibilityLabel={`Delete title ${openRow.title.name}`} disabled={editor.busy} onPress={() => editor.deleteTitle(openRow.title.id)} />
    </>,
  } : panel?.kind === 'filter' ? { key: 'filter', title: 'Genres and vibes', onClose, content: <LabelFilter labels={data.kitLabels} titles={data.titles} selectedIds={labelIds} onChange={setFilterIds} /> }
    : panel?.kind === 'labels' ? { key: 'labels', title: 'Manage genres and vibes', onClose, content: <KitLabelManager labels={data.kitLabels} titles={data.titles} /> }
      : null;

  return <WorkspacePage title="Catalog & kits" scroll={false} panel={pagePanel}
    context={<Text numberOfLines={1} style={{ color: colors.muted }}>{filtering ? `${rows.length} of ${data.titles.length} titles` : `${data.titles.length} titles`}</Text>}
    actions={<>
      <Action tone="primary" title="Add title" disabled={editor.busy} onPress={() => editor.leaveLabels(editor.addTitle)} />
      <OverflowMenu label="Catalog actions" items={[
        { title: 'Add kit', icon: 'plus', detail: 'For a title already in the catalog', disabled: editor.busy, onPress: () => editor.leaveLabels(() => editor.addKit()) },
        { title: 'Manage genres and vibes', icon: 'edit', detail: 'Rename or delete shared labels', onPress: () => show({ kind: 'labels' }) },
      ]} />
    </>}
    toolbar={<Toolbar>
      <ListViewSwitch value={view} onChange={setView} />
      <SearchInput label="Search titles, authors, ISBN, barcodes or title labels" placeholder="Search titles, authors, ISBNs or barcodes" value={query} onChangeText={setQuery} />
      <ToolButton title="Genres and vibes" icon="filter" count={labelIds.length || undefined} active={labelIds.length > 0} open={panel?.kind === 'filter'} onPress={() => toggle('filter')} />
      {view === 'gallery' && <MenuButton title={sortedBy.title} label="Sort" items={sorts.map((option) => ({ title: option.title, selected: option === sortedBy, onPress: () => setSort(option.sort) }))} />}
      {(incomplete > 0 || needsDetails) && <ToolButton title="Needs details" count={incomplete} active={needsDetails} onPress={() => setNeedsDetails(!needsDetails)} />}
      {filtering && <ToolButton title="Clear" icon="close" label="Clear search and filters" onPress={() => { setQuery(''); setFilterIds([]); setNeedsDetails(false); }} />}
    </Toolbar>}
    banner={editor.message ? <Notice onDismiss={() => editor.setMessage('')}>{editor.message}</Notice> : null}>
    {view === 'gallery' ? <CatalogGallery rows={rows} selectedId={openId} onSelect={select} empty={empty} />
      : <CatalogTable rows={rows} selectedId={openId} sort={sort} onSort={setSort} onSelect={select} empty={empty} />}
    <CatalogDialogs data={data} editor={editor} />
  </WorkspacePage>;
}
