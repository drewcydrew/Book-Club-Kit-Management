import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { deleteLibraryService, loadLibraryServices, setApiLibraryService, type CreatedLibrary, type LibraryService, type ServiceDeletionPreview } from './api';
import { useAuth } from './auth';
import { useMemberSession } from './member-session';

const storageKey = 'selected-library-service';
type LibraryContext = {
  // The libraries this account can open, or the one a member has joined.
  services: LibraryService[];
  service: LibraryService | undefined;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  select: (id: string) => Promise<void>;
  // Opens a library this account has just joined or created.
  open: (service: LibraryService) => Promise<void>;
  // Opens a library that setup has just created, and keeps its club codes for setup's last step.
  finishSetup: (created: CreatedLibrary) => Promise<void>;
  created: CreatedLibrary | null;
  clearCreated: () => void;
  remove: (preview: ServiceDeletionPreview) => Promise<void>;
};
const Context = createContext<LibraryContext | null>(null);

// Restarted whenever the identity changes, so one person's libraries are never shown to the next.
export function LibraryServiceProvider({ children }: { children: React.ReactNode }) {
  const uid = useAuth().user?.uid;
  const { session } = useMemberSession();
  const own = uid ? undefined : session?.service;
  const [services, setServices] = useState<LibraryService[]>(own ? [own] : []);
  const [selectedId, setSelectedId] = useState(own?.id ?? '');
  const selectedRef = useRef(own?.id ?? '');
  const [loading, setLoading] = useState(!!uid);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedLibrary | null>(null);

  const choose = useCallback(async (id: string) => {
    setApiLibraryService(id);
    selectedRef.current = id;
    setSelectedId(id);
    await (id ? AsyncStorage.setItem(storageKey, id) : AsyncStorage.removeItem(storageKey))
      .catch((reason: unknown) => console.error('Unable to remember the library:', reason));
  }, []);
  const load = useCallback(async () => {
    const [next, stored] = await Promise.all([loadLibraryServices(), AsyncStorage.getItem(storageKey).catch(() => null)]);
    return { next, id: ([selectedRef.current, stored].find((id) => next.some((service) => service.id === id)) ?? next[0]?.id) ?? '' };
  }, []);
  const refresh = useCallback(async () => {
    try {
      const { next, id } = await load();
      setServices(next);
      setError(null);
      if (id !== selectedRef.current) await choose(id);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to load your libraries.';
      setError(message);
      throw new Error(message);
    }
  }, [choose, load]);
  useEffect(() => {
    if (!uid) return;
    let active = true;
    void load().then(({ next, id }) => {
      if (!active) return;
      setServices(next);
      void choose(id);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Unable to load your libraries.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; setApiLibraryService(''); };
  }, [choose, load, uid]);

  const select = useCallback(async (id: string) => {
    if (!services.some((service) => service.id === id)) throw new Error('This library is not available.');
    await choose(id);
  }, [choose, services]);
  const open = useCallback(async ({ id, name }: LibraryService) => {
    setServices((current) => current.some((item) => item.id === id) ? current : [...current, { id, name }]);
    setError(null);
    await choose(id);
  }, [choose]);
  const finishSetup = useCallback(async (value: CreatedLibrary) => {
    setCreated(value);
    await open(value);
  }, [open]);
  const clearCreated = useCallback(() => setCreated(null), []);
  const remove = useCallback(async (preview: ServiceDeletionPreview) => {
    await deleteLibraryService(preview);
    const left = services.filter((service) => service.id !== preview.service.id);
    setServices(left);
    if (selectedRef.current === preview.service.id) await choose(left[0]?.id ?? '');
  }, [choose, services]);
  return <Context.Provider value={{
    services, service: services.find((service) => service.id === selectedId), loading, error, refresh, select, open, finishSetup, created, clearCreated, remove,
  }}>{children}</Context.Provider>;
}

export function useLibraryService(): LibraryContext {
  const value = useContext(Context);
  if (!value) throw new Error('LibraryServiceProvider is missing.');
  return value;
}
