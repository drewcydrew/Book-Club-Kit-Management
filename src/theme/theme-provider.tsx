import AsyncStorage from '@react-native-async-storage/async-storage';
import { DarkTheme, DefaultTheme, ThemeProvider as RouterThemeProvider } from 'expo-router';
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import { cssVariableName, palettes, themeStorageKey, type ColorScheme, type ThemeColors } from './tokens';

export type ThemeMode = 'system' | ColorScheme;
type Theme = { colors: ThemeColors; scheme: ColorScheme; mode: ThemeMode; setMode: (mode: ThemeMode) => void };

const Context = createContext<Theme | null>(null);

function parseMode(value: string | null): ThemeMode {
  return value === 'light' || value === 'dark' ? value : 'system';
}

// AsyncStorage keeps its web values in localStorage, so the web can read the choice before the first paint.
function initialMode(): ThemeMode | null {
  if (Platform.OS !== 'web') return null;
  try { return parseMode(window.localStorage.getItem(themeStorageKey)); }
  catch { return 'system'; }
}

// Pickers, keyboards and alerts are drawn by the system, so on native the choice is passed on to it.
function applyNativeMode(mode: ThemeMode) {
  if (Platform.OS !== 'web') Appearance.setColorScheme(mode === 'system' ? 'unspecified' : mode);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [storedMode, setStoredMode] = useState<ThemeMode | null>(initialMode);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;
    AsyncStorage.getItem(themeStorageKey).catch(() => null).then((value) => {
      if (!active) return;
      const mode = parseMode(value);
      applyNativeMode(mode);
      setStoredMode(mode);
    });
    return () => { active = false; };
  }, []);

  const setMode = useCallback((mode: ThemeMode) => {
    applyNativeMode(mode);
    setStoredMode(mode);
    void AsyncStorage.setItem(themeStorageKey, mode).catch((error: unknown) => console.error('Unable to save the theme choice:', error));
  }, []);

  const mode = storedMode ?? 'system';
  const scheme: ColorScheme = mode === 'system' ? (system === 'dark' ? 'dark' : 'light') : mode;
  const colors = palettes[scheme];

  // CSS modules, browser inputs and modals rendered outside the app root all read the theme from <html>.
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    const root = document.documentElement;
    for (const [token, value] of Object.entries(colors)) root.style.setProperty(cssVariableName(token), value);
    root.dataset.theme = scheme;
  }, [colors, scheme]);
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    return () => {
      const root = document.documentElement;
      for (const token of Object.keys(palettes.light)) root.style.removeProperty(cssVariableName(token));
      delete root.dataset.theme;
    };
  }, []);

  const value = useMemo<Theme>(() => ({ colors, scheme, mode, setMode }), [colors, scheme, mode, setMode]);
  const routerTheme = useMemo(() => {
    const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, primary: colors.primaryText, background: colors.background, card: colors.surface, text: colors.text, border: colors.border } };
  }, [colors, scheme]);

  if (storedMode === null) return null;
  return <Context.Provider value={value}><RouterThemeProvider value={routerTheme}>{children}</RouterThemeProvider></Context.Provider>;
}

export function useTheme(): Theme {
  const context = useContext(Context);
  if (!context) throw new Error('ThemeProvider is missing.');
  return context;
}
