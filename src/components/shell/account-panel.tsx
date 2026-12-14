import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../state/auth';
import { useLibraryService } from '../../state/library-service';
import { useSelection } from '../../state/selection';
import { useSharedStatus } from '../../state/shared';
import { useHasRail } from '../../theme/layout';
import { makeStyles } from '../../theme/make-styles';
import { Message } from '../message';
import { useNavigationGuard } from '../navigation-guard';
import { Text } from '../text';
import { Action, Actions, Input, Label, Note } from '../ui';
import { UserSelection } from '../user-selection';
import { PanelFrame, PanelSection, panelWidth } from '../workspace-page';
import { useAccountPanel } from './account-panel-state';

// Who is using the app and which library they are in. Opened from the top bar on every page.
// Drawn in place rather than in a Modal, so a page's unsaved-changes dialog can open over it on iOS.
export function AccountPanel() {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const hasRail = useHasRail();
  const { close } = useAccountPanel();

  useEffect(() => {
    if (Platform.OS !== 'web') {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
      return () => subscription.remove();
    }
    // As in WorkspacePage: the press decides who it is for, and a dialog over this panel handles its own.
    let pressed = false;
    const onDown = (event: KeyboardEvent) => { if (event.key === 'Escape') pressed = document.querySelectorAll('[role="dialog"]').length === 1; };
    const onUp = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !pressed) return;
      pressed = false;
      close();
    };
    document.addEventListener('keydown', onDown, true);
    document.addEventListener('keyup', onUp);
    return () => { document.removeEventListener('keydown', onDown, true); document.removeEventListener('keyup', onUp); };
  }, [close]);

  return <View style={styles.layer}>
    <Pressable accessibilityRole="button" accessibilityLabel="Close panel" tabIndex={-1} onPress={close} style={[StyleSheet.absoluteFill, styles.backdrop]} />
    <KeyboardAvoidingView enabled={!hasRail} behavior={Platform.OS === 'ios' ? 'padding' : undefined} pointerEvents="box-none" style={hasRail ? styles.drawer : styles.sheetLayer}>
      <PanelFrame panel={{ key: 'account', title: 'Account settings', onClose: close, content: <AccountSettings /> }} sheet={!hasRail} role="dialog"
        style={{ paddingTop: hasRail ? insets.top : 0, paddingBottom: insets.bottom, paddingRight: hasRail ? insets.right : 0 }} />
    </KeyboardAvoidingView>
  </View>;
}

function AccountSettings() {
  const { person, select, loading, error, refreshUsers } = useSelection();
  const auth = useAuth();
  const library = useLibraryService();
  const { saving } = useSharedStatus();
  const guard = useNavigationGuard();
  const { close } = useAccountPanel();
  const pathname = usePathname();
  const { personId: linkedPersonId } = useGlobalSearchParams<{ personId?: string | string[] }>();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [changingLibrary, setChangingLibrary] = useState(false);
  const disabled = saving || busy;

  // The page behind may have unsaved work. Once someone agrees to discard it, they leave that page, so it is
  // never left open with edits that are no longer protected, even if signing in then fails.
  function leavePage(action: () => void) {
    if (saving) return;
    if (!guard.intercept(() => { router.navigate('/'); action(); })) action();
  }
  function run(action: () => Promise<void>) {
    leavePage(() => {
      setBusy(true);
      setMessage('');
      void action().catch((reason: unknown) => {
        setMessage(reason instanceof Error ? reason.message : 'Authentication failed.');
      }).finally(() => setBusy(false));
    });
  }
  const signIn = () => {
    if (disabled || !email.trim() || !password || !auth.available) return;
    run(async () => { await auth.signIn(email, password); setPassword(''); close(); });
  };
  const signOut = () => {
    if (auth.user) run(async () => { await auth.signOut(); close(); router.navigate('/'); });
    else leavePage(() => { select(''); close(); router.navigate('/'); });
  };
  const chooseUser = (personId: string) => leavePage(() => {
    select(personId);
    close();
    // A shared preferences link shows its own member, which would hide the choice just made.
    if (pathname === '/preferences' && linkedPersonId) router.replace('/preferences');
  });
  const chooseLibrary = changingLibrary || !library.service || !!library.error;

  return <>
    {(auth.user || person) && <PanelSection title="Signed in">
      <View>
        <Text style={{ fontWeight: '600' }}>{person?.name ?? auth.user?.email ?? 'Administrator'}</Text>
        <Note>{auth.user ? `${person?.role ?? 'administrator'} · ${auth.user.email ?? 'Firebase user'}` : 'Demo member. Anyone can use this account, so use fictional data only.'}</Note>
      </View>
      {auth.user && loading && <Note>Loading administrator access...</Note>}
      {auth.user && error && <><Message>{error}</Message><Action title="Retry" onPress={() => { void refreshUsers().catch(() => undefined); }} /></>}
      <Actions><Action title="Sign out" disabled={disabled} onPress={signOut} /></Actions>
    </PanelSection>}

    <PanelSection title="Library">
      {library.service && <Text style={{ fontWeight: '600' }}>{library.service.name}</Text>}
      {library.service && library.services.length > 1 && !library.error && <Actions><Action title={changingLibrary ? 'Keep this library' : 'Change library'} expanded={changingLibrary} disabled={disabled} onPress={() => setChangingLibrary(!changingLibrary)} /></Actions>}
      {chooseLibrary && <>
        <Note>Library names are public. Signed-in administrators can manage every library.</Note>
        {library.error && <><Message>{library.error}</Message><Action title="Retry" onPress={() => { void library.refresh().catch(() => undefined); }} /></>}
        {!library.error && library.services.length === 0 && <Note>No libraries are available yet.</Note>}
        <Actions>{library.services.map((service) => <Action key={service.id} title={service.name} selected={library.service?.id === service.id} disabled={disabled}
          onPress={() => {
            if (service.id === library.service?.id) { setChangingLibrary(false); return; }
            // Demo members choose a user next, so the panel stays open for them.
            run(async () => { await library.select(service.id); setChangingLibrary(false); if (auth.user) close(); });
          }} />)}</Actions>
      </>}
    </PanelSection>

    {!auth.user && library.service && <PanelSection title={person ? 'Change demo user' : 'Use a demo user'}>
      <UserSelection disabled={disabled} onSelect={chooseUser} />
    </PanelSection>}

    {!auth.user && <PanelSection title="Administrator sign-in">
      <Label>Email</Label>
      <Input accessibilityLabel="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" editable={!busy} />
      <Label>Password</Label>
      <Input accessibilityLabel="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" editable={!busy} onSubmitEditing={signIn} />
      <Actions><Action title={busy ? 'Signing in...' : 'Sign in'} tone="primary" disabled={disabled || !email.trim() || !password || !auth.available} onPress={signIn} /></Actions>
    </PanelSection>}
    {(message || auth.error) && <Message accessibilityLiveRegion="polite">{message || auth.error}</Message>}
    {saving && <Note>Wait for the shared change to finish before changing users.</Note>}
  </>;
}

const useStyles = makeStyles((colors) => ({
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 40 },
  backdrop: { backgroundColor: colors.backdrop },
  drawer: { position: 'absolute', top: 0, right: 0, bottom: 0, width: panelWidth, boxShadow: colors.shadowSheet },
  sheetLayer: { flex: 1, justifyContent: 'flex-end' },
}));
