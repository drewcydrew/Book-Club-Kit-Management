import { router } from 'expo-router';
import React, { useState } from 'react';
import { Action, Input } from '../ui';

// Takes either kind of code. The join page works out which, and what to ask next. `run` lets a page check for unsaved work first.
export function CodeEntry({ label = 'Code', run = (action) => action() }: { label?: string; run?: (action: () => void) => void }) {
  const [code, setCode] = useState('');
  function submit() {
    if (!code.trim()) return;
    run(() => router.navigate({ pathname: '/join', params: { code: code.trim() } }));
  }
  return <>
    <Input accessibilityLabel={label} value={code} onChangeText={setCode} placeholder="XXXXX-XXXXX" autoCapitalize="characters" autoCorrect={false} autoComplete="off" maxLength={40} onSubmitEditing={submit} />
    <Action title="Continue" tone="primary" disabled={!code.trim()} onPress={submit} />
  </>;
}
