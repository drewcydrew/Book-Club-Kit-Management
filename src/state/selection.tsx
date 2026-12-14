import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import type { Person } from '../domain/model';
import { clearCoverCache } from '../components/title-cover';
import { loadSession, loadUsers } from './api';
import { useAuth } from './auth';
import { useLibraryService } from './library-service';
import { linkNotices, startingMember } from './member-link';
import { forgetMember, loadRememberedMember, rememberMember } from './remembered-member';

type Selection = {
  people: Person[];
  person: Person | undefined;
  loading: boolean;
  error: string | null;
  refreshUsers: () => Promise<void>;
  select: (id: string) => void;
  reconcilePerson: (person: Person) => void;
};

const Context = createContext<Selection | null>(null);

export function SelectionProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { service, link, linkNotice, finishLink } = useLibraryService();
  const pathname = usePathname();
  const { personId: linkedPersonId } = useGlobalSearchParams<{ personId?: string | string[] }>();
  const [people, setPeople] = useState<Person[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // The demo member chosen on this device, and whether the first load has settled who that is.
  const chosen = useRef({ id: '', started: false });
  const latestLink = useRef(link);
  useEffect(() => { latestLink.current = link; }, [link]);
  const refreshUsers = useCallback(() => (async () => {
    if (!service) return { users: [], admin: null, remembered: undefined };
    const admin = user ? await loadSession() : null;
    const users = await loadUsers();
    return { users, admin, remembered: admin || chosen.current.started ? undefined : await loadRememberedMember(service.id) };
  })().then(
    ({ users, admin, remembered }) => {
      setPeople(users);
      setError(null);
      if (!service) return;
      const used = latestLink.current;
      latestLink.current = null;
      if (admin) {
        // An administrator keeps their own session; Schedule and Preferences read the member from the address.
        forgetMember();
        setSelectedId(admin.id);
        if (used) finishLink();
        return;
      }
      const id = startingMember(users, used?.personId, chosen.current.id, remembered);
      if (id) rememberMember(service.id, id);
      else if (chosen.current.id || remembered) forgetMember();
      chosen.current = { id, started: true };
      setSelectedId(id);
      if (!used) return;
      const missing = !!used.personId && id !== used.personId;
      finishLink(missing ? linkNotices.member : null);
      // Dropped from the address once used, so choosing another user later is not undone by it.
      if (missing) router.replace('/');
      else router.setParams({ serviceId: undefined, personId: undefined });
    },
    (reason: unknown) => {
      const message = reason instanceof Error ? reason.message : 'Unable to load users.';
      setError(message);
      throw new Error(message);
    },
  ).finally(() => setLoading(false)), [service, user, finishLink]);
  const reconcilePerson = useCallback((next: Person) => setPeople((current) => {
    const old = current.find((person) => person.id === next.id);
    if (!old || (old.revision === next.revision && old.name === next.name && old.role === next.role)) return current;
    return current.map((person) => person.id === next.id ? next : person);
  }), []);
  const select = useCallback((id: string) => {
    if (user || !service || (id && !people.some((person) => person.id === id && person.role === 'member'))) return;
    chosen.current = { id, started: true };
    if (id) rememberMember(service.id, id); else forgetMember();
    setSelectedId(id);
    finishLink();
  }, [people, user, service, finishLink]);
  // Home explains why a link did not work.
  useEffect(() => { if (linkNotice) router.replace('/'); }, [linkNotice]);
  useEffect(() => { clearCoverCache(); }, [selectedId]);
  useEffect(() => { void refreshUsers().catch(() => undefined); }, [refreshUsers]);
  const selected = people.find((person) => person.id === selectedId);
  // For an administrator, a shared preferences link views that member without changing the signed-in session.
  const linked = user && pathname === '/preferences' && typeof linkedPersonId === 'string'
    ? people.find((person) => person.id === linkedPersonId && person.role === 'member') : undefined;
  return <Context.Provider value={{
    people, person: linked ?? selected, loading, error, refreshUsers,
    select, reconcilePerson,
  }}>{children}</Context.Provider>;
}

export function useSelection(): Selection {
  const value = useContext(Context);
  if (!value) throw new Error('SelectionProvider is missing.');
  return value;
}
