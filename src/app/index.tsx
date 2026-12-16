import { router, useLocalSearchParams, type Href } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { AuthForm } from '../components/access/auth-form';
import { CodeEntry } from '../components/access/code-entry';
import { Icon, type IconName } from '../components/icon';
import { MemberAgenda } from '../components/member-agenda';
import { MemberClubs } from '../components/member-clubs';
import { Message } from '../components/message';
import { useNavigationGuard } from '../components/navigation-guard';
import { Notice } from '../components/banner';
import { ScreenGate } from '../components/screen-gate';
import { Text } from '../components/text';
import { Action, Card, Label, Note, useUiStyles } from '../components/ui';
import type { Role } from '../domain/model';
import { useAuth } from '../state/auth';
import { useLibraryService } from '../state/library-service';
import { retiredLinkNotice } from '../state/member-link';
import { useMemberSession } from '../state/member-session';
import { useSelection } from '../state/selection';
import { useShared, useSharedStatus } from '../state/shared';
import { useStore } from '../state/store';
import { makeStyles } from '../theme/make-styles';
import { useTheme } from '../theme/theme-provider';
import { radius } from '../theme/tokens';

export default function Home() {
  const styles = useUiStyles();
  const { person } = useSelection();
  const { notice, dismissNotice } = useMemberSession();
  const { link } = useLocalSearchParams<{ link?: string }>();
  const oldLink = link === 'old' && !person;
  return <ScrollView keyboardShouldPersistTaps="handled">
    <View style={styles.page}>
      <Text accessibilityRole="header" style={styles.heading}>{person ? `Welcome, ${person.name}` : 'Welcome'}</Text>
      {notice ? <Notice onDismiss={dismissNotice}>{notice}</Notice>
        : oldLink && <Notice onDismiss={() => router.setParams({ link: undefined })}>{retiredLinkNotice}</Notice>}
      {!person ? <GetStarted /> : person.role !== 'member' ? <StartHere role={person.role} />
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

function FirstLibrary({ email }: { email: string | null }) {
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
  </>;
}

type Start = { title: string; detail: string; icon: IconName; href: Href };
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
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
    {(role === 'member' ? memberStarts : staffStarts).map((start) => <StartLink key={start.title} {...start} />)}
  </View>;
}

function StartLink({ title, detail, icon, href }: Start) {
  const styles = useStyles();
  const { colors } = useTheme();
  const guard = useNavigationGuard();
  const { saving } = useSharedStatus();
  const [hovered, setHovered] = useState(false);
  return <Pressable {...(Platform.OS === 'web' ? { href } as object : null)} accessibilityRole="link" accessibilityLabel={`${title}. ${detail}`}
    onPress={(event) => {
      const click = event as unknown as { metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean };
      if (!saving && (click.metaKey || click.ctrlKey || click.shiftKey)) return; // The browser opens a new tab or window.
      event.preventDefault();
      if (saving) return;
      const go = () => router.navigate(href);
      if (!guard.intercept(go)) go();
    }}
    onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)} style={[styles.start, hovered && styles.hovered]}>
    <View style={styles.icon}><Icon name={icon} size={20} color={colors.primaryText} /></View>
    <View style={{ flex: 1 }}><Text style={styles.title}>{title}</Text><Text style={styles.detail}>{detail}</Text></View>
    <Icon name="chevronRight" size={16} color={colors.muted} />
  </Pressable>;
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

const useStyles = makeStyles((colors) => ({
  start: { flexDirection: 'row', alignItems: 'center', gap: 12, flexGrow: 1, flexBasis: 360, minHeight: 76, padding: 14, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  hovered: { backgroundColor: colors.hover, borderColor: colors.primaryText },
  icon: { width: 40, height: 40, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  detail: { fontSize: 13, lineHeight: 18, color: colors.muted },
}));
