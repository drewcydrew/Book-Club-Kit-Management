import React from 'react';
import { View } from 'react-native';
import { useSharedLoad } from '../state/shared';
import { Message } from './message';
import { Spinner } from './spinner';
import { Action } from './ui';

// Shows a page once its shared data has loaded. It lives here, not in state/shared, so that state never imports the interface.
export function SharedGate({ children }: { children: React.ReactNode }) {
  const { loaded, error, refresh } = useSharedLoad();
  if (!loaded) return <View style={{ padding: 30, gap: 12 }}>
    {error ? <><Message>Unable to load this page: {error}</Message><View style={{ alignItems: 'flex-start' }}><Action title="Retry" onPress={() => { void refresh().catch(() => undefined); }} /></View></> : <Spinner />}
  </View>;
  return <>{children}</>;
}
