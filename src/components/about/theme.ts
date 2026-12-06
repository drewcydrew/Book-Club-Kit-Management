import { Platform, useWindowDimensions } from 'react-native';

// Palette and type mirror https://collectionparadise.com.au so the two products read as one family.
export const colors = {
  background: '#ffffff', surface: '#f6f8f7', text: '#303936', heading: '#182b24', muted: '#66716c', border: '#dfe5e1',
  accent: '#25654b', active: '#e5efe8', focus: '#bb641f', yellow: '#fdc516', tealDeep: '#0a4d52',
};

// The sister product's teal-to-purple hero, which also matches the Book Club Paradise logo colours. When the hero
// stacks, the yellow glow moves down behind the screenshots so it never lightens the text.
export function heroBackground(stacked: boolean) {
  return `radial-gradient(circle at ${stacked ? '85% 62%' : '88% 12%'}, rgba(253, 197, 22, 0.28), transparent 42%), `
    + 'radial-gradient(circle at 70% 100%, rgba(252, 0, 0, 0.18), transparent 45%), '
    + 'linear-gradient(115deg, #0a4d52 0%, #0e8080 32%, #5f2a86 72%, #a0248c 100%)';
}

// Each weight is its own family because React Native selects custom fonts by name rather than by weight.
const webStack = (name: string, fallback: string) => Platform.select({ web: `${name}, ${fallback}`, default: name }) as string;
export const fonts = {
  body: webStack('DMSans-Regular', 'system-ui, sans-serif'),
  medium: webStack('DMSans-Medium', 'system-ui, sans-serif'),
  bold: webStack('DMSans-Bold', 'system-ui, sans-serif'),
  serif: webStack('SourceSerif4-SemiBold', 'Georgia, serif'),
};

export const fontFiles = {
  'DMSans-Regular': require('@expo-google-fonts/dm-sans/400Regular/DMSans_400Regular.ttf'),
  'DMSans-Medium': require('@expo-google-fonts/dm-sans/500Medium/DMSans_500Medium.ttf'),
  'DMSans-Bold': require('@expo-google-fonts/dm-sans/700Bold/DMSans_700Bold.ttf'),
  'SourceSerif4-SemiBold': require('@expo-google-fonts/source-serif-4/600SemiBold/SourceSerif4_600SemiBold.ttf'),
};

// Breakpoints follow the sister page: the hero and feature rows stack at 900, and spacing tightens at 768.
export function useAboutLayout() {
  const { width } = useWindowDimensions();
  const gutter = Math.min(64, Math.max(16, Math.round(width * 0.04)));
  return { width, gutter, wide: width >= 900, narrow: width < 768 };
}

export const focusRing = { outlineWidth: 2, outlineStyle: 'solid', outlineColor: colors.focus, outlineOffset: 4 } as const;
