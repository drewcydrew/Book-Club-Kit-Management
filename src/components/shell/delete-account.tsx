import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { setupStorageKey } from '../../domain/library-setup';
import { loadAccountDeletion, type AccountLibrary } from '../../state/api';
import { useAuth } from '../../state/auth';
import { libraryStorageKey, useLibraryService } from '../../state/library-service';
import { useMemberSession } from '../../state/member-session';
import { viewedMemberKey } from '../../state/selection';
import { Message } from '../message';
import { Text } from '../text';
import { Action, Actions, Field, Input, Label, Note } from '../ui';
import { PanelSection } from '../workspace-page';
import { useAccountPanel } from './account-panel-state';

const confirmation = 'DELETE';
// `run` lets the page behind check for unsaved work first.
type Props = { disabled: boolean; run: (action: () => void) => void };
const text = (reason: unknown) => reason instanceof Error ? reason.message : 'Something went wrong. Try again.';

function useDeletion(run: Props['run']) {
  const { close } = useAccountPanel();
  const { showNotice } = useMemberSession();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  function perform(action: () => Promise<void>, onError?: () => void) {
    setBusy(true);
    setMessage(null);
    void action().catch((reason: unknown) => { setMessage({ tone: 'error', text: text(reason) }); onError?.(); }).finally(() => setBusy(false));
  }
  // The panel stays open until it has worked, so a failure is never missed.
  const finish = (action: () => Promise<void>, notice: string, onError?: () => void) => run(() => perform(async () => {
    await action();
    showNotice(notice);
    close();
    router.navigate('/');
  }, onError));
  return { busy, message, setMessage, perform, finish };
}

// Deletes the signed-in account. App stores require this for any app that lets people create one.
export function DeleteAccount({ disabled, run }: Props) {
  const auth = useAuth();
  const library = useLibraryService();
  const { busy, message, setMessage, perform, finish } = useDeletion(run);
  const [libraries, setLibraries] = useState<AccountLibrary[] | null>(null);
  const [password, setPassword] = useState('');
  const [typed, setTyped] = useState('');
  const { user } = auth;
  if (!user) return null;
  const { uid, email } = user;
  const off = disabled || busy;
  const going = libraries?.filter((item) => item.outcome === 'delete') ?? [];
  const staying = libraries?.filter((item) => item.outcome === 'leave') ?? [];

  function reset() { setLibraries(null); setPassword(''); setTyped(''); }
  function remove() {
    finish(async () => {
      await auth.deleteAccount(password, going.filter((item) => !item.demo).map((item) => item.id));
      await Promise.all([setupStorageKey(uid), libraryStorageKey, viewedMemberKey].map((key) => AsyncStorage.removeItem(key)))
        .catch((reason: unknown) => console.error('Unable to clear this device:', reason));
    }, 'Your account has been deleted.', () => {
      setPassword('');
      // It may have got part of the way, so what is left has to be reviewed again.
      void loadAccountDeletion().then(setLibraries, () => setLibraries(null));
      void library.refresh().catch(() => undefined);
    });
  }

  return <PanelSection title="Delete account">
    {!libraries ? <>
      <Note>Permanently deletes your account and any library only you can open. You can review what goes first.</Note>
      <Actions><Action title={busy ? 'Please wait...' : 'Delete account'} tone="danger" disabled={off} onPress={() => perform(async () => setLibraries(await loadAccountDeletion()))} /></Actions>
    </> : <>
      <Label>Will be deleted</Label>
      <Note>{`Your account${email ? ` (${email})` : ''} and your name in every library.`}</Note>
      {going.map((item) => <View key={item.id}>
        <Text style={{ fontWeight: '600' }}>{item.name}</Text>
        <Note>{item.demo ? 'Your demo library.' : 'Only you can open this library. Its catalogue, clubs, members, votes, schedules and loans will be deleted for everyone.'}</Note>
      </View>)}
      {going.some((item) => !item.demo) && <Note>To keep a library, cancel and invite a colleague from Admin first.</Note>}
      {staying.length > 0 && <><Label>Will be kept for other staff</Label>
        {staying.map((item) => <Text key={item.id} style={{ fontWeight: '600' }}>{item.name}</Text>)}</>}
      <Note>This can’t be undone.</Note>
      <Label>Your password</Label>
      <Input accessibilityLabel="Your password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" editable={!off} />
      <Field label={`Type ${confirmation} to confirm`} value={typed} onChangeText={setTyped} editable={!off} />
      <Actions>
        <Action title={busy ? 'Deleting...' : 'Permanently delete account'} tone="danger" disabled={off || !password || typed.trim().toUpperCase() !== confirmation} onPress={remove} />
        <Action title="Cancel" disabled={busy} onPress={() => { reset(); setMessage(null); }} />
        {email && <Action title="Forgot password?" tone="quiet" disabled={off} onPress={() => perform(async () => {
          await auth.resetPassword(email);
          setMessage({ tone: 'success', text: `A link to reset your password is on its way to ${email}.` });
        })} />}
      </Actions>
    </>}
    {(message || auth.error) && <Message tone={message?.tone ?? 'error'} accessibilityLiveRegion="polite">{message?.text ?? auth.error}</Message>}
  </PanelSection>;
}

// The same for a member, who has no account but whose name and votes the library holds.
export function DeleteMemberDetails({ disabled, run }: Props) {
  const { session, deleteDetails } = useMemberSession();
  const { busy, message, setMessage, finish } = useDeletion(run);
  const [reviewing, setReviewing] = useState(false);
  const off = disabled || busy;
  if (!session) return null;
  return <PanelSection title="Delete my details">
    <Note>{`Permanently deletes your name, club memberships and votes from ${session.service.name}, and signs you out on every device.`}</Note>
    {!reviewing ? <Actions><Action title="Delete my details" tone="danger" disabled={off} onPress={() => { setReviewing(true); setMessage(null); }} /></Actions> : <>
      <Note>{`Delete everything held about ${session.person.name}? This can’t be undone. Your clubs and their schedules are kept.`}</Note>
      <Actions><Action title={busy ? 'Deleting...' : 'Permanently delete my details'} tone="danger" disabled={off} onPress={() => finish(deleteDetails, 'Your details have been deleted.')} />
        <Action title="Cancel" disabled={busy} onPress={() => setReviewing(false)} /></Actions>
    </>}
    {message && <Message tone={message.tone} accessibilityLiveRegion="polite">{message.text}</Message>}
  </PanelSection>;
}
