import React, { createContext, useContext, useMemo, useState } from 'react';

type AccountPanelState = { open: boolean; show: () => void; close: () => void };
const Context = createContext<AccountPanelState | null>(null);

// Kept above everything that restarts when the library or user changes, so choosing a library leaves the panel open for choosing a user.
export function AccountPanelProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const value = useMemo(() => ({ open, show: () => setOpen(true), close: () => setOpen(false) }), [open]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAccountPanel(): AccountPanelState {
  const value = useContext(Context);
  if (!value) throw new Error('AccountPanelProvider is missing.');
  return value;
}
