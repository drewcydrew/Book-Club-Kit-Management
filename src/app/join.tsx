import { router, useGlobalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { AuthForm } from '../components/access/auth-form';
import { CodeEntry } from '../components/access/code-entry';
import { Message } from '../components/message';
import { ReportConcern } from '../components/report-concern';
import { Spinner } from '../components/spinner';
import { Text } from '../components/text';
import { Action, Actions, Card, Field, Label, Note, useUiStyles } from '../components/ui';
import { joinAnotherClub, previewCode, redeemStaffCode, type CodePreview } from '../state/api';
import { useAuth } from '../state/auth';
import { useLibraryService } from '../state/library-service';
import { readCode } from '../state/member-link';
import { useMemberSession } from '../state/member-session';

// Opened from a shared link, or after typing a code. The code stays in the address until it is used, so it survives signing in.
export default function Join() {
  const styles = useUiStyles();
  const params = useGlobalSearchParams<{ code?: string | string[] }>();
  const code = readCode(params.code);
  return <ScrollView keyboardShouldPersistTaps="handled">
    <View style={[styles.page, { maxWidth: 620 }]}>
      <Text accessibilityRole="header" style={styles.heading}>Join with a code</Text>
      {code ? <CodeDetails key={code} code={code} /> : <Card>
        <Label>Enter your code</Label>
        <Note>Your library gives you a code for your club, or an invite if you work there.</Note>
        <CodeEntry />
      </Card>}
    </View>
  </ScrollView>;
}

const reasonText = (reason: unknown) => reason instanceof Error ? reason.message : 'Unable to use this code.';

function CodeDetails({ code }: { code: string }) {
  const [preview, setPreview] = useState<CodePreview | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => previewCode(code).then((value) => { setPreview(value); setError(''); }, (reason: unknown) => setError(reasonText(reason))), [code]);
  useEffect(() => { void load(); }, [load]);
  if (!preview) return <Card>{error ? <>
    <Message accessibilityRole="alert">{error}</Message>
    <Actions><Action title="Try again" onPress={() => { void load(); }} /><Action title="Use a different code" onPress={() => router.replace('/join')} /></Actions>
  </> : <Spinner />}</Card>;
  return preview.kind === 'staff' ? <StaffCode code={code} library={preview.library} /> : <ClubCode code={code} preview={preview} />;
}

function StaffCode({ code, library }: { code: string; library: string }) {
  const { user } = useAuth();
  const libraries = useLibraryService();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function join() {
    setBusy(true); setError('');
    void redeemStaffCode(code).then(async (service) => { await libraries.open(service); router.replace('/'); })
      .catch((reason: unknown) => { setError(reasonText(reason)); setBusy(false); });
  }
  return <Card>
    <Label>{`Help run ${library}`}</Label>
    {user ? <>
      <Note>{`You’ll join as ${user.email ?? 'your account'} and be able to manage the library’s books, clubs and schedule.`}</Note>
      <Actions><Action tone="primary" title={busy ? 'Joining...' : `Join ${library}`} disabled={busy} onPress={join} /><Action title="Not now" disabled={busy} onPress={() => router.replace('/')} /></Actions>
    </> : <>
      <Note>You’ve been invited to manage this library. Create an account or sign in to accept.</Note>
      <AuthForm initialMode="signUp" />
    </>}
    {error ? <Message accessibilityRole="alert">{error}</Message> : null}
  </Card>;
}

function ClubCode({ code, preview }: { code: string; preview: Extract<CodePreview, { kind: 'club' }> }) {
  const auth = useAuth();
  const { session, join, signOut } = useMemberSession();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = (action: () => Promise<unknown>) => {
    setBusy(true); setError('');
    void action().catch((reason: unknown) => setError(reasonText(reason))).finally(() => setBusy(false));
  };
  const enter = (who: { personId: string } | { name: string }) => run(async () => {
    const votingOpen = await join(code, who);
    router.replace(votingOpen ? '/preferences' : '/schedule');
  });
  const problem = error ? <Message accessibilityRole="alert">{error}</Message> : null;
  const title = <><Label>{preview.club}</Label><Note>{preview.library}</Note></>;

  if (auth.user) return <Card>{title}
    <Note>{`This code is for club members. You’re signed in as ${auth.user.email ?? 'staff'}, so sign out first to join as a member.`}</Note>
    <Actions><Action title="Sign out" disabled={busy} onPress={() => run(auth.signOut)} /><Action title="Stay signed in" disabled={busy} onPress={() => router.replace('/')} /></Actions>
    {problem}
  </Card>;
  if (session?.service.id === preview.serviceId) return <Card>{title}
    <Note>{`You’re signed in as ${session.person.name}.`}</Note>
    <Actions>
      <Action tone="primary" title={preview.members.some((member) => member.id === session.person.id) ? 'Continue' : `Join as ${session.person.name}`} disabled={busy}
        onPress={() => run(async () => { await joinAnotherClub(code); router.replace('/'); })} />
      <Action title={`I’m not ${session.person.name}`} disabled={busy} onPress={() => run(signOut)} />
    </Actions>
    {problem}
  </Card>;
  return <><Card>{title}
    {session && <Note>{`Joining signs this device out of ${session.service.name}.`}</Note>}
    {preview.members.length > 0 && <>
      <Label>Is your name here?</Label>
      <Actions>{preview.members.map((member) => <Action key={member.id} title={member.name} disabled={busy} onPress={() => enter({ personId: member.id })} />)}</Actions>
    </>}
    <Field label={preview.members.length ? 'If not, add your name' : 'Your name'} value={name} onChangeText={setName} editable={!busy} />
    <Note>Other members of this club and your library can see the name you use.</Note>
    <Action tone="primary" title={busy ? 'Joining...' : `Join ${preview.club}`} disabled={busy || !name.trim()} onPress={() => enter({ name: name.trim() })} />
    {problem}
  </Card>
    <Card><ReportConcern library={preview.library} club={preview.club} /></Card>
  </>;
}
