import { useState } from 'react';
import { View } from 'react-native';
import type { CatalogRow } from '../../domain/catalog-list';
import type { Kit, KitLabel, KitStatus } from '../../domain/model';
import { makeStyles } from '../../theme/make-styles';
import { radius } from '../../theme/tokens';
import { CollapsibleSynopsis } from '../collapsible-synopsis';
import { OverflowMenu } from '../menu';
import { Message } from '../message';
import { PendingStatus } from '../pending-status';
import { Text } from '../text';
import { TitleCover } from '../title-cover';
import { StatusChip, type ChipTone } from '../toolbar';
import { Action, Actions, Note } from '../ui';
import { PanelSection } from '../workspace-page';
import { LabelEditor } from './label-editor';
import type { CatalogEditor } from './use-catalog-editor';

const statusTone: Record<KitStatus, ChipTone> = { available: 'success', reserved: 'info', out: 'warning', inspection: 'warning', unavailable: 'danger' };

// Everything about one title, with the changes staff make most often available in place.
export function TitleDetail({ row, labels, editor }: { row: CatalogRow; labels: KitLabel[]; editor: CatalogEditor }) {
  const styles = useStyles();
  const [synopsisOpen, setSynopsisOpen] = useState(false);
  const { title, kits, missing } = row;
  const labelIds = editor.labelDraft?.titleId === title.id ? editor.labelDraft.labelIds : title.labelIds;
  const facts: [string, string][] = [
    ['ISBN', title.isbn], ['Pages', title.pages ? String(title.pages) : ''], ['Publisher', title.publisher ?? ''], ['Published', title.datePublished ?? ''],
    ['Binding', title.binding ?? ''], ['Language', title.language ?? ''],
    ['Formats', [title.largePrint && 'Large print', title.audio && 'Audio'].filter(Boolean).join(', ')], ['Source genres', title.genres],
  ];
  return <>
    <PendingStatus action={editor.pendingFor('titles', title.id)} />
    <View style={styles.book}>
      <TitleCover coverUrl={title.coverUrl} isbn={title.isbn} style={{ width: 80, height: 120, marginRight: 0 }} />
      <View style={styles.bookText}>
        <Text style={styles.author}>{title.author}</Text>
        {missing.length > 0 && <View style={styles.missing}>{missing.map((item) => <StatusChip key={item} tone="warning">{item}</StatusChip>)}</View>}
      </View>
    </View>
    <View style={{ gap: 10 }}>
      <LabelEditor labels={labels} selectedIds={labelIds} disabled={editor.busy} onCreate={editor.createLabel} onChange={(ids) => editor.changeLabels(title.id, ids)} />
      {editor.labelsDirty && <Actions>
        <Action tone="primary" title={editor.saving ? 'Saving…' : 'Save labels'} disabled={editor.busy} onPress={() => { void editor.saveLabels(); }} />
        <Action title="Undo" accessibilityLabel="Undo genre and vibe changes" disabled={editor.busy} onPress={() => editor.changeLabels(title.id, title.labelIds)} />
      </Actions>}
      {editor.labelError ? <Message accessibilityRole="alert">{editor.labelError}</Message> : null}
    </View>
    <PanelSection title={`Kits (${kits.length})`}>
      {[...kits].sort((a, b) => a.barcode.localeCompare(b.barcode)).map((kit) => <KitRow key={kit.id} kit={kit} match={row.matchingKitIds.has(kit.id)} editor={editor} />)}
      <Action title="Add kit" accessibilityLabel={`Add kit for ${title.name}`} disabled={editor.busy} onPress={() => editor.leaveLabels(() => editor.addKit(title.id))} />
    </PanelSection>
    <PanelSection title="About">
      {title.synopsis ? <CollapsibleSynopsis synopsis={title.synopsis} titleName={title.name} open={synopsisOpen} onToggle={() => setSynopsisOpen(!synopsisOpen)} /> : <Note>No description stored.</Note>}
      {title.notes ? <Text>Content notes: {title.notes}</Text> : null}
      <View style={styles.facts}>{facts.filter(([, value]) => value).map(([label, value]) => <View key={label} style={styles.fact}>
        <Text style={[styles.small, styles.factLabel]}>{label}</Text>
        <Text selectable style={styles.factValue}>{value}</Text>
      </View>)}</View>
    </PanelSection>
  </>;
}

function KitRow({ kit, match, editor }: { kit: Kit; match: boolean; editor: CatalogEditor }) {
  const styles = useStyles();
  return <View style={[styles.kit, match && styles.kitMatch]}>
    <View style={styles.kitText}>
      <PendingStatus action={editor.pendingFor('kits', kit.id)} />
      <Text style={styles.barcode}>{kit.barcode}</Text>
      <Text style={styles.small}>{[kit.branch, `${kit.copies} ${kit.copies === 1 ? 'copy' : 'copies'}`, kit.extras].filter(Boolean).join(' · ')}</Text>
      {kit.components.length > 0 && <Text numberOfLines={2} style={styles.small}>{`Copy barcodes: ${kit.components.join(', ')}`}</Text>}
    </View>
    <StatusChip tone={statusTone[kit.status]}>{kit.status}</StatusChip>
    <OverflowMenu label={`Actions for ${kit.barcode}`} disabled={editor.busy} items={[
      { title: 'Edit kit', icon: 'edit', onPress: () => editor.leaveLabels(() => editor.editKit(kit.id)) },
      { title: 'Delete kit', icon: 'trash', danger: true, onPress: () => editor.deleteKit(kit.id) },
    ]} />
  </View>;
}

const useStyles = makeStyles((colors) => ({
  book: { flexDirection: 'row', gap: 14 },
  bookText: { flex: 1, gap: 8 },
  author: { fontSize: 15, lineHeight: 21 },
  missing: { alignItems: 'flex-start', gap: 5 },
  kit: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 10, paddingVertical: 6, borderWidth: 1, borderColor: colors.border, borderRadius: radius.control },
  kitMatch: { borderColor: colors.primaryText, backgroundColor: colors.primarySoft },
  kitText: { flex: 1, gap: 1 },
  barcode: { fontWeight: '600', fontSize: 14, lineHeight: 19 },
  small: { fontSize: 13, lineHeight: 18, color: colors.muted },
  facts: { gap: 5 },
  fact: { flexDirection: 'row', gap: 10 },
  factLabel: { width: 96 },
  factValue: { flex: 1, fontSize: 13, lineHeight: 18 },
}));
