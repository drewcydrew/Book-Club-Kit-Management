import { useWindowDimensions } from 'react-native';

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

export { fontFiles, fonts } from '../../theme/fonts';

// Breakpoints follow the sister page: the hero and feature rows stack at 900, and spacing tightens at 768.
export function useAboutLayout() {
  const { width } = useWindowDimensions();
  const gutter = Math.min(64, Math.max(16, Math.round(width * 0.04)));
  return { width, gutter, wide: width >= 900, narrow: width < 768 };
}

export const focusRing = { outlineWidth: 2, outlineStyle: 'solid', outlineColor: colors.focus, outlineOffset: 4 } as const;
