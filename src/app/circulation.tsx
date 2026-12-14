import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Notice } from '../components/banner';
import { DialogFrame } from '../components/dialog';
import { Icon } from '../components/icon';
import { useDraftNavigationGuard } from '../components/navigation-guard';
import { ScreenGate } from '../components/screen-gate';
import { Text } from '../components/text';
import { TitleCover } from '../components/title-cover';
import { SearchInput, StatusChip, Toolbar, ToolButton, type ChipTone } from '../components/toolbar';
import { Action, Actions, Field, Label, Note } from '../components/ui';
import { PanelSection, WorkspacePage, type PagePanel } from '../components/workspace-page';
import { today } from '../domain/dates';
import { circulate } from '../domain/logic';
import type { Event, Kit, KitStatus, Title } from '../domain/model';
import { saveEvent } from '../state/api';
import { useShared } from '../state/shared';
import { useStore } from '../state/store';
import { makeStyles } from '../theme/make-styles';
import { useTheme } from '../theme/theme-provider';
import { radius } from '../theme/tokens';

export default function Circulation() {
  return <ScreenGate staffOnly><CirculationContent /></ScreenGate>;
}

const statuses: Record<KitStatus, { title: string; tone: ChipTone }> = {
  available: { title: 'Available', tone: 'success' }, reserved: { title: 'Reserved', tone: 'info' }, out: { title: 'Out', tone: 'warning' },
  inspection: { title: 'Inspection', tone: 'warning' }, unavailable: { title: 'Unavailable', tone: 'danger' },
};
type Filter = KitStatus | 'overdue';
type KitRow = { kit: Kit; title: Title | undefined; due: string | null; overdue: boolean };

function CirculationContent() {
  const { data } = useStore();
  const shared = useShared();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter | null>(null);
  const [openId, setOpenId] = useState('');
  const [notes, setNotes] = useState('');
  const [complete, setComplete] = useState(true);
  const [inspectId, setInspectId] = useState('');
  const [returned, setReturned] = useState('');
  const [missing, setMissing] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  // What to do once unsaved notes or an unfinished inspection are discarded.
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const inspectedKit = data.kits.find((kit) => kit.id === inspectId);
  const dirty = notes.trim() !== '' || (!!inspectId && (returned !== String(inspectedKit?.copies ?? '') || missing.length > 0 || !complete));
  const navigationConfirmation = useDraftNavigationGuard(dirty, shared.saving);

  const rows = useMemo<KitRow[]>(() => {
    const titles = new Map(data.titles.map((title) => [title.id, title]));
    const published = new Set(data.cycles.filter((cycle) => cycle.status === 'published').map((cycle) => cycle.id));
    return data.kits.map((kit) => {
      // The loan a kit is out on is the latest published one whose pickup date has come.
      const loan = kit.status === 'out' ? data.assignments.filter((item) => item.kitId === kit.id && item.ready <= today() && published.has(item.cycleId))
        .sort((a, b) => b.ready.localeCompare(a.ready))[0] : undefined;
      return { kit, title: titles.get(kit.titleId), due: loan?.due ?? null, overdue: !!loan && loan.due < today() };
    }).sort((a, b) => (a.title?.name ?? '').localeCompare(b.title?.name ?? '') || a.kit.barcode.localeCompare(b.kit.barcode));
  }, [data]);

  const matches = (row: KitRow, value: Filter | null) => !value || (value === 'overdue' ? row.overdue : row.kit.status === value);
  const search = query.trim().toLowerCase();
  const shown = rows.filter((row) => matches(row, filter) && `${row.kit.barcode} ${row.title?.name ?? ''}`.toLowerCase().includes(search));
  const open = rows.find((row) => row.kit.id === openId);

  function reset() { setNotes(''); setInspectId(''); setMissing([]); setComplete(true); }
  function show(kitId: string) {
    const next = () => { reset(); setOpenId(kitId); };
    if (shared.saving) return;
    if (dirty) setLeaving(() => next); else next();
  }

  function record(kitId: string, action: Event['action']) {
    const kit = data.kits.find((item) => item.id === kitId);
    const sharedKit = shared.data.kits.find((item) => item.id === kitId);
    if (!kit || !sharedKit) { setMessage('Kit is unavailable. Refresh shared data before recording circulation.'); return; }
    const inspection = action === 'inspected'
      ? { returnedCopies: returned.trim() ? Number(returned) : -1, missingComponents: missing }
      : undefined;
    try {
      const next = circulate(data, kitId, action, notes, complete, inspection);
      const event = next.events[next.events.length - 1];
      const inspectionComplete = action === 'inspected' && inspection
        ? complete && inspection.returnedCopies === kit.copies && inspection.missingComponents.length === 0
        : complete;
      void shared.mutate(() => saveEvent(kitId, event, sharedKit.revision, inspectionComplete))
        .then(() => { setNotes(''); setInspectId(''); setMissing([]); setMessage(`${kit.barcode}: ${action}.`); })
        .catch((error: unknown) => setMessage(error instanceof Error ? error.message : 'Unable to record circulation.'));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to record circulation.');
    }
  }

  const panel: PagePanel | null = open ? { key: open.kit.id, title: open.title?.name ?? 'Unavailable title', onClose: () => show(''),
    content: <>
      <KitSummary row={open} />
      <PanelSection title="Record">
        <Field label="Event notes, optional" value={notes} onChangeText={setNotes} />
        {inspectId === open.kit.id && open.kit.status === 'inspection' ? <>
          <Field label="Copies returned" value={returned} onChangeText={setReturned} />
          {open.kit.components.length > 0 && <Note>Mark missing components:</Note>}
          <Actions>{open.kit.components.map((part) => <Action key={part} selected={missing.includes(part)} title={`${part}${missing.includes(part) ? ' · missing' : ''}`} onPress={() =>
            setMissing(missing.includes(part) ? missing.filter((value) => value !== part) : [...missing, part])} />)}</Actions>
          <Action selected={!complete} title={`Damage or other issue: ${complete ? 'no' : 'yes'}`} onPress={() => setComplete(!complete)} />
          <Actions><Action tone="primary" title="Save inspection" disabled={shared.saving} onPress={() => record(open.kit.id, 'inspected')} />
            <Action title="Cancel inspection" onPress={() => { setInspectId(''); setMissing([]); setComplete(true); }} /></Actions>
        </> : <Actions>
          {(open.kit.status === 'available' || open.kit.status === 'reserved') && <><Action tone="primary" title="Pick up" disabled={shared.saving} onPress={() => record(open.kit.id, 'picked up')} />
            <Action title="Deliver" disabled={shared.saving} onPress={() => record(open.kit.id, 'delivered')} /></>}
          {open.kit.status === 'available' && <Action title="Reserve" disabled={shared.saving} onPress={() => record(open.kit.id, 'reserved')} />}
          {open.kit.status === 'out' && <Action tone="primary" title="Return" disabled={shared.saving} onPress={() => record(open.kit.id, 'returned')} />}
          {open.kit.status === 'inspection' && <Action tone="primary" title="Inspect returned kit" disabled={shared.saving} onPress={() => { setInspectId(open.kit.id); setReturned(String(open.kit.copies)); setMissing([]); setComplete(true); }} />}
          {open.kit.status === 'unavailable' && <Action tone="primary" title="Resolve and make available" disabled={shared.saving} onPress={() => record(open.kit.id, 'resolved')} />}
        </Actions>}
      </PanelSection>
      <History events={data.events.filter((event) => event.kitId === open.kit.id)} />
    </> } : null;

  return <WorkspacePage title="Circulation" scroll={false} panel={panel}
    context={<Text numberOfLines={1}>{shown.length === rows.length ? `${rows.length} kits` : `${shown.length} of ${rows.length} kits`}</Text>}
    toolbar={<Toolbar>
      <SearchInput label="Find a kit by barcode or title" placeholder="Find a kit by barcode or title" value={query} onChangeText={setQuery} />
      {(['overdue', 'out', 'inspection', 'reserved', 'available', 'unavailable'] as const).map((value) => {
        const count = rows.filter((row) => matches(row, value)).length;
        return (count > 0 || filter === value) && <ToolButton key={value} title={value === 'overdue' ? 'Overdue' : statuses[value].title} count={count} active={filter === value}
          tone={value === 'overdue' ? 'danger' : 'default'} onPress={() => setFilter(filter === value ? null : value)} />;
      })}
    </Toolbar>}
    banner={message ? <Notice onDismiss={() => setMessage('')}>{message}</Notice> : null}>
    {navigationConfirmation}
    <KitTable rows={shown} openId={openId} onOpen={(kitId) => { if (kitId !== openId) show(kitId); }}
      empty={rows.length ? 'No kits match.' : 'No shared kits are available. Staff can create kits in the Catalog, or an administrator can run the demo seed.'} />
    <Modal transparent visible={!!leaving} onRequestClose={() => setLeaving(null)} accessibilityLabel="Discard unsaved changes"><DialogFrame>
      <Label>Discard unsaved changes?</Label><Note>Your notes or inspection have not been saved.</Note>
      <Actions><Action tone="danger" title="Discard changes" onPress={() => { const next = leaving; setLeaving(null); next?.(); }} /><Action title="Keep editing" onPress={() => setLeaving(null)} /></Actions>
    </DialogFrame></Modal>
  </WorkspacePage>;
}

function KitTable({ rows, openId, onOpen, empty }: { rows: KitRow[]; openId: string; onOpen: (kitId: string) => void; empty: string }) {
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  return <ScrollView style={styles.fill} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
    {rows.length === 0 && <Text style={styles.empty}>{empty}</Text>}
    {width > 0 && rows.map((row) => <KitLine key={row.kit.id} row={row} wide={width >= 600} selected={row.kit.id === openId} onPress={() => onOpen(row.kit.id)} />)}
  </ScrollView>;
}

function KitLine({ row, wide, selected, onPress }: { row: KitRow; wide: boolean; selected: boolean; onPress: () => void }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [hovered, setHovered] = useState(false);
  const { kit, title, due, overdue } = row;
  const name = title?.name ?? 'Unavailable title';
  const dueText = due ? `${overdue ? 'Overdue since' : 'Due'} ${due}` : '';
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={`${name}, ${kit.barcode}, ${statuses[kit.status].title}${dueText ? `, ${dueText}` : ''}`}
    onPress={onPress} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} style={[styles.row, hovered && styles.hovered, selected && styles.selected]}>
    <TitleCover coverUrl={title?.coverUrl} isbn={title?.isbn ?? ''} style={styles.cover} />
    <View style={styles.main}>
      <Text numberOfLines={1} style={styles.name}>{name}</Text>
      <Text numberOfLines={1} style={styles.cell}>{`${kit.barcode} · ${kit.branch} · ${kit.copies} copies`}</Text>
      {!wide && dueText ? <Text style={[styles.cell, overdue && styles.overdue]}>{dueText}</Text> : null}
    </View>
    {wide && <Text numberOfLines={1} style={[styles.cell, styles.due, overdue && styles.overdue]}>{dueText}</Text>}
    <View style={wide && styles.status}><StatusChip tone={statuses[kit.status].tone}>{statuses[kit.status].title}</StatusChip></View>
    <Icon name="chevronRight" size={15} color={colors.muted} />
  </Pressable>;
}

function KitSummary({ row }: { row: KitRow }) {
  const styles = useStyles();
  const { kit, title, due, overdue } = row;
  return <View style={styles.summary}>
    <TitleCover coverUrl={title?.coverUrl} isbn={title?.isbn ?? ''} style={{ width: 56, height: 84, marginRight: 0 }} />
    <View style={{ flex: 1, gap: 4, alignItems: 'flex-start' }}>
      <Text style={styles.name}>{kit.barcode}</Text>
      <Text style={styles.cell}>{`${kit.branch} · ${kit.copies} copies`}</Text>
      <StatusChip tone={statuses[kit.status].tone}>{statuses[kit.status].title}</StatusChip>
      {due && <Text style={[styles.cell, overdue && styles.overdue]}>{`${overdue ? 'Overdue since' : 'Due'} ${due}`}</Text>}
    </View>
  </View>;
}

function History({ events }: { events: Event[] }) {
  const styles = useStyles();
  return <PanelSection title={`History (${events.length})`}>
    {events.length === 0 && <Note>Nothing recorded yet.</Note>}
    <View>{[...events].sort((a, b) => b.at.localeCompare(a.at)).map((event) => <View key={event.id} style={styles.event}>
      <Text style={styles.name}>{event.action.charAt(0).toUpperCase() + event.action.slice(1)}</Text>
      <Text style={styles.cell}>{[new Date(event.at).toLocaleString(), event.returnedCopies !== undefined && `${event.returnedCopies} returned`,
        event.missingComponents?.length && `Missing: ${event.missingComponents.join(', ')}`, event.notes].filter(Boolean).join(' · ')}</Text>
    </View>)}</View>
  </PanelSection>;
}

const useStyles = makeStyles((colors) => ({
  fill: { flex: 1, minHeight: 0 },
  content: { paddingBottom: 32 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingHorizontal: 8, paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: colors.border },
  hovered: { backgroundColor: colors.hover },
  selected: { backgroundColor: colors.primarySoft, borderRadius: radius.small },
  cover: { width: 34, height: 51, marginRight: 0, borderRadius: 3 },
  main: { flex: 1, minWidth: 0 },
  name: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  cell: { fontSize: 13, lineHeight: 18, color: colors.muted },
  due: { width: 170 },
  overdue: { color: colors.dangerText, fontWeight: '600' },
  status: { width: 104, alignItems: 'flex-start' },
  empty: { color: colors.muted, paddingVertical: 24 },
  summary: { flexDirection: 'row', gap: 14 },
  event: { paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.border },
}));
