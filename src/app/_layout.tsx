import { useFonts } from 'expo-font';
import { Redirect, Slot, useGlobalSearchParams, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { Platform, View } from 'react-native';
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

const scopes: Record<string, ViewScope> = {
  '/': 'home', '/catalog': 'catalog', '/clubs': 'clubs', '/cycles': 'cycles',
  '/preferences': 'preferences', '/schedule': 'schedule', '/circulation': 'circulation', '/admin': 'admin',
};
const staffOnlyRoutes = ['/catalog', '/clubs', '/cycles', '/circulation', '/admin'];

function SelectedShell() {
  const { person } = useSelection();
  const { service, services } = useLibraryService();
  const { user } = useAuth();
  const pathname = usePathname();
  const { serviceId } = useGlobalSearchParams<{ serviceId?: string | string[] }>();
  const { saving } = useSharedStatus();
  const member = person?.role === 'member';
  const linkedService = pathname === '/club-schedule' && typeof serviceId === 'string'
    ? services.find((item) => item.id === serviceId) : undefined;
  const libraryContext = linkedService && linkedService.id !== service?.id
    ? `Schedule library: ${linkedService.name} · Selected library: ${service?.name ?? 'none'}`
    : service?.name ?? 'No library selected';
  if (!service && pathname !== '/' && pathname !== '/club-schedule' && !(pathname === '/admin' && user)) return <Redirect href="/" />;
  const items = navItems({ hasPerson: !!person, member, signedIn: !!user, hasService: !!service });
  return <AppShell items={items} library={libraryContext} person={person ? `${person.name} · ${person.role}` : 'No user selected'} saving={saving}>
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
    enabled={!(pathname === '/' && person && person.role !== 'member')}>
    <SelectedShell />
  </SharedProvider>;
}

function AuthenticatedLayout() {
  const { user, loading } = useAuth();
  const library = useLibraryService();
  if (loading) return <LoadingScreen message="Restoring session..." />;
  if (library.loading) return <LoadingScreen message="Loading library services..." />;
  return <SelectionProvider key={`${user?.uid ?? 'guest'}:${library.service?.id ?? ''}`}><NavigationGuardProvider><Shell /></NavigationGuardProvider></SelectionProvider>;
}

function ThemedApp() {
  const { scheme } = useTheme();
  // On the web, text appears in a fallback font and swaps. Native text cannot swap, so it waits for the fonts.
  const [loaded, fontError] = useFonts(fontFiles);
  if (Platform.OS !== 'web' && !loaded && !fontError) return null;
  return <>
    <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
    <AccountPanelProvider><AuthProvider><LibraryServiceProvider><AuthenticatedLayout /></LibraryServiceProvider></AuthProvider></AccountPanelProvider>
  </>;
}

export default function Layout() {
  const pathname = usePathname();
  // The public About page is always light, so it stays outside the theme.
  if (pathname === '/about') return <View style={{ flex: 1 }}><StatusBar style="dark" /><Slot /></View>;
  return <ThemeProvider><ThemedApp /></ThemeProvider>;
}
