import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Person } from '../domain/model';
import { clearCoverCache } from '../components/title-cover';
import { loadSession, loadUsers } from './api';
import { useAuth } from './auth';
import { useLibraryService } from './library-service';
import { useMemberSession } from './member-session';

type Selection = {
  people: Person[];
  // Who is signed in, as a person in the open library.
  person: Person | undefined;
  loading: boolean;
  error: string | null;
  refreshUsers: () => Promise<void>;
  reconcilePerson: (person: Person) => void;
};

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
  const [loading, setLoading] = useState(active);
  const [error, setError] = useState<string | null>(null);
  const refreshUsers = useCallback(async () => {
    if (!active) return;
    try {
      // An account's or guest's person is created on its first visit, so this comes before the list.
      const id = signedIn ? (await loadSession()).id : memberId ?? '';
      const users = await loadUsers();
      setPeople(users);
      setSelectedId(id);
      setError(null);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to load users.';
      setError(message);
      throw new Error(message);
    } finally { setLoading(false); }
  }, [active, memberId, signedIn]);
  const reconcilePerson = useCallback((next: Person) => setPeople((current) => {
    const old = current.find((person) => person.id === next.id);
    if (!old || (old.revision === next.revision && old.name === next.name && old.role === next.role)) return current;
    return current.map((person) => person.id === next.id ? next : person);
  }), []);
  useEffect(() => { clearCoverCache(); }, [selectedId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- state is only set once the request settles
  useEffect(() => { void refreshUsers().catch(() => undefined); }, [refreshUsers]);
  return <Context.Provider value={{
    people, person: people.find((person) => person.id === selectedId), loading, error, refreshUsers, reconcilePerson,
  }}>{children}</Context.Provider>;
}

export function useSelection(): Selection {
  const value = useContext(Context);
  if (!value) throw new Error('SelectionProvider is missing.');
  return value;
}
