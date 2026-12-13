import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';
import { palettes, type ColorScheme, type ThemeColors } from './tokens';
import { useTheme } from './theme-provider';

// Builds one stylesheet per colour scheme, the first time that scheme is used.
type NamedStyles<T> = { [Key in keyof T]: ViewStyle | TextStyle | ImageStyle };

export function makeStyles<const T extends NamedStyles<T>>(create: (colors: ThemeColors) => T & NamedStyles<T>): () => T {
  const cache: Partial<Record<ColorScheme, T>> = {};
  return function useStyles() {
    const { scheme } = useTheme();
    return cache[scheme] ??= StyleSheet.create(create(palettes[scheme])) as T;
  };
}
