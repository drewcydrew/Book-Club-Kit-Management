import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { AuthForm } from '../components/access/auth-form';
import { CodeEntry } from '../components/access/code-entry';
import { DemoHome } from '../components/demo/demo-home';
import { MemberAgenda } from '../components/member-agenda';
import { MemberClubs } from '../components/member-clubs';
import { Message } from '../components/message';
import { Notice } from '../components/banner';
import { ScreenGate } from '../components/screen-gate';
import { Spinner } from '../components/spinner';
import { StartLinks, type Start } from '../components/start-link';
import { Text } from '../components/text';
import { Action, Card, Label, Note, useUiStyles } from '../components/ui';
import type { Role } from '../domain/model';
import { useAuth } from '../state/auth';
import { useLibraryService } from '../state/library-service';
import { retiredLinkNotice } from '../state/member-link';
import { useMemberSession } from '../state/member-session';
import { useSelection } from '../state/selection';
import { useShared } from '../state/shared';
import { useStore } from '../state/store';

export default function Home() {
  const styles = useUiStyles();
  const { person } = useSelection();
  const { service } = useLibraryService();
  const { notice, dismissNotice } = useMemberSession();
  const { link } = useLocalSearchParams<{ link?: string }>();
  const oldLink = link === 'old' && !person;
  return <ScrollView keyboardShouldPersistTaps="handled">
    <View style={styles.page}>
      <Text accessibilityRole="header" style={styles.heading}>{person ? `Welcome, ${person.name}` : 'Welcome'}</Text>
      {notice ? <Notice onDismiss={dismissNotice}>{notice}</Notice>
        : oldLink && <Notice onDismiss={() => router.setParams({ link: undefined })}>{retiredLinkNotice}</Notice>}
      {!person ? <GetStarted /> : person.role !== 'member' ? <>{service?.demo && <DemoHome />}<StartHere role={person.role} /></>
        : <ScreenGate><MemberAgenda /><StartHere role={person.role} /><YourClubs /></ScreenGate>}
    </View>
  </ScrollView>;
}

// What to do next, for anyone who isn't in a library yet.
function GetStarted() {
  const { loading, error, refreshUsers } = useSelection();
  const { user } = useAuth();
  const { session } = useMemberSession();
  const library = useLibraryService();
  const failure = library.error ?? error;
  const retry = library.error ? library.refresh : refreshUsers;
  if (failure) return <Card>
    <Message>{failure}</Message>
    <Action title="Retry" onPress={() => { void retry().catch(() => undefined); }} />
  </Card>;
  if (user && !library.service) return <FirstLibrary email={user.email} />;
  if (user || session) return <Card><Label>{library.service?.name}</Label><Note>{loading ? 'Opening your library...' : 'You no longer have access to this library.'}</Note></Card>;
  return <>
    <Card>
      <Label>I have a code</Label>
      <Note>Your library gives you a code for your book club. No account needed.</Note>
      <CodeEntry />
    </Card>
    <Card>
      <Label>I run book clubs</Label>
      <Note>Sign in to your library, or create an account to set up a new one.</Note>
      <AuthForm />
    </Card>
  </>;
}

// A new account starts in a demo library. Anyone who has deleted theirs, or couldn't get one, chooses what to do instead.
function FirstLibrary({ email }: { email: string | null }) {
  const { openDemo } = useLibraryService();
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void openDemo({ firstVisit: true }).catch((reason: unknown) => console.error('Unable to open the demo library:', reason))
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [openDemo]);
  function explore() {
    setBusy(true); setError('');
    void openDemo().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to open the demo library.')).finally(() => setBusy(false));
  }
  if (busy) return <Card><View accessibilityLiveRegion="polite"><Note>Setting up a demo library for you to explore...</Note></View><Spinner /></Card>;
  return <>
    <Card>
      <Label>Set up your library</Label>
      <Note>Add your branches, a few books and your clubs, then share codes to start collecting votes. It takes a few minutes, and everything can be changed later.</Note>
      <Action title="Create a library" tone="primary" onPress={() => router.navigate('/setup')} />
    </Card>
    <Card>
      <Label>Join a library that’s already here</Label>
      <Note>{`Ask someone who manages it for a staff invite.${email ? ` You’re signed in as ${email}.` : ''}`}</Note>
      <CodeEntry label="Invite code" />
    </Card>
    <Card>
      <Label>Just looking?</Label>
      <Note>Try everything in a demo library with made-up clubs, votes and loans. Only you can see it.</Note>
      <Action title="Explore a demo library" onPress={explore} />
      {error ? <Message accessibilityRole="alert">{error}</Message> : null}
    </Card>
  </>;
}

const staffStarts: Start[] = [
  { title: 'Edit the catalog', detail: 'Add titles and kits, and tag genres and vibes', icon: 'catalog', href: '/catalog' },
  { title: 'Review preferences', detail: 'Compare clubs, or look at one club or member', icon: 'preferences', href: '/preferences' },
  { title: 'Build the schedule', detail: 'Generate, fix conflicts and publish', icon: 'schedule', href: '/schedule' },
  { title: 'Lend and return kits', detail: 'Record pickups, returns and inspections', icon: 'circulation', href: '/circulation' },
];
const memberStarts: Start[] = [
  { title: 'Rank your titles', detail: 'Choose what your club reads next', icon: 'preferences', href: '/preferences' },
  { title: 'See your schedule', detail: 'Meeting dates and books', icon: 'schedule', href: '/schedule' },
];

function StartHere({ role }: { role: Role }) {
  return <StartLinks starts={role === 'member' ? memberStarts : staffStarts} />;
}

function YourClubs() {
  const { data } = useStore();
  const shared = useShared();
  const person = data.people.find((p) => p.id === data.selectedPersonId);
  return <>
    {shared.error && <><Message>{shared.error}</Message><Action title="Refresh your clubs" disabled={shared.saving} onPress={() => { void shared.refresh().catch(() => undefined); }} /></>}
    {person && <MemberClubs key={person.id} person={person} />}
  </>;
}
