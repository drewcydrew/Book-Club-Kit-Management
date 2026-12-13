import { radius, type ThemeColors } from './tokens';

// The panel every dialog shares, for the ones that arrange their own backdrop and scrolling.
export function dialogPanel(colors: ThemeColors) {
  return { backgroundColor: colors.raised, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, boxShadow: colors.shadowLifted } as const;
}
