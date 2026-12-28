import { useFonts } from 'expo-font';
import { Redirect, router, Slot, useGlobalSearchParams, usePathname, type Href } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { createContext, useContext, useEffect, useRef } from 'react';
import { Platform, View } from 'react-native';
import { DemoBanner } from '../components/demo/demo-banner';
import { NavigationGuardProvider } from '../components/navigation-guard';
import { AccountPanelProvider } from '../components/shell/account-panel-state';
import { AppShell, LoadingScreen } from '../components/shell/app-shell';
import { navItems } from '../components/shell/nav-items';
import { fontFiles } from '../theme/fonts';
import { ThemeProvider, useTheme } from '../theme/theme-provider';
import { SelectionProvider, useSelection } from '../state/selection';
import { SharedProvider, useSharedStatus } from '../state/shared';
import type { ViewScope } from '../state/api';
import { AuthProvider, useAuth } from '../state/auth';
import { LibraryServiceProvider, useLibraryService } from '../state/library-service';
import { isRetiredLink } from '../state/member-link';
import { MemberSessionProvider, useMemberSession } from '../state/member-session';

// The splash screen stays up until the app can draw with its fonts, instead of showing a blank screen. It must be
// called here, before any component renders.
void SplashScreen.preventAutoHideAsync();

const scopes: Record<string, ViewScope> = {
  '/': 'home', '/catalog': 'catalog', '/clubs': 'clubs',
  '/preferences': 'preferences', '/schedule': 'schedule', '/circulation': 'circulation', '/admin': 'admin',
};
// /cycles is an old address that now opens Admin.
const staffOnlyRoutes = ['/catalog', '/clubs', '/cycles', '/circulation', '/admin'];
// Reachable before a library is open, and they load nothing from one.
const openRoutes = ['/join', '/setup'];

// Public pages anyone can open by address: the About page, the privacy policy and how to delete an account.
const publicPages = ['/about', '/privacy', '/delete-account'];

// The page last shown, kept above everything that restarts with the identity or library.
const LastAddress = createContext<React.RefObject<string | null>>({ current: null });

// A restart sends the router back to the first page that was opened. This returns to the page someone was on.
function useKeptAddress() {
  const lastRef = useContext(LastAddress);
  const pathname = usePathname();
  const query = new URLSearchParams(useGlobalSearchParams<Record<string, string>>()).toString();
  const address = query ? `${pathname}?${query}` : pathname;
  const restored = useRef(false);
  useEffect(() => {
    if (!restored.current) {
      restored.current = true;
      if (lastRef.current && lastRef.current !== address) { router.replace(lastRef.current as Href); return; }
    }
    lastRef.current = address;
  }, [address, lastRef]);
}

function SelectedShell() {
  const { person } = useSelection();
  const { service } = useLibraryService();
  const { user } = useAuth();
  const pathname = usePathname();
  const params = useGlobalSearchParams<Record<string, string | string[]>>();
  const { saving } = useSharedStatus();
  useKeptAddress();
  const member = person?.role === 'member';
  if (!service && pathname !== '/' && !openRoutes.includes(pathname)) {
    // Redirecting at startup restarts this layout, so the address tells Home why someone with an old link is there.
    return <Redirect href={!user && isRetiredLink(pathname, params) ? '/?link=old' : '/'} />;
  }
  const items = navItems({ hasPerson: !!person, member });
  return <AppShell items={items} library={service?.name ?? 'Book Club Paradise'} person={person ? person.name : user ? user.email ?? 'Signed in' : 'Not signed in'} saving={saving}>
    {service?.demo && !openRoutes.includes(pathname) && <DemoBanner />}
    <Slot />
  </AppShell>;
}

function Shell() {
  const { person } = useSelection();
  const pathname = usePathname();
  const member = person?.role === 'member';
  // A member's Home shows their next meetings and loans, which come with the schedule.
  const scope = member && staffOnlyRoutes.includes(pathname) ? 'preferences' : member && pathname === '/' ? 'schedule' : scopes[pathname] ?? 'home';
  return <SharedProvider key={`${person?.id ?? ''}:${person?.role ?? ''}`} personId={person?.id ?? ''} scope={scope}
    enabled={!openRoutes.includes(pathname) && !(pathname === '/' && person && person.role !== 'member')}>
    <SelectedShell />
  </SharedProvider>;
}

// Everything below restarts when the identity changes, so nothing one person loaded is left for the next.
function IdentityLayout() {
  const { user, loading } = useAuth();
  const member = useMemberSession();
  const lastAddress = useRef<string | null>(null);
  if (loading || member.loading) return <LoadingScreen message="Restoring session..." />;
  return <LastAddress value={lastAddress}>
    <LibraryServiceProvider key={user?.uid ?? member.session?.token ?? member.guest ?? ''}><LibraryLayout /></LibraryServiceProvider>
  </LastAddress>;
}

function LibraryLayout() {
  const library = useLibraryService();
  if (library.loading) return <LoadingScreen message="Loading your library..." />;
  return <SelectionProvider key={library.service?.id ?? ''}><NavigationGuardProvider><Shell /></NavigationGuardProvider></SelectionProvider>;
}

function ThemedApp() {
  const { scheme } = useTheme();
  // On the web, text appears in a fallback font and swaps. Native text cannot swap, so it waits for the fonts.
  const [loaded, fontError] = useFonts(fontFiles);
  const ready = Platform.OS === 'web' || loaded || !!fontError;
  useEffect(() => { if (ready) SplashScreen.hide(); }, [ready]);
  if (!ready) return null;
  return <>
    <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
    <AccountPanelProvider><AuthProvider><MemberSessionProvider><IdentityLayout /></MemberSessionProvider></AuthProvider></AccountPanelProvider>
  </>;
}

export default function Layout() {
  const pathname = usePathname();
  const publicPage = publicPages.includes(pathname);
  // Public pages draw in fallback fonts, so they can replace the splash screen straight away.
  useEffect(() => { if (publicPage) SplashScreen.hide(); }, [publicPage]);
  // Public pages are always light and need no sign-in or data, so they stay outside the theme and providers.
  if (publicPage) return <View style={{ flex: 1 }}><StatusBar style="dark" /><Slot /></View>;
  return <ThemeProvider><ThemedApp /></ThemeProvider>;
}
