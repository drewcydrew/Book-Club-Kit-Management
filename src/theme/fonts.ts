import { Platform } from 'react-native';

// Each weight is its own family because React Native selects custom fonts by name rather than by weight.
const webStack = (name: string, fallback: string) => Platform.select({ web: `${name}, ${fallback}`, default: name }) as string;
export const fonts = {
  body: webStack('DMSans-Regular', 'system-ui, sans-serif'),
  medium: webStack('DMSans-Medium', 'system-ui, sans-serif'),
  semibold: webStack('DMSans-SemiBold', 'system-ui, sans-serif'),
  bold: webStack('DMSans-Bold', 'system-ui, sans-serif'),
  serif: webStack('SourceSerif4-SemiBold', 'Georgia, serif'),
};

export const fontFiles = {
  'DMSans-Regular': require('@expo-google-fonts/dm-sans/400Regular/DMSans_400Regular.ttf'),
  'DMSans-Medium': require('@expo-google-fonts/dm-sans/500Medium/DMSans_500Medium.ttf'),
  'DMSans-SemiBold': require('@expo-google-fonts/dm-sans/600SemiBold/DMSans_600SemiBold.ttf'),
  'DMSans-Bold': require('@expo-google-fonts/dm-sans/700Bold/DMSans_700Bold.ttf'),
  'SourceSerif4-SemiBold': require('@expo-google-fonts/source-serif-4/600SemiBold/SourceSerif4_600SemiBold.ttf'),
};

export function fontForWeight(weight: unknown): string {
  if (weight === 'bold') return fonts.bold;
  const value = Number(weight);
  if (value >= 700) return fonts.bold;
  if (value >= 600) return fonts.semibold;
  if (value >= 500) return fonts.medium;
  return fonts.body;
}
