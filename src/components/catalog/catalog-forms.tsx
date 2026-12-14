import { useState, type ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import type { Data, Kit, Title } from '../../domain/model';
import { dialogPanel } from '../../theme/dialog';
import { makeStyles } from '../../theme/make-styles';
import { useTheme } from '../../theme/theme-provider';
import { radius } from '../../theme/tokens';
import { Icon } from '../icon';
import { Message } from '../message';
import { PendingStatus } from '../pending-status';
import { Text } from '../text';
import { TitlePicker } from '../title-picker';
import { Action, Actions, Field, Label, Note } from '../ui';
import { LabelEditor } from './label-editor';
import { lookupMessage, titleSearchMessage, type CatalogEditor, type KitDraft, type TitleDraft } from './use-catalog-editor';

// The dialogs for adding, editing and deleting. Save and Cancel stay in view while the form scrolls.
export function CatalogDialogs({ data, editor }: { data: Data; editor: CatalogEditor }) {
  const styles = useStyles();
  const { draft, confirmDiscard } = editor;
  const discardContent = <View style={styles.content}>
    <Label>Discard unsaved changes?</Label>
    <Note>Your changes have not been saved.</Note>
    <Actions>
      <Action tone="danger" title="Discard changes" onPress={editor.discard} />
      <Action title="Keep editing" onPress={editor.keepEditing} />
    </Actions>
  </View>;
  return <>
    {draft && <Modal transparent visible onRequestClose={confirmDiscard ? editor.keepEditing : editor.close} accessibilityLabel={`${draft.value.id ? 'Edit' : 'Add'} ${draft.kind}`}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.dialog}>
          {/* Hidden rather than removed, so an open section stays open if staff keep editing. */}
          <View style={[styles.form, confirmDiscard && { display: 'none' }]}>
            <View style={styles.header}><Label>{draft.value.id ? `Edit ${draft.kind}` : `Add ${draft.kind}`}</Label></View>
            <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
              {draft.kind === 'title' ? <TitleForm data={data} draft={draft} editor={editor} /> : <KitForm data={data} draft={draft} editor={editor} />}
            </ScrollView>
            <View style={styles.footer}>
              {editor.formError ? <Message accessibilityRole="alert">{editor.formError}</Message> : null}
              {editor.recovery && <>
                <Note>Refresh and inspect the shared catalog before retrying. Close and reopen an existing record to edit the latest version.</Note>
                <Action title="Refresh shared data" disabled={editor.busy} onPress={() => { void editor.refreshAndReload(); }} />
              </>}
              <Actions>
                {editor.pending && <PendingStatus action={editor.pending.action} />}
                <Action tone="primary" title={`Save ${draft.kind}`} disabled={editor.busy || !!editor.recovery} onPress={() => { void editor.save(); }} />
                <Action title="Cancel" disabled={editor.busy} onPress={editor.close} />
              </Actions>
            </View>
          </View>
          {confirmDiscard && discardContent}
        </View>
      </KeyboardAvoidingView>
    </Modal>}
    {!draft && confirmDiscard && <Modal transparent visible onRequestClose={editor.keepEditing} accessibilityLabel="Discard unsaved changes">
      <View style={styles.backdrop}><View style={[styles.dialog, styles.small]}>{discardContent}</View></View>
    </Modal>}
    {editor.deleting && <Modal transparent visible onRequestClose={editor.closeDelete} accessibilityLabel={`Delete ${editor.deleting.kind === 'titles' ? 'title' : 'kit'}`}>
      <View style={styles.backdrop}><View style={[styles.dialog, styles.small]}><ScrollView contentContainerStyle={styles.content}>
        <Label>Delete {editor.deleting.name}?</Label>
        <Note>{editor.deleting.kind === 'titles'
          ? 'This removes the title for every user, along with its kits, their club links, circulation history, schedule assignments, ballot marks, finalized rankings and club history.'
          : 'This removes the kit for every user. A kit that a shared schedule still uses cannot be deleted until it is removed from that schedule.'}</Note>
        {editor.deleteError ? <Message accessibilityRole="alert">{editor.deleteError}</Message> : null}
        <PendingStatus action={editor.pending?.action ?? null} />
        <Actions>
          <Action tone="danger" title="Confirm deletion" disabled={editor.saving} onPress={() => { void editor.confirmDelete(); }} />
          <Action title="Cancel deletion" disabled={editor.saving} onPress={editor.closeDelete} />
        </Actions>
      </ScrollView></View></View>
    </Modal>}
  </>;
}

// A group of fields. Optional groups start closed so a new title only shows what is needed.
function Section({ title, summary, open: startOpen = true, children }: { title: string; summary?: string; open?: boolean; children: ReactNode }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [open, setOpen] = useState(startOpen);
  return <View style={styles.section}>
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {!open && summary ? <Text numberOfLines={1} style={styles.summary}>{summary}</Text> : <View style={{ flex: 1 }} />}
      <Icon name={open ? 'chevronDown' : 'chevronRight'} size={16} color={colors.muted} />
    </Pressable>
    {open && <View style={styles.sectionBody}>{children}</View>}
  </View>;
}

// Short fields share a row where there is room.
function Row({ children }: { children: ReactNode[] }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>{children.map((child, index) => <View key={index} style={{ flexGrow: 1, flexBasis: 200 }}>{child}</View>)}</View>;
}

function TitleForm({ data, draft, editor }: { data: Data; draft: TitleDraft; editor: CatalogEditor }) {
  const styles = useStyles();
  const { value } = draft;
  const { notes, setNotes, titleSearch, preview } = editor;
  const editable = !editor.saving;
  const set = (fields: Partial<Title>) => editor.setDraft({ ...draft, value: { ...value, ...fields } });
  const text = (label: string, key: 'name' | 'author' | 'genres' | 'notes' | 'publisher' | 'datePublished' | 'binding' | 'language' | 'synopsis', multiline = false) =>
    <Field editable={editable} label={label} multiline={multiline} value={value[key] ?? ''} onChangeText={(next) => set({ [key]: next })} />;
  return <>
    <Section title="Book">
      <View style={styles.book}>
        {value.coverUrl ? <Image source={{ uri: value.coverUrl }} style={styles.preview} accessibilityLabel="Cover preview" resizeMode="contain" /> : null}
        <View style={styles.bookFields}>
          <Field editable={editable} label="ISBN" placeholder="Fills in the details for you" value={value.isbn} onChangeText={editor.changeIsbn} />
          {preview && preview.isbn === value.isbn.trim() ? <Note>{lookupMessage(preview.status)}</Note> : null}
          <Field editable={editable} label="No ISBN? Search by title" value={editor.isbnTitleQuery} onChangeText={editor.setIsbnTitleQuery} />
          <Actions><Action title="Search ISBNdb" disabled={!editable || titleSearch?.status === 'loading'} onPress={() => { void editor.searchTitle(); }} /></Actions>
        </View>
      </View>
      {titleSearch && <>
        <Note>{titleSearchMessage(titleSearch.status, titleSearch.results.length)}</Note>
        {titleSearch.results.map((result) => <Action key={result.isbn} selected={value.isbn.trim() === result.isbn} onPress={() => editor.selectTitleIsbn(result.isbn)}
          title={[result.title, result.author, result.datePublished?.match(/^\d{4}/)?.[0], result.isbn].filter(Boolean).join(' · ')} />)}
      </>}
      {text('Title', 'name')}
      {text('Author', 'author')}
    </Section>
    <Section title="Genres and vibes">
      <LabelEditor labels={data.kitLabels} selectedIds={value.labelIds} disabled={!editable} onChange={(labelIds) => set({ labelIds })} onCreate={editor.createLabel} />
    </Section>
    <Section title="Publication" open={false} summary={[draft.pages && `${draft.pages} pages`, value.publisher, value.datePublished].filter(Boolean).join(' · ')}>
      <Row>{[
        <Field key="pages" editable={editable} label="Pages" value={draft.pages} onChangeText={(pages) => editor.setDraft({ ...draft, pages })} />,
        text('Publisher', 'publisher'), text('Date published', 'datePublished'), text('Binding', 'binding'), text('Language', 'language'), text('Source genres (e.g. ISBNdb)', 'genres'),
      ]}</Row>
      <Actions>
        <Action disabled={!editable} selected={value.largePrint} title="Large print" onPress={() => set({ largePrint: !value.largePrint })} />
        <Action disabled={!editable} selected={value.audio} title="Audio" onPress={() => set({ audio: !value.audio })} />
      </Actions>
    </Section>
    <Section title="Synopsis and notes" open={false}>
      {text('Synopsis', 'synopsis', true)}
      <Note>Accepts &lt;p&gt; paragraphs and &lt;b&gt; bold text; other HTML is removed on save.</Note>
      {text('Content notes', 'notes')}
      {draft.revision === null ? <Note>Save the title before adding discussion notes.</Note>
        : notes?.titleId !== value.id ? null
          : notes.status === 'loading' ? <Note>Loading discussion notes...</Note>
            : notes.status === 'error' ? <Note>{notes.error}</Note>
              : <>
                <Field editable={editable && !notes.saving} label="Discussion notes" multiline value={notes.text} onChangeText={(next) => setNotes((current) => current ? { ...current, text: next } : current)} />
                <Actions><Action disabled={!editable || notes.saving || notes.text === notes.saved || notes.text.length > 4000} title={notes.saving ? 'Saving notes...' : 'Save discussion notes'} onPress={() => { void editor.saveNotes(); }} /></Actions>
                {notes.text.length > 4000 ? <Note>Discussion notes must be 4000 characters or fewer.</Note> : null}
                {notes.error ? <Note>{notes.error}</Note> : null}
              </>}
    </Section>
  </>;
}

function KitForm({ data, draft, editor }: { data: Data; draft: KitDraft; editor: CatalogEditor }) {
  const { value } = draft;
  const editable = !editor.saving;
  const set = (fields: Partial<Kit>) => editor.setDraft({ ...draft, value: { ...value, ...fields } });
  return <>
    <TitlePicker titles={data.titles} selectedId={value.titleId} disabled={!editable} onSelect={(titleId) => set({ titleId })} />
    {data.titles.length === 0 && <Note>Add a title before creating a kit.</Note>}
    <Row>{[
      <Field key="barcode" editable={editable} label="Kit barcode" value={value.barcode} onChangeText={(barcode) => set({ barcode })} />,
      <Field key="branch" editable={editable} label="Branch" value={value.branch} onChangeText={(branch) => set({ branch })} />,
      <Field key="copies" editable={editable} label="Number of copies" value={draft.copies} onChangeText={(copies) => editor.setDraft({ ...draft, copies })} />,
      <Field key="extras" editable={editable} label="Extras" value={value.extras} onChangeText={(extras) => set({ extras })} />,
    ]}</Row>
    <Field editable={editable} label="Copy barcodes (comma separated)" value={draft.components} onChangeText={(components) => editor.setDraft({ ...draft, components })} />
  </>;
}

const useStyles = makeStyles((colors) => ({
  backdrop: { flex: 1, backgroundColor: colors.backdrop, alignItems: 'center', justifyContent: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 680, maxHeight: '92%', ...dialogPanel(colors), overflow: 'hidden' },
  small: { maxWidth: 520 },
  form: { flexShrink: 1, minHeight: 0 },
  header: { paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border },
  scroll: { flexShrink: 1 },
  content: { padding: 20, gap: 14 },
  footer: { gap: 10, paddingHorizontal: 20, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border },
  section: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.control },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: 14 },
  sectionTitle: { fontWeight: '700', fontSize: 15, lineHeight: 21 },
  summary: { flex: 1, fontSize: 13, lineHeight: 18, color: colors.muted, textAlign: 'right' },
  sectionBody: { paddingHorizontal: 14, paddingBottom: 14, gap: 12 },
  book: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  bookFields: { flexGrow: 1, flexShrink: 1, flexBasis: 260, gap: 10 },
  preview: { width: 96, height: 144, borderRadius: 4 },
}));
