import { router, type Href } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import { Icon, type IconName } from '../components/icon';
import { MemberAgenda } from '../components/member-agenda';
import { MemberClubs } from '../components/member-clubs';
import { Message } from '../components/message';
import { useNavigationGuard } from '../components/navigation-guard';
import { Notice } from '../components/banner';
import { ScreenGate } from '../components/screen-gate';
import { useAccountPanel } from '../components/shell/account-panel-state';
import { Text } from '../components/text';
import { Action, Actions, Card, Label, Note, useUiStyles } from '../components/ui';
import type { Role } from '../domain/model';
import { useAuth } from '../state/auth';
import { useLibraryService } from '../state/library-service';
import { useSelection } from '../state/selection';
import { useShared, useSharedStatus } from '../state/shared';
import { useStore } from '../state/store';
import { makeStyles } from '../theme/make-styles';
import { useTheme } from '../theme/theme-provider';
import { radius } from '../theme/tokens';

export default function Home() {
  const styles = useUiStyles();
  const { person } = useSelection();
  const { linkNotice, finishLink } = useLibraryService();
  return <ScrollView keyboardShouldPersistTaps="handled">
    <View style={styles.page}>
      <Text accessibilityRole="header" style={styles.heading}>{person ? `Welcome, ${person.name}` : 'Welcome'}</Text>
      {linkNotice && <Notice onDismiss={() => finishLink()}>{linkNotice}</Notice>}
      {!person ? <GetStarted /> : person.role !== 'member' ? <StartHere role={person.role} />
        : <ScreenGate><MemberAgenda /><StartHere role={person.role} /><YourClubs /></ScreenGate>}
    </View>
  </ScrollView>;
}

// Until someone is chosen, Home only says what to do next. Choosing happens in the account panel.
function GetStarted() {
  const { loading, error, refreshUsers } = useSelection();
  const auth = useAuth();
  const library = useLibraryService();
  const account = useAccountPanel();
  const choose = (title: string) => <Actions><Action title={title} tone="primary" onPress={account.show} /></Actions>;
  return <Card>
    <Label>{library.service?.name ?? 'Get started'}</Label>
    {library.error ? <><Message>{library.error}</Message><Action title="Retry" onPress={() => { void library.refresh().catch(() => undefined); }} /></>
      : !library.service ? <><Note>Choose your library, then choose a demo user or sign in as an administrator.</Note>{choose('Choose a library')}</>
        : !auth.user ? <><Note>Choose a demo user, or sign in as an administrator.</Note>{choose('Choose a user or sign in')}</>
          : error ? <><Message>{error}</Message><Action title="Retry" onPress={() => { void refreshUsers().catch(() => undefined); }} /></>
            : loading ? <Note>Loading administrator access...</Note> : <Note>Administrator access is not available.</Note>}
    {auth.error && <Message accessibilityLiveRegion="polite">{auth.error}</Message>}
  </Card>;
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
