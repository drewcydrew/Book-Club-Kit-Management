import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Person } from '../domain/model';
import { endMemberSession, joinClub, setApiMemberSession, type LibraryService } from './api';
import { useAuth } from './auth';

// This device signed in as a member, from a club code. It lasts until someone signs out or staff reset the code.
export type MemberSession = { token: string; service: LibraryService; person: Person };
type MemberSessionState = {
  session: MemberSession | null;
  loading: boolean;
  // Why nobody is signed in, when that needs explaining. Home shows it.
  notice: string | null;
  dismissNotice: () => void;
  // Returns whether there is voting to go to.
  join: (code: string, who: { personId: string } | { name: string }) => Promise<boolean>;
  signOut: () => Promise<void>;
};

const key = 'member-session';
const report = (error: unknown) => console.error('Unable to update the saved member:', error);
const Context = createContext<MemberSessionState | null>(null);

async function stored(): Promise<MemberSession | null> {
  // Left by versions where a device only remembered a name.
  void AsyncStorage.removeItem('demo-user').catch(report);
  try {
    const value = JSON.parse(await AsyncStorage.getItem(key) ?? 'null') as Partial<MemberSession> | null;
    return value && typeof value.token === 'string' && typeof value.service?.id === 'string' && typeof value.person?.id === 'string' ? value as MemberSession : null;
  } catch { return null; }
}

export function MemberSessionProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [session, setSession] = useState<MemberSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const current = useRef<MemberSession | null>(null);

  // Requests use the new session before anything re-renders with it.
  const apply = useCallback(function apply(next: MemberSession | null) {
    current.current = next;
    setApiMemberSession(next && { token: next.token, onEnded: (message) => {
      if (current.current?.token !== next.token) return;
      apply(null);
      void AsyncStorage.removeItem(key).catch(report);
      setNotice(message);
    } });
    setSession(next);
  }, []);

  useEffect(() => {
    let active = true;
    void stored().then((value) => {
      if (!active) return;
      if (value) apply(value);
      setLoading(false);
    });
    return () => { active = false; setApiMemberSession(null); };
  }, [apply]);

  const join = useCallback(async (code: string, who: { personId: string } | { name: string }) => {
    const { votingOpen, ...next } = await joinClub(code, who);
    await AsyncStorage.setItem(key, JSON.stringify(next)).catch(report);
    apply(next);
    setNotice(null);
    return votingOpen;
  }, [apply]);
  const signOut = useCallback(async () => {
    if (!current.current) return;
    // Signing out of this device works offline too; the server's copy then just goes unused.
    await endMemberSession().catch(report);
    await AsyncStorage.removeItem(key).catch(report);
    apply(null);
  }, [apply]);

  // One identity per device: signing in to an account replaces the member.
  useEffect(() => {
    if (!user || loading || !session) return;
    void AsyncStorage.removeItem(key).catch(report);
    apply(null);
  }, [apply, loading, session, user]);

  const dismissNotice = useCallback(() => setNotice(null), []);
  const value = useMemo(() => ({ session, loading, notice, dismissNotice, join, signOut }), [session, loading, notice, dismissNotice, join, signOut]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useMemberSession(): MemberSessionState {
  const value = useContext(Context);
  if (!value) throw new Error('MemberSessionProvider is missing.');
  return value;
}
