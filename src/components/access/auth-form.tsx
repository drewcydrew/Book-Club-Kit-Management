import React, { useState } from 'react';
import { View } from 'react-native';
import { useAuth } from '../../state/auth';
import { Message } from '../message';
import { Segmented } from '../toolbar';
import { Action, Actions, Input, Label, Note } from '../ui';

type Mode = 'signIn' | 'signUp';
const modes = [{ value: 'signIn', title: 'Sign in' }, { value: 'signUp', title: 'Create an account' }] as const;

// For library staff. Members join with a code and never need an account. `run` lets a page check for unsaved work first.
export function AuthForm({ initialMode = 'signIn', disabled = false, run = (action) => action(), onDone }: {
  initialMode?: Mode; disabled?: boolean; run?: (action: () => void) => void; onDone?: () => void;
}) {
  const auth = useAuth();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const creating = mode === 'signUp';
  const ready = !!email.trim() && !!password && (!creating || !!name.trim());
  const off = disabled || busy || !auth.available;

  function perform(action: () => Promise<void>) {
    run(() => {
      setBusy(true);
      setMessage(null);
      void action().catch((reason: unknown) => setMessage({ tone: 'error', text: reason instanceof Error ? reason.message : 'Unable to sign in.' }))
        .finally(() => setBusy(false));
    });
  }
  function submit() {
    if (off || !ready) return;
    perform(async () => {
      await (creating ? auth.signUp(name, email, password) : auth.signIn(email, password));
      onDone?.();
    });
  }
  function reset() {
    if (!email.trim()) { setMessage({ tone: 'error', text: 'Enter your email first.' }); return; }
    perform(async () => {
      await auth.resetPassword(email);
      setMessage({ tone: 'success', text: `If ${email.trim()} has an account, a link to reset its password is on its way.` });
    });
  }

  return <View style={{ gap: 10 }}>
    <Actions><Segmented label="Account" options={modes} value={mode} onChange={(next) => { setMode(next); setMessage(null); }} disabled={busy} /></Actions>
    {creating && <><Label>Your name</Label>
      <Input accessibilityLabel="Your name" value={name} onChangeText={setName} autoComplete="name" maxLength={200} editable={!busy} /></>}
    <Label>Email</Label>
    <Input accessibilityLabel="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" editable={!busy} />
    <Label>Password</Label>
    <Input accessibilityLabel="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete={creating ? 'new-password' : 'current-password'} editable={!busy} onSubmitEditing={submit} />
    {creating && <Note>We’ll email you a link to confirm your address. You can start straight away.</Note>}
    <Actions>
      <Action title={busy ? 'Please wait...' : creating ? 'Create account' : 'Sign in'} tone="primary" disabled={off || !ready} onPress={submit} />
      {!creating && <Action title="Forgot password?" tone="quiet" disabled={off} onPress={reset} />}
    </Actions>
    {(message || auth.error) && <Message tone={message?.tone ?? 'error'} accessibilityLiveRegion="polite">{message?.text ?? auth.error}</Message>}
  </View>;
}
