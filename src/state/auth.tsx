import {
  createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, onIdTokenChanged, reauthenticateWithCredential, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updateProfile, type User,
} from 'firebase/auth';
import { FirebaseError } from 'firebase/app';
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { deleteAccountData, setApiAuthentication } from './api';
import { createAuth } from './firebase-client';

type AuthState = {
  user: User | null;
  loading: boolean;
  error: string | null;
  available: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  // Deletes the account's data, the libraries named, then the sign-in.
  deleteAccount: (password: string, deleteLibraries: string[]) => Promise<void>;
};

const messages: Record<string, string> = {
  'auth/email-already-in-use': 'There is already an account with this email. Sign in instead.',
  'auth/invalid-credential': 'The email or password isn’t right.',
  'auth/wrong-password': 'The email or password isn’t right.',
  'auth/user-not-found': 'The email or password isn’t right.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/network-request-failed': 'Unable to reach the sign-in service. Check your connection.',
  'auth/operation-not-allowed': 'New accounts can’t be created at the moment.',
  'auth/admin-restricted-operation': 'New accounts can’t be created at the moment.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/weak-password': 'Choose a longer password, with at least 6 characters.',
};
function readable(reason: unknown): Error {
  if (reason instanceof FirebaseError) return new Error(messages[reason.code] ?? reason.message);
  return reason instanceof Error ? reason : new Error('Unable to sign in.');
}

const Context = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [setup] = useState(() => {
    try { return { auth: createAuth(), error: null }; }
    catch (error) { return { auth: null, error: error instanceof Error ? error.message : 'Firebase sign-in is unavailable.' }; }
  });
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!setup.auth);
  const [error, setError] = useState<string | null>(setup.error);
  const creating = useRef(false);
  const [observerFailed, setObserverFailed] = useState(false);

  useEffect(() => {
    const auth = setup.auth;
    if (!auth) return;
    setApiAuthentication(
      async () => {
        const current = auth.currentUser;
        if (!current) return null;
        try { return await current.getIdToken(); }
        catch (reason) {
          if (reason instanceof FirebaseError && ['auth/user-token-expired', 'auth/user-disabled', 'auth/invalid-user-token', 'auth/user-not-found'].includes(reason.code) && auth.currentUser === current) {
            await signOut(auth);
            setError('Your session expired. Sign in again.');
          }
          throw reason;
        }
      },
      (token) => {
        const current = auth.currentUser;
        if (!current) return;
        void current.getIdToken().then((activeToken) => {
          if (auth.currentUser === current && activeToken === token) return signOut(auth).then(() => setError('Your session expired. Sign in again.'));
        }, async () => {
          if (auth.currentUser === current) {
            await signOut(auth);
            setError('Your session expired. Sign in again.');
          }
        }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to sign out.'));
      },
    );
    const unsubscribe = onIdTokenChanged(auth, (next) => {
      // A new account is only signed in here once it has its name, so nothing is saved without it.
      if (creating.current) return;
      setUser(next);
      setLoading(false);
    }, (reason) => {
      setError(reason.message);
      setUser(null);
      setLoading(false);
      setObserverFailed(true);
      setApiAuthentication(null, null);
      void signOut(auth).catch((failure: unknown) => setError(failure instanceof Error ? failure.message : 'Unable to sign out.'));
    });
    return () => { unsubscribe(); setApiAuthentication(null, null); };
  }, [setup.auth]);

  const value = useMemo<AuthState>(() => ({
    user, loading, error, available: !!setup.auth && !observerFailed,
    signIn: async (email, password) => {
      if (!setup.auth) throw new Error(setup.error || 'Firebase sign-in is unavailable.');
      setError(null);
      await signInWithEmailAndPassword(setup.auth, email.trim(), password).catch((reason: unknown) => { throw readable(reason); });
    },
    signUp: async (name, email, password) => {
      if (!setup.auth) throw new Error(setup.error || 'Firebase sign-in is unavailable.');
      setError(null);
      creating.current = true;
      try {
        const { user: created } = await createUserWithEmailAndPassword(setup.auth, email.trim(), password);
        // The account works without these, so a failure here doesn't stop them.
        await updateProfile(created, { displayName: name.trim() }).then(() => created.getIdToken(true))
          .catch((reason: unknown) => console.error('Unable to save the account name:', reason));
        void sendEmailVerification(created).catch((reason: unknown) => console.error('Unable to send the verification email:', reason));
      } catch (reason) { throw readable(reason); }
      finally {
        creating.current = false;
        setUser(setup.auth.currentUser);
      }
    },
    resetPassword: async (email) => {
      if (!setup.auth) throw new Error(setup.error || 'Firebase sign-in is unavailable.');
      await sendPasswordResetEmail(setup.auth, email.trim()).catch((reason: unknown) => {
        // Whether an email has an account isn't anyone else's business.
        if (!(reason instanceof FirebaseError && reason.code === 'auth/user-not-found')) throw readable(reason);
      });
    },
    signOut: async () => {
      if (!setup.auth) throw new Error('Firebase sign-in is unavailable.');
      await signOut(setup.auth);
      setError(null);
    },
    deleteAccount: async (password, deleteLibraries) => {
      const current = setup.auth?.currentUser;
      if (!current?.email) throw new Error('Sign in again to delete your account.');
      setError(null);
      await reauthenticateWithCredential(current, EmailAuthProvider.credential(current.email, password)).catch((reason: unknown) => {
        throw reason instanceof FirebaseError && ['auth/invalid-credential', 'auth/wrong-password'].includes(reason.code) ? new Error('The password isn’t right.') : readable(reason);
      });
      // The API checks how recently the token's owner signed in.
      await current.getIdToken(true).catch((reason: unknown) => { throw readable(reason); });
      await deleteAccountData(deleteLibraries);
      // Last, because the steps above need it.
      try { await deleteUser(current); }
      catch (reason) {
        console.error('Unable to delete the sign-in:', reason instanceof FirebaseError ? reason.code : reason);
        const failure = 'Your details were deleted, but your sign-in wasn’t. Try again. If it keeps happening, contact us using the address in the privacy policy.';
        // Kept here as well, because the account panel restarts once the libraries are gone.
        setError(failure);
        throw new Error(failure);
      }
    },
  }), [user, loading, error, observerFailed, setup]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(Context);
  if (!value) throw new Error('AuthProvider is missing.');
  return value;
}
