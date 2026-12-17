import { router } from 'expo-router';
import React, { useState } from 'react';
import { useLibraryService } from '../../state/library-service';
import { useMemberSession } from '../../state/member-session';
import { Message } from '../message';
import { useAccountPanel } from '../shell/account-panel-state';
import { StartLinks, type Start } from '../start-link';
import { Action, Actions, Card, Label, Note } from '../ui';
import { ViewAsPicker } from './view-as';

// Each of these has something waiting for it in the demo. See server/src/demo-library.js.
const thingsToTry: Start[] = [
  { title: 'Fix a kit clash', detail: 'Two clubs have been given the same kit. Choose another book for one of them', icon: 'warning', href: '/schedule' },
  { title: 'See what clubs voted for', detail: 'Votes are in for the next reading plan', icon: 'preferences', href: '/preferences' },
  { title: 'Turn votes into a schedule', detail: 'Generate the next plan, where every meeting still needs a book', icon: 'sparkle', href: '/schedule?plan=voting' },
  { title: 'Chase an overdue kit', detail: 'Find it, then record its return', icon: 'circulation', href: '/circulation' },
];

export function DemoHome() {
  const { restartDemo } = useLibraryService();
  const { guest, leaveDemo } = useMemberSession();
  const account = useAccountPanel();
  const [choosing, setChoosing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  function restart() {
    setBusy(true); setError('');
    void restartDemo().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to start the demo again.'))
      .finally(() => { setBusy(false); setConfirming(false); });
  }
  return <>
    <Label>Things to try</Label>
    <StartLinks starts={[...thingsToTry,
      { title: 'See what members see', detail: 'Choose a member and change their votes, then come back to see the difference', icon: 'clubs', onPress: () => setChoosing(true) }]} />
    {choosing && <ViewAsPicker onClose={() => setChoosing(false)} />}
    <Card>
      <Label>Ready for the real thing?</Label>
      <Note>{guest ? 'Create an account to set up your own library and share it with your clubs and colleagues. Your changes here are only kept on this device, for up to 7 days, and don’t move to your account.'
        : 'Create your own library, or join one with a staff invite. The demo stays in Account settings, and you can delete it in Admin.'}</Note>
      {confirming ? <>
        <Note>Start the demo again? Everything you’ve changed in it is replaced, with dates from today.</Note>
        <Actions>
          <Action title={busy ? 'Starting again...' : 'Start again'} tone="danger" disabled={busy} onPress={restart} />
          <Action title="Cancel" disabled={busy} onPress={() => setConfirming(false)} />
        </Actions>
      </> : <Actions>
        {guest ? <Action title="Sign in or use a code" disabled={busy} onPress={account.show} /> : <Action title="I have an invite code" onPress={() => router.navigate('/join')} />}
        <Action title="Start the demo again" disabled={busy} onPress={() => setConfirming(true)} />
        {guest && <Action title="Leave the demo" disabled={busy} onPress={() => { setBusy(true); void leaveDemo(); }} />}
      </Actions>}
      {error ? <Message accessibilityRole="alert">{error}</Message> : null}
    </Card>
    <Label>Everything else</Label>
  </>;
}
