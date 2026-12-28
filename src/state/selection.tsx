import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Person } from '../domain/model';
import { clearCoverCache } from '../components/title-cover';
import { loadSession, loadUsers } from './api';
import { useAuth } from './auth';
import { useLibraryService } from './library-service';
import { useMemberSession } from './member-session';

type Selection = {
  people: Person[];
  // Who the app is shown as: the person signed in, or the member they are viewing their demo as.
  person: Person | undefined;
  // Who is signed in, as a person in the open library.
  self: Person | undefined;
  // Shows a demo as one of its members, or as its staff again with null.
  viewAs: (personId: string | null) => void;
  loading: boolean;
  error: string | null;
  refreshUsers: () => Promise<void>;
  reconcilePerson: (person: Person) => void;
};

export const viewedMemberKey = 'demo-viewed-member';
const Context = createContext<Selection | null>(null);

// Restarted whenever the identity or the library changes.
export function SelectionProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { service } = useLibraryService();
  const { session, guest } = useMemberSession();
  // A guest manages their demo just as an account would.
  const signedIn = !!user || !!guest;
  const memberId = session?.person.id;
  const active = !!service && (signedIn || !!memberId);
  const [people, setPeople] = useState<Person[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const demo = !!service?.demo;
  const [viewedId, setViewedId] = useState('');
  const restored = useRef(false);
  const [loading, setLoading] = useState(active);
  const [error, setError] = useState<string | null>(null);
  const refreshUsers = useCallback(async () => {
    if (!active) return;
    try {
      // An account's or guest's person is created on its first visit, so this comes before the list.
      const id = signedIn ? (await loadSession()).id : memberId ?? '';
      const users = await loadUsers();
      // Reloading the page keeps showing the same member.
      if (demo && !restored.current) {
        restored.current = true;
        setViewedId(await AsyncStorage.getItem(viewedMemberKey).catch(() => null) ?? '');
      }
      setPeople(users);
      setSelectedId(id);
      setError(null);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to load users.';
      setError(message);
      throw new Error(message);
    } finally { setLoading(false); }
  }, [active, demo, memberId, signedIn]);
  const reconcilePerson = useCallback((next: Person) => setPeople((current) => {
    const old = current.find((person) => person.id === next.id);
    if (!old || (old.revision === next.revision && old.name === next.name && old.role === next.role)) return current;
    return current.map((person) => person.id === next.id ? next : person);
  }), []);
  const viewAs = useCallback((personId: string | null) => {
    if (!demo) return;
    setViewedId(personId ?? '');
    void (personId ? AsyncStorage.setItem(viewedMemberKey, personId) : AsyncStorage.removeItem(viewedMemberKey))
      .catch((reason: unknown) => console.error('Unable to remember the member being viewed:', reason));
  }, [demo]);
  const self = people.find((person) => person.id === selectedId);
  // Whoever it was may have been removed, or be from a demo that has since been replaced.
  const viewed = demo ? people.find((person) => person.id === viewedId && person.role === 'member') : undefined;
  useEffect(() => { clearCoverCache(); }, [selectedId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- state is only set once the request settles
  useEffect(() => { void refreshUsers().catch(() => undefined); }, [refreshUsers]);
  return <Context.Provider value={{
    people, person: self && (viewed ?? self), self, viewAs, loading, error, refreshUsers, reconcilePerson,
  }}>{children}</Context.Provider>;
}

export function useSelection(): Selection {
  const value = useContext(Context);
  if (!value) throw new Error('SelectionProvider is missing.');
  return value;
}
