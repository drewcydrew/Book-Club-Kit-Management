import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';
import React, { useState } from 'react';
import { Platform, View } from 'react-native';
import type { SetupDraft } from '../../domain/library-setup';
import { readTemplate, templateCsv, templateXlsx, type TemplateResult } from '../../domain/setup-template';
import { maxTemplateBytes, readTemplateFile, tooBig } from '../../domain/template-file';
import { deliver, xlsxType } from '../export-files';
import { Message } from '../message';
import { Text } from '../text';
import { Action, Actions, Card, Label, Note } from '../ui';

const shownProblems = 50;
const errorText = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback;

export function SetupChoice({ onSteps, onTemplate, onLeave }: { onSteps: () => void; onTemplate: () => void; onLeave: () => void }) {
  return <>
    <Note>Both ways end with a page to check before anything is created.</Note>
    <Card>
      <Label>Step through it</Label>
      <Text>Answer a few questions and choose books as you go. Best for a library with a handful of clubs.</Text>
      <Actions><Action title="Start" accessibilityLabel="Step through it" tone="primary" onPress={onSteps} /></Actions>
    </Card>
    <Card>
      <Label>Use a spreadsheet</Label>
      <Text>Download a template that’s already filled in with an example library, change it to match yours, then upload it. Best if you have a lot of clubs or books.</Text>
      <Actions><Action title="Use a spreadsheet" onPress={onTemplate} /></Actions>
    </Card>
    <Actions><Action title="Not now" tone="quiet" onPress={onLeave} /></Actions>
  </>;
}

// Null if no file was chosen.
async function chooseFile(): Promise<{ name: string; bytes: Uint8Array } | null> {
  // Phones often mislabel CSVs, so any file can be chosen there. Its contents are checked either way.
  const picked = await getDocumentAsync({ type: Platform.OS === 'web' ? ['.xlsx', '.csv', xlsxType, 'text/csv'] : '*/*', copyToCacheDirectory: true });
  const asset = picked.assets?.[0];
  if (!asset) return null;
  if (asset.size && asset.size > maxTemplateBytes) throw new Error(tooBig);
  return { name: asset.name, bytes: asset.file ? new Uint8Array(await asset.file.arrayBuffer()) : await new File(asset.uri).bytes() };
}

// `replacing` asks before losing what has already been entered. `onUse` opens the setup for checking.
export function TemplateSetup({ replacing, onUse, onBack }: {
  replacing: boolean; onUse: (draft: SetupDraft, ignored: string[]) => Promise<void>; onBack: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<(TemplateResult & { file: string }) | null>(null);

  async function run(work: () => Promise<void>, fallback: string) {
    setBusy(true);
    setError('');
    try { await work(); } catch (reason) { setError(errorText(reason, fallback)); } finally { setBusy(false); }
  }
  const download = (kind: 'xlsx' | 'csv') => run(() => kind === 'xlsx'
    ? deliver(templateXlsx(), 'library-template.xlsx', xlsxType, 'Save the library template')
    : deliver(templateCsv(), 'library-template.csv', 'text/csv;charset=utf-8', 'Save the library template'), 'The template couldn’t be downloaded. Try again.');
  const upload = () => run(async () => {
    const file = await chooseFile();
    if (!file) return;
    setResult(null);
    const read = readTemplate(readTemplateFile(file.bytes));
    if (read.problems.length || replacing) setResult({ ...read, file: file.name });
    else await onUse(read.draft, read.ignored);
  }, 'That file couldn’t be read. Try saving it again.');

  const problems = result?.problems ?? [];
  return <>
    <Card>
      <Label>1. Download the template</Label>
      <Text>It’s filled in with an example library, so you can see what goes where. Excel is easiest: it has a sheet for each part, and lists to choose from. It also opens in Google Sheets, Numbers and LibreOffice.</Text>
      <Actions>
        <Action title="Download for Excel" tone="primary" disabled={busy} onPress={() => { void download('xlsx'); }} />
        <Action title="Download as CSV" disabled={busy} onPress={() => { void download('csv'); }} />
      </Actions>
    </Card>
    <Card>
      <Label>2. Make it yours</Label>
      <Text>Replace the example branches, books, clubs and dates with your own. Keep the headings as they are. The file explains what each column accepts.</Text>
      <Note>Members aren’t in it. They add themselves with their club’s code, which you’ll get at the end.</Note>
    </Card>
    <Card>
      <Label>3. Upload it</Label>
      <Text>You’ll see everything on one page to check. Nothing is created until you say so.</Text>
      <Actions><Action title={busy ? 'Working...' : result || error ? 'Choose the file again' : 'Choose your file'} tone="primary" disabled={busy} onPress={() => { void upload(); }} /></Actions>
      <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
        {error ? <Message accessibilityRole="alert">{error}</Message> : null}
        {problems.length > 0 && <>
          <Label>{`${problems.length} thing${problems.length === 1 ? '' : 's'} to fix in ${result?.file}`}</Label>
          {problems.slice(0, shownProblems).map((problem, index) => <Text key={index}>{problem}</Text>)}
          {problems.length > shownProblems && <Note>{`And ${problems.length - shownProblems} more. Fix these first, then choose the file again.`}</Note>}
        </>}
        {result && !problems.length && <>
          <Text>{`${result.file} is ready. Replace what you’ve already entered here with it?`}</Text>
          <Actions>
            <Action title="Replace with the file" tone="primary" disabled={busy} onPress={() => { void run(() => onUse(result.draft, result.ignored), 'That didn’t work. Try again.'); }} />
            <Action title="Keep what I have" disabled={busy} onPress={onBack} />
          </Actions>
        </>}
      </View>
    </Card>
    <Actions><Action title="Back" disabled={busy} onPress={onBack} /></Actions>
  </>;
}
