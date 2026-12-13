import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { catalogueMatches, indexKits, titleLabelSummary } from '../domain/kit-label-search';
import type { Kit, KitLabel, Title } from '../domain/model';
import { CardGrid } from './card-grid';
import { CollapsibleSynopsis } from './collapsible-synopsis';
import { KitLabelManager } from './kit-label-manager';
import { KitPanel } from './kit-panel';
import { PendingStatus, type PendingAction } from './pending-status';
import { TitleCover } from './title-cover';
import { Action, Actions, Card, Field, Label, Note } from './ui';
import { Text } from './text';

type TitlePanelProps = {
  titles: Title[]; kits: Kit[]; labels: KitLabel[]; query: string; onQueryChange: (query: string) => void;
  staff: boolean; saving: boolean; pendingTitleFor: (id: string) => PendingAction | null; pendingKitFor: (id: string) => PendingAction | null;
  onAddTitle: () => void; onAddKit: (titleId?: string) => void; onEdit: (title: Title) => void; onDelete: (title: Title) => void;
  onEditKit: (kit: Kit) => void; onDeleteKit: (kit: Kit) => void;
};

export function TitlePanel({ titles, kits, labels, query, onQueryChange, staff, saving, pendingTitleFor, pendingKitFor,
  onAddTitle, onAddKit, onEdit, onDelete, onEditKit, onDeleteKit }: TitlePanelProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [openSynopses, setOpenSynopses] = useState<Record<string, boolean>>({});
  const [labelsOpen, setLabelsOpen] = useState(false);
  const kitsByTitle = useMemo(() => indexKits(kits), [kits]);
  const labelById = useMemo(() => new Map(labels.map((label) => [label.id, label])), [labels]);
  const rows = titles.map((title) => {
    const related = kitsByTitle.get(title.id) ?? [];
    return { title, related, ...catalogueMatches(title, related, labelById, query) };
  }).filter((row) => row.matches);
  const kitsOpen = (id: string, matching: Set<string>) => expanded[id] ?? matching.size > 0;

  return <View style={{ gap: 12 }}>
    <Label>Titles and kits</Label>
    {staff && <Actions><Action tone="primary" title="Add title" onPress={onAddTitle} /><Action title="Add kit" onPress={() => onAddKit()} />
      <Action title={labelsOpen ? 'Hide genre and vibe management' : 'Manage genres and vibes'} onPress={() => setLabelsOpen(!labelsOpen)} /></Actions>}
    {staff && labelsOpen && <KitLabelManager labels={labels} />}
    <Field label="Search titles, authors, ISBN, barcodes or title labels" value={query} onChangeText={(value) => { setExpanded({}); onQueryChange(value); }} />
    <Note>{rows.length} of {titles.length} titles</Note>
    {rows.length === 0 && <Note>{query.trim() ? 'No matching titles or kits.' : 'No titles yet.'}</Note>}
    <CardGrid breakpoints={[760, 1500]} anyOpen={rows.some((row) => kitsOpen(row.title.id, row.matchingKitIds) || openSynopses[row.title.id])}>
    {rows.map(({ title, related, matchingKitIds }) => {
      const isExpanded = kitsOpen(title.id, matchingKitIds);
      return <Card key={title.id} grow>
        <PendingStatus action={pendingTitleFor(title.id)} />
        <View style={{ flexDirection: 'row', flexGrow: 1 }}><TitleCover coverUrl={title.coverUrl} isbn={title.isbn} style={{ width: 80, height: 120 }} /><View style={{ flex: 1, gap: 2 }}>
          <Label>{title.name}</Label>
          <Note>{title.author} {title.isbn ? `· ISBN ${title.isbn}` : ''}</Note>
          <Note>Source genres: {title.genres || 'None'} · {title.pages || 'Unknown'} pages · {title.largePrint ? 'Large print' : 'No large print'} · {title.audio ? 'Audio available' : 'No audio'}</Note>
          <Note>{titleLabelSummary(title, labelById)}</Note>
          {title.publisher || title.datePublished ? <Note>{[title.publisher, title.datePublished].filter(Boolean).join(' · ')}</Note> : null}
          {title.synopsis ? <CollapsibleSynopsis synopsis={title.synopsis} titleName={title.name} open={!!openSynopses[title.id]}
            onToggle={() => setOpenSynopses({ ...openSynopses, [title.id]: !openSynopses[title.id] })} /> : <Note>No description stored.</Note>}
          {title.notes ? <Text>Content notes: {title.notes}</Text> : null}
        </View></View>
        <Actions><Action title={`${isExpanded ? 'Hide' : 'Show'} kits (${related.length})`} expanded={isExpanded}
          accessibilityLabel={`${isExpanded ? 'Hide' : 'Show'} kits (${related.length}) for ${title.name}`}
          onPress={() => setExpanded({ ...expanded, [title.id]: !isExpanded })} />
          {staff && <Action title="Add kit" accessibilityLabel={`Add kit for ${title.name}`} onPress={() => onAddKit(title.id)} />}
          {staff && <Action disabled={saving} title="Edit title" accessibilityLabel={`Edit title ${title.name}`} onPress={() => onEdit(title)} />}
          {staff && <Action disabled={saving} tone="danger" title="Delete title" accessibilityLabel={`Delete title ${title.name}`} onPress={() => onDelete(title)} />}</Actions>
        {isExpanded && <KitPanel kits={related} matchingKitIds={matchingKitIds} staff={staff} saving={saving}
          pendingFor={pendingKitFor} onEdit={onEditKit} onDelete={onDeleteKit} />}
      </Card>;
    })}
    </CardGrid>
  </View>;
}
