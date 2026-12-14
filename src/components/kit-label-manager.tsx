import { useState } from 'react';
import { View } from 'react-native';
import type { KitLabel, Title } from '../domain/model';
import { deleteKitLabel, previewKitLabelDeletion, saveKitLabel, type KitLabelDeletionPreview } from '../state/api';
import { useShared } from '../state/shared';
import { Text } from './text';
import { Segmented } from './toolbar';
import { Action, Actions, Field, IconButton, Note } from './ui';
import { Message } from './message';

// The shared lists of genres and vibes that titles choose from.
export function KitLabelManager({ labels, titles }: { labels: KitLabel[]; titles: readonly Title[] }) {
  const shared = useShared();
  const [category, setCategory] = useState<KitLabel['category']>('genre');
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<KitLabel | null>(null);
  const [preview, setPreview] = useState<KitLabelDeletionPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    if (!name.trim()) { setError('Enter a label name.'); return; }
    setBusy(true); setError('');
    try {
      await shared.mutate(() => saveKitLabel(editing ? { ...editing, name: name.trim() } : { category, name: name.trim() }));
      setName(''); setEditing(null);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Unable to save the label.');
    } finally { setBusy(false); }
  }

  async function requestDelete(label: KitLabel) {
    setBusy(true); setError(''); setPreview(null);
    try { setPreview(await previewKitLabelDeletion(label)); }
    catch (cause: unknown) { setError(cause instanceof Error ? cause.message : 'Unable to review label deletion.'); }
    finally { setBusy(false); }
  }

  async function confirmDelete() {
    if (!preview) return;
    setBusy(true); setError('');
    try {
      await shared.mutate(() => deleteKitLabel(preview));
      if (editing?.id === preview.label.id) { setEditing(null); setName(''); }
      setPreview(null);
    } catch (cause: unknown) {
      setPreview(null);
      setError(cause instanceof Error ? cause.message : 'Unable to delete the label.');
    } finally { setBusy(false); }
  }

  const own = labels.filter((label) => label.category === category).sort((a, b) => a.name.localeCompare(b.name));
  const count = (label: KitLabel) => titles.filter((title) => title.labelIds.includes(label.id)).length;

  return <View style={{ gap: 14 }}>
    <Note>Shared by every title. Keep them short. ISBNdb source genres are separate.</Note>
    <View style={{ flexDirection: 'row' }}><Segmented label="Label list" disabled={busy || shared.saving} value={category}
      options={[{ value: 'genre', title: 'Genres' }, { value: 'vibe', title: 'Book-club vibes' }]}
      onChange={(value) => { setCategory(value); setEditing(null); setName(''); setPreview(null); setError(''); }} /></View>
    <Field label={editing ? `Rename ${editing.name}` : `New ${category}`} value={name} onChangeText={setName} editable={!busy && !shared.saving} />
    <Actions><Action title={editing ? 'Save label name' : 'Add label'} disabled={busy || shared.saving} onPress={() => { void save(); }} />
      {editing && <Action title="Cancel label edit" disabled={busy || shared.saving} onPress={() => { setEditing(null); setName(''); setError(''); }} />}</Actions>
    {error ? <Message accessibilityRole="alert">{error}</Message> : null}
    {own.length === 0 && <Note>No labels in this list yet.</Note>}
    <View>{own.map((label) => <View key={label.id}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Text style={{ flex: 1 }}>{label.name}</Text>
        <Note>{count(label)}</Note>
        <IconButton icon="edit" size={16} label={`Rename ${label.name}`} disabled={busy || shared.saving} onPress={() => { setEditing(label); setName(label.name); setPreview(null); setError(''); }} />
        <IconButton icon="trash" size={16} label={`Delete ${label.name}`} disabled={busy || shared.saving} onPress={() => { void requestDelete(label); }} />
      </View>
    {preview?.label.id === label.id && <View style={{ gap: 8, paddingBottom: 12 }}>
      <Note>Delete “{preview.label.name}” and remove it from {preview.titleCount} {preview.titleCount === 1 ? 'title' : 'titles'}? Titles, kits and schedules will not be deleted.</Note>
      <Actions><Action tone="danger" title="Confirm label deletion" disabled={busy || shared.saving} onPress={() => { void confirmDelete(); }} />
        <Action title="Keep label" disabled={busy || shared.saving} onPress={() => setPreview(null)} /></Actions>
    </View>}
    </View>)}</View>
  </View>;
}
