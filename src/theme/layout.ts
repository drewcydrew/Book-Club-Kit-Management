import { useWindowDimensions } from 'react-native';

export const railBreakpoint = 900;
export const railWidth = 180;

export function useHasRail(): boolean {
  return useWindowDimensions().width >= railBreakpoint;
}

// The width left for a page once the side navigation has taken its share.
export function useContentWidth(): number {
  const { width } = useWindowDimensions();
  return width >= railBreakpoint ? width - railWidth : width;
}
