import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { createStaffInvite, loadLibraryAccess, removeLibraryAccess, type LibraryAccount } from '../../state/api';
import { useLibraryService } from '../../state/library-service';
import { makeStyles } from '../../theme/make-styles';
import { Message } from '../message';
import { Text } from '../text';
import { Action, Actions, Card, Label, Note } from '../ui';
import { CodeCard } from './code-card';

const reasonText = (reason: unknown) => reason instanceof Error ? reason.message : 'Something went wrong. Try again.';
const dayOf = (value: string) => new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });

// Makes a single-use code for a colleague. It is shown once, because only its fingerprint is stored.
export function StaffInvite() {
  const { service } = useLibraryService();
  const [invite, setInvite] = useState<{ code: string; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function create() {
    setBusy(true); setError('');
    void createStaffInvite().then(setInvite, (reason: unknown) => setError(reasonText(reason))).finally(() => setBusy(false));
  }
  return <>
    {invite && <>
      <CodeCard key={invite.code} code={invite.code} label="Staff invite" message={`Help run ${service?.name ?? 'our library'} on Book Club Paradise.`} />
      <Note>{`Works once, until ${dayOf(invite.expiresAt)}. Copy it now: it isn’t shown again. Whoever uses it can manage everything in this library.`}</Note>
    </>}
    <Action title={invite ? 'Create another invite' : 'Invite a colleague'} disabled={busy} onPress={create} />
    {error ? <Message>{error}</Message> : null}
  </>;
}

export function AccessCard() {
  const styles = useStyles();
  const library = useLibraryService();
  const [accounts, setAccounts] = useState<LibraryAccount[] | null>(null);
  const [removing, setRemoving] = useState<LibraryAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => loadLibraryAccess().then((value) => { setAccounts(value); setError(''); }, (reason: unknown) => setError(reasonText(reason))), []);
  useEffect(() => { void load(); }, [load]);
  function remove(account: LibraryAccount) {
    setBusy(true); setError('');
    void removeLibraryAccess(account.uid).then(async () => {
      setRemoving(null);
      // Having left, this account can no longer open the library.
      await (account.you ? library.refresh() : load());
    }).catch((reason: unknown) => setError(reasonText(reason))).finally(() => setBusy(false));
  }
  const name = (account: LibraryAccount) => account.email ?? 'Account without an email';
  return <Card>
    <Label>People with access</Label>
    <Note>{library.service?.demo ? 'This demo is only for you. In your own library, you can invite colleagues here.' : 'These accounts can manage everything in this library. Members don’t need one: they join with their club’s code.'}</Note>
    {accounts?.map((account) => <View key={account.uid} style={styles.row}>
      <View style={styles.fill}><Text style={styles.name}>{name(account)}{account.you ? ' (you)' : ''}</Text><Text style={styles.detail}>{`Since ${dayOf(account.createdAt)}`}</Text></View>
      {accounts.length > 1 && <Action title={account.you ? 'Leave' : 'Remove'} accessibilityLabel={account.you ? 'Leave this library' : `Remove ${name(account)}`} disabled={busy} onPress={() => setRemoving(account)} />}
    </View>)}
    {removing && <>
      <Note>{removing.you ? 'Leave this library? You will need a new invite to come back.'
        : `Remove ${name(removing)}? They lose access straight away, and their unused invites stop working. If they might keep a club’s code, reset it in Clubs.`}</Note>
      <Actions><Action tone="danger" title={removing.you ? 'Leave library' : 'Remove access'} disabled={busy} onPress={() => remove(removing)} /><Action title="Cancel" disabled={busy} onPress={() => setRemoving(null)} /></Actions>
    </>}
    {error ? <Message>{error}</Message> : null}
    {error && !accounts ? <Action title="Retry" onPress={() => { void load(); }} /> : null}
    {!library.service?.demo && <StaffInvite />}
  </Card>;
}

const useStyles = makeStyles((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  fill: { flex: 1, minWidth: 0 },
  name: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  detail: { fontSize: 13, lineHeight: 18, color: colors.muted },
}));
