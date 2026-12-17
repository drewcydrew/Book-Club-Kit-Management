import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { branchNames, chosenBranch, setupLimits, type SetupBook, type SetupDraft } from '../../domain/library-setup';
import { id } from '../../domain/logic';
import { starterTitles } from '../../domain/starter-titles';
import { searchIsbns, type TitleSearchResult } from '../../state/api';
import { makeStyles } from '../../theme/make-styles';
import { useTheme } from '../../theme/theme-provider';
import { radius } from '../../theme/tokens';
import { Icon } from '../icon';
import { Message } from '../message';
import { Text } from '../text';
import { TitleCover } from '../title-cover';
import { Action, Actions, Field, IconButton, Input, Label, Note } from '../ui';

export type StepProps = { draft: SetupDraft; change: (next: Partial<SetupDraft>) => void; disabled: boolean };
type NewBook = Omit<SetupBook, 'copies' | 'branch'>;

export function BooksStep({ draft, change, disabled }: StepProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { books } = draft;
  const branches = branchNames(draft);
  const [choosingBranch, setChoosingBranch] = useState('');
  const chosen = new Set(books.map((book) => book.key));
  const add = (book: NewBook) => { if (!chosen.has(book.key) && books.length < setupLimits.books) change({ books: [...books, { ...book, copies: '10', branch: books.at(-1)?.branch ?? branches[0] ?? '' }] }); };
  const edit = (key: string, next: Partial<SetupBook>) => change({ books: books.map((book) => book.key === key ? { ...book, ...next } : book) });
  const remove = (key: string) => change({ books: books.filter((book) => book.key !== key) });

  return <>
    <Note>Choose a few books for your clubs to vote on. This is only a start: you can add more, or change these, in Catalog at any time.</Note>
    <Label>Popular with book clubs</Label>
    <View style={styles.palette}>{starterTitles.map((book) => {
      const selected = chosen.has(book.isbn);
      return <Pressable key={book.isbn} role="checkbox" aria-checked={selected} accessibilityLabel={`${book.name} by ${book.author}`} disabled={disabled}
        onPress={() => selected ? remove(book.isbn) : add({ ...book, key: book.isbn })} style={[styles.book, selected && styles.selected]}>
        <View>
          <TitleCover coverUrl={book.coverUrl} isbn={book.isbn} style={styles.cover} />
          {selected && <View style={styles.check}><Icon name="check" size={16} color={colors.onPrimary} strokeWidth={3} /></View>}
        </View>
        <Text numberOfLines={2} style={styles.title}>{book.name}</Text>
        <Text numberOfLines={1} style={styles.author}>{book.author}</Text>
      </Pressable>;
    })}</View>
    <FindBook disabled={disabled} chosen={chosen} onAdd={add} />
    {books.length > 0 && <>
      <Label>{`Your books (${books.length})`}</Label>
      <Note>Each one becomes a kit. Enter how many copies are in it.</Note>
      {books.length >= setupLimits.books && <Note>That’s the most you can start with. Add the rest later in Catalog.</Note>}
      {books.map((book) => <View key={book.key} style={styles.row}>
        <View style={styles.fill}><Text style={styles.name}>{book.name}</Text><Text style={styles.author}>{book.author}</Text>
          {branches.length > 1 && <Actions>{choosingBranch === book.key
            ? branches.map((branch) => <Action key={branch} title={branch} selected={chosenBranch(draft, book) === branch} disabled={disabled} onPress={() => { edit(book.key, { branch }); setChoosingBranch(''); }} />)
            : <Action title={`At ${chosenBranch(draft, book)}`} accessibilityLabel={`Branch of ${book.name}: ${chosenBranch(draft, book)}. Change`} tone="quiet" expanded={false} disabled={disabled} onPress={() => setChoosingBranch(book.key)} />}</Actions>}
        </View>
        <Input accessibilityLabel={`Copies of ${book.name}`} value={book.copies} keyboardType="number-pad" maxLength={5} editable={!disabled} style={styles.copies}
          onChangeText={(copies) => edit(book.key, { copies })} />
        <IconButton icon="close" label={`Remove ${book.name}`} disabled={disabled} onPress={() => remove(book.key)} />
      </View>)}
    </>}
  </>;
}

function FindBook({ disabled, chosen, onAdd }: { disabled: boolean; chosen: Set<string>; onAdd: (book: NewBook) => void }) {
  const styles = useStyles();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<TitleSearchResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [manual, setManual] = useState(false);
  const [name, setName] = useState('');
  const [author, setAuthor] = useState('');
  const [isbn, setIsbn] = useState('');

  function search() {
    if (searching || !query.trim()) return;
    setSearching(true); setError('');
    void searchIsbns(query.trim()).then(setResults, () => { setResults(null); setError('Search isn’t available at the moment. You can type the details in yourself.'); })
      .finally(() => setSearching(false));
  }
  function addManual() {
    onAdd({ key: id(), name: name.trim(), author: author.trim(), isbn: isbn.trim() });
    setName(''); setAuthor(''); setIsbn('');
  }

  return <>
    <Label>Add another book</Label>
    <Input accessibilityLabel="Search for a book by title" value={query} onChangeText={setQuery} placeholder="Search by title" returnKeyType="search" editable={!disabled} maxLength={200} onSubmitEditing={search} />
    <Actions>
      <Action title={searching ? 'Searching...' : 'Search'} disabled={disabled || searching || !query.trim()} onPress={search} />
      <Action title="Type it in myself" expanded={manual} disabled={disabled} onPress={() => setManual(!manual)} />
    </Actions>
    {error ? <Message>{error}</Message> : null}
    {results?.length === 0 && <Note>No books found. Try a shorter title, or type it in yourself.</Note>}
    {results?.map((book) => <View key={book.isbn} style={styles.row}>
      <TitleCover isbn={book.isbn} style={styles.small} />
      <View style={styles.fill}>
        <Text style={styles.name}>{book.title ?? 'Untitled'}</Text>
        <Text style={styles.author}>{[book.author, book.datePublished?.slice(0, 4)].filter(Boolean).join(' · ')}</Text>
      </View>
      <Actions><Action title={chosen.has(book.isbn) ? 'Added' : 'Add'} accessibilityLabel={`Add ${book.title ?? 'this book'}`} disabled={disabled || !book.title || chosen.has(book.isbn)}
        onPress={() => onAdd({ key: book.isbn, name: book.title ?? '', author: book.author ?? 'Unknown author', isbn: book.isbn })} /></Actions>
    </View>)}
    {manual && <>
      <Field label="Title" value={name} onChangeText={setName} editable={!disabled} />
      <Field label="Author" value={author} onChangeText={setAuthor} editable={!disabled} />
      <Field label="ISBN (optional)" value={isbn} onChangeText={setIsbn} editable={!disabled} />
      <Action title="Add book" disabled={disabled || !name.trim() || !author.trim()} onPress={addManual} />
    </>}
  </>;
}

const useStyles = makeStyles((colors) => ({
  palette: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  book: { width: 100, padding: 6, gap: 4, borderRadius: radius.control, borderWidth: 2, borderColor: 'transparent' },
  selected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  cover: { width: 84, height: 126, marginRight: 0 },
  small: { width: 36, height: 54, marginRight: 0 },
  check: { position: 'absolute', top: 5, right: 5, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  title: { fontSize: 13, lineHeight: 17, fontWeight: '600' },
  author: { fontSize: 12, lineHeight: 16, color: colors.muted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  fill: { flex: 1, minWidth: 0 },
  name: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
  copies: { width: 76, textAlign: 'center' },
}));
