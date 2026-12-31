import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../state/auth';
import { useLibraryService } from '../../state/library-service';
import { useMemberSession } from '../../state/member-session';
import { useSelection } from '../../state/selection';
import { useSharedStatus } from '../../state/shared';
import { useHasRail } from '../../theme/layout';
import { makeStyles } from '../../theme/make-styles';
import { Message } from '../message';
import { useNavigationGuard } from '../navigation-guard';
import { ReportConcern } from '../report-concern';
import { Text } from '../text';
import { AuthForm } from '../access/auth-form';
import { CodeEntry } from '../access/code-entry';
import { Action, Actions, Note } from '../ui';
import { PanelFrame, PanelSection, panelWidth } from '../workspace-page';
import { DeleteAccount, DeleteMemberDetails } from './delete-account';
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
  const { self, loading, error, refreshUsers } = useSelection();
  const auth = useAuth();
  const member = useMemberSession();
  const library = useLibraryService();
  const { saving } = useSharedStatus();
  const guard = useNavigationGuard();
  const { close } = useAccountPanel();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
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
        setMessage(reason instanceof Error ? reason.message : 'Something went wrong. Try again.');
      }).finally(() => setBusy(false));
    });
  }
  const signOut = () => run(async () => { await (auth.user ? auth.signOut() : member.signOut()); close(); router.navigate('/'); });
  const go = (action: () => void) => leavePage(() => { close(); action(); });

  return <>
    {!auth.user && member.guest && <PanelSection title="Demo library">
      <Note>You’re exploring without an account. The demo is kept on this device for up to 7 days.</Note>
      {error && <><Message>{error}</Message><Action title="Retry" onPress={() => { void refreshUsers().catch(() => undefined); }} /></>}
      <Actions><Action title="Leave the demo" disabled={disabled} onPress={() => run(async () => { await member.leaveDemo(); close(); router.navigate('/'); })} /></Actions>
    </PanelSection>}
    {(auth.user || member.session) && <PanelSection title="Signed in">
      <View>
        <Text style={{ fontWeight: '600' }}>{self?.name ?? member.session?.person.name ?? auth.user?.email ?? 'Your account'}</Text>
        <Note>{auth.user ? auth.user.email ?? 'Library staff' : `Member of ${library.service?.name ?? 'this library'}. To come back after signing out, use your club’s code and pick your name.`}</Note>
      </View>
      {auth.user && library.service && loading && <Note>Opening your library...</Note>}
      {error && <><Message>{error}</Message><Action title="Retry" onPress={() => { void refreshUsers().catch(() => undefined); }} /></>}
      <Actions><Action title="Sign out" disabled={disabled} onPress={signOut} /></Actions>
    </PanelSection>}

    {auth.user && <PanelSection title={library.services.length > 1 ? 'Your libraries' : 'Your library'}>
      {library.error && <><Message>{library.error}</Message><Action title="Retry" onPress={() => { void library.refresh().catch(() => undefined); }} /></>}
      {!library.error && library.services.length === 0 && <Note>You aren’t in a library yet.</Note>}
      {library.services.length === 1 && <Text style={{ fontWeight: '600' }}>{library.services[0].name}</Text>}
      {library.services.length > 1 && <Actions>{library.services.map((service) => <Action key={service.id} title={service.name} selected={library.service?.id === service.id} disabled={disabled}
        onPress={() => { if (service.id !== library.service?.id) run(async () => { await library.select(service.id); close(); }); }} />)}</Actions>}
      <Actions><Action title="Create a library" disabled={disabled} onPress={() => go(() => { library.clearCreated(); router.navigate('/setup'); })} />
        {!library.error && !library.services.some((service) => service.demo) && <Action title="Explore a demo library" disabled={disabled} onPress={() => run(async () => { await library.openDemo(); close(); router.navigate('/'); })} />}</Actions>
    </PanelSection>}

    {!auth.user && <PanelSection title="Library staff"><AuthForm disabled={disabled} run={leavePage} onDone={close} /></PanelSection>}
    <PanelSection title={auth.user ? 'Use an invite code' : member.session ? 'Join another club' : 'Use a code'}><CodeEntry run={go} /></PanelSection>
    {auth.user ? <DeleteAccount disabled={disabled} run={leavePage} /> : <DeleteMemberDetails disabled={disabled} run={leavePage} />}
    <PanelSection title="Report a concern"><ReportConcern library={library.service?.name} /></PanelSection>
    <PanelSection title="Privacy"><Actions><Action title="Privacy policy" disabled={disabled} onPress={() => go(() => router.navigate('/privacy'))} /></Actions></PanelSection>
    {message ? <Message accessibilityLiveRegion="polite">{message}</Message> : null}
    {saving && <Note>Wait for the change to finish saving first.</Note>}
  </>;
}

const useStyles = makeStyles((colors) => ({
  layer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 40 },
  backdrop: { backgroundColor: colors.backdrop },
  drawer: { position: 'absolute', top: 0, right: 0, bottom: 0, width: panelWidth, boxShadow: colors.shadowSheet },
  sheetLayer: { flex: 1, justifyContent: 'flex-end' },
}));
