import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Person } from '../domain/model';
import { deleteMemberDetails, endGuestDemo, endMemberSession, joinClub, setApiDeviceSession, startGuestDemo, type LibraryService } from './api';
import { useAuth } from './auth';

// This device signed in as a member, from a club code. It lasts until someone signs out or staff reset the code.
export type MemberSession = { token: string; service: LibraryService; person: Person };
type MemberSessionState = {
  session: MemberSession | null;
  // This device is exploring its own demo library, with no account. Never set together with session.
  guest: string | null;
  loading: boolean;
  // Why nobody is signed in, when that needs explaining. Home shows it.
  notice: string | null;
  showNotice: (notice: string) => void;
  dismissNotice: () => void;
  // Returns whether there is voting to go to.
  join: (code: string, who: { personId: string } | { name: string }) => Promise<boolean>;
  signOut: () => Promise<void>;
  // Deletes the member and their votes from the library, and signs them out.
  deleteDetails: () => Promise<void>;
  startDemo: () => Promise<void>;
  // Deletes the guest's demo, and returns them to the welcome page.
  leaveDemo: () => Promise<void>;
};

const key = 'member-session';
const guestKey = 'guest-demo';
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

// Kept outside the provider, because redirecting to Home at startup restarts the layout it is in.
let lastNotice: string | null = null;
function keepNotice(notice: string | null) { lastNotice = notice; return notice; }

// Who this device is when no account is signed in.
type Device = { session: MemberSession } | { guest: string } | null;
const tokenOf = (device: Device) => device && ('guest' in device ? device.guest : device.session.token);
async function remember(device: Device) {
  await (device && 'session' in device ? AsyncStorage.setItem(key, JSON.stringify(device.session)) : AsyncStorage.removeItem(key)).catch(report);
  await (device && 'guest' in device ? AsyncStorage.setItem(guestKey, device.guest) : AsyncStorage.removeItem(guestKey)).catch(report);
}
async function restore(): Promise<Device> {
  const session = await stored();
  if (session) return { session };
  const guest = await AsyncStorage.getItem(guestKey).catch(() => null);
  return guest ? { guest } : null;
}

export function MemberSessionProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [device, setDevice] = useState<Device>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(lastNotice);
  const current = useRef<Device>(null);

  // Requests use the new session before anything re-renders with it.
  const apply = useCallback(function apply(next: Device) {
    const token = tokenOf(next);
    current.current = next;
    setApiDeviceSession(next && token ? { kind: 'guest' in next ? 'Guest' : 'Member', token, onEnded: (message) => {
      if (tokenOf(current.current) !== token) return;
      apply(null);
      void remember(null);
      setNotice(keepNotice(message));
    } } : null);
    setDevice(next);
  }, []);

  useEffect(() => {
    let active = true;
    void restore().then((value) => {
      if (!active) return;
      if (value) apply(value);
      setLoading(false);
    });
    return () => { active = false; setApiDeviceSession(null); };
  }, [apply]);

  const join = useCallback(async (code: string, who: { personId: string } | { name: string }) => {
    const { votingOpen, ...session } = await joinClub(code, who);
    await remember({ session });
    apply({ session });
    setNotice(keepNotice(null));
    return votingOpen;
  }, [apply]);
  const leave = useCallback(async () => {
    if (!current.current) return;
    // Leaving works offline too; the server's copy then just goes unused, and a demo expires.
    await ('guest' in current.current ? endGuestDemo() : endMemberSession()).catch(report);
    await remember(null);
    apply(null);
  }, [apply]);
  const deleteDetails = useCallback(async () => {
    // Unlike signing out, the session is kept if this fails, because it is needed to try again.
    await deleteMemberDetails();
    await remember(null);
    apply(null);
  }, [apply]);
  const startDemo = useCallback(async () => {
    const guest = await startGuestDemo();
    await remember({ guest });
    apply({ guest });
    setNotice(keepNotice(null));
  }, [apply]);

  // One identity per device: signing in to an account replaces the member or guest.
  useEffect(() => {
    if (!user || loading || !device) return;
    void remember(null);
    apply(null);
  }, [apply, device, loading, user]);

  const showNotice = useCallback((next: string) => setNotice(keepNotice(next)), []);
  const dismissNotice = useCallback(() => setNotice(keepNotice(null)), []);
  const value = useMemo(() => ({
    session: device && 'session' in device ? device.session : null, guest: device && 'guest' in device ? device.guest : null,
    loading, notice, showNotice, dismissNotice, join, signOut: leave, deleteDetails, startDemo, leaveDemo: leave,
  }), [device, loading, notice, showNotice, dismissNotice, join, leave, deleteDetails, startDemo]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useMemberSession(): MemberSessionState {
  const value = useContext(Context);
  if (!value) throw new Error('MemberSessionProvider is missing.');
  return value;
}
