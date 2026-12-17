import { router } from 'expo-router';
import React, { useState } from 'react';
import { useLibraryService } from '../../state/library-service';
import { Message } from '../message';
import { StartLinks, type Start } from '../start-link';
import { Action, Actions, Card, Label, Note } from '../ui';

// Each of these has something waiting for it in the demo. See server/src/demo-library.js.
const thingsToTry: Start[] = [
  { title: 'Fix a kit clash', detail: 'Two clubs have been given the same kit. Choose another book for one of them', icon: 'warning', href: '/schedule' },
  { title: 'See what clubs voted for', detail: 'Votes are in for the next reading plan', icon: 'preferences', href: '/preferences' },
  { title: 'Turn votes into a schedule', detail: 'Generate the next plan, where every meeting still needs a book', icon: 'sparkle', href: '/schedule?plan=voting' },
  { title: 'Chase an overdue kit', detail: 'Find it, then record its return', icon: 'circulation', href: '/circulation' },
  { title: 'Vote as a member', detail: 'Open a club, then use its link in a private window', icon: 'clubs', href: '/clubs' },
];

export function DemoHome() {
  const { restartDemo } = useLibraryService();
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
    <StartLinks starts={thingsToTry} />
    <Card>
      <Label>Ready for the real thing?</Label>
      <Note>Create your own library, or join one with a staff invite. The demo stays in Account settings, and you can delete it in Admin.</Note>
      {confirming ? <>
        <Note>Start the demo again? Everything you’ve changed in it is replaced, with dates from today.</Note>
        <Actions>
          <Action title={busy ? 'Starting again...' : 'Start again'} tone="danger" disabled={busy} onPress={restart} />
          <Action title="Cancel" disabled={busy} onPress={() => setConfirming(false)} />
        </Actions>
      </> : <Actions>
        <Action title="I have an invite code" onPress={() => router.navigate('/join')} />
        <Action title="Start the demo again" onPress={() => setConfirming(true)} />
      </Actions>}
      {error ? <Message accessibilityRole="alert">{error}</Message> : null}
    </Card>
    <Label>Everything else</Label>
  </>;
}
