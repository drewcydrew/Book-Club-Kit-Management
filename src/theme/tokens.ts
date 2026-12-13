// Design tokens for light and dark. This file stays free of React Native imports so the Node tests can load it.
// The four brand colours come from the logo shared with Collection Paradise.
export const brand = { teal: '#0f8180', purple: '#a2238b', yellow: '#ffc415', red: '#ff0000' } as const;

const light = {
  background: '#f4f6f6',
  surface: '#ffffff',
  sunken: '#ebefee',
  raised: '#ffffff',
  hover: '#f0f4f3',
  text: '#16201f',
  muted: '#55625f',
  border: '#dce3e1',
  controlBorder: '#7c8a87',
  coverBackground: '#e3e8e7',
  backdrop: 'rgba(10, 20, 20, 0.55)',

  // Teal: primary actions, links, the active page, selections and rankings.
  primary: '#0f8180',
  primaryHover: '#0c6f6e',
  onPrimary: '#ffffff',
  primaryText: '#0b6e6d',
  primarySoft: '#ddf0ef',

  // Purple: only where teal is already taken, such as return dates and highlighted changes.
  purpleText: '#8a1c76',

  // Yellow: things that need attention.
  yellow: '#ffc415',
  onYellow: '#2b2000',
  warningText: '#7a5200',
  warningSoft: '#fff3cf',

  // Red: errors, clashes and destructive actions.
  danger: '#c4161c',
  onDanger: '#ffffff',
  dangerText: '#b8151b',
  dangerSoft: '#fde8e7',

  successText: '#1f6b3a',
  successSoft: '#e3f3e8',

  // Calendar markers, each with the colour used for text placed on it.
  markerReady: '#b87f00',
  onMarkerReady: '#1c1500',
  markerMeeting: '#0f8180',
  onMarkerMeeting: '#ffffff',
  markerDue: '#a2238b',
  onMarkerDue: '#ffffff',

  // Distinguishes neighbouring loans of one kit; always paired with the club name.
  series1: '#0f8180',
  series2: '#a2238b',
  series3: '#2f6fa3',
  series4: '#5a6b78',
  series5: '#4b7a2b',
  series6: '#6a55b8',

  // Controls that float over a book cover.
  overlay: 'rgba(255, 255, 255, 0.9)',
  overlayHover: '#ffffff',
  overlayBorder: 'rgba(255, 255, 255, 0.6)',

  shadowCard: '0 1px 2px rgba(16, 32, 31, 0.06)',
  shadowLifted: '0 6px 18px rgba(16, 32, 31, 0.16)',
  shadowDragging: '0 14px 30px rgba(16, 32, 31, 0.32)',
  shadowSheet: '0 -6px 24px rgba(16, 32, 31, 0.2)',
  shadowOverlay: '0 1px 4px rgba(0, 0, 0, 0.25)',
};

export type ThemeColors = typeof light;

const dark: ThemeColors = {
  background: '#0e1212',
  surface: '#181d1d',
  sunken: '#121717',
  raised: '#222929',
  hover: '#242b2b',
  text: '#eef2f1',
  muted: '#a9b5b2',
  border: '#2c3534',
  controlBorder: '#6f7d7a',
  coverBackground: '#2a3231',
  backdrop: 'rgba(0, 0, 0, 0.7)',

  primary: '#0f8180',
  primaryHover: '#0c6f6e',
  onPrimary: '#ffffff',
  primaryText: '#5cc4c0',
  primarySoft: '#12393a',

  purpleText: '#ee9bdc',

  yellow: '#ffc415',
  onYellow: '#2b2000',
  warningText: '#ffd35c',
  warningSoft: '#3a2e0a',

  danger: '#c4161c',
  onDanger: '#ffffff',
  dangerText: '#ff9a94',
  dangerSoft: '#451a1a',

  successText: '#7fd09a',
  successSoft: '#16341f',

  markerReady: '#ffc415',
  onMarkerReady: '#2b2000',
  markerMeeting: '#5cc4c0',
  onMarkerMeeting: '#06201f',
  markerDue: '#ee9bdc',
  onMarkerDue: '#2e0c28',

  series1: '#5cc4c0',
  series2: '#ee9bdc',
  series3: '#7db8e8',
  series4: '#b4c2cc',
  series5: '#a3cf7f',
  series6: '#b5a6f2',

  overlay: 'rgba(20, 26, 26, 0.88)',
  overlayHover: '#222929',
  overlayBorder: 'rgba(255, 255, 255, 0.22)',

  shadowCard: '0 1px 2px rgba(0, 0, 0, 0.4)',
  shadowLifted: '0 6px 18px rgba(0, 0, 0, 0.5)',
  shadowDragging: '0 14px 30px rgba(0, 0, 0, 0.65)',
  shadowSheet: '0 -6px 24px rgba(0, 0, 0, 0.55)',
  shadowOverlay: '0 1px 4px rgba(0, 0, 0, 0.5)',
};

export type ColorScheme = 'light' | 'dark';
export const palettes: Record<ColorScheme, ThemeColors> = { light, dark };

export const radius = { small: 6, media: 8, control: 10, card: 14, sheet: 22, pill: 999 } as const;

// `shadowCard` is exposed to the CSS modules as `--shadow-card`.
export function cssVariableName(token: string): string {
  return `--${token.replace(/([A-Z])/g, '-$1').replace(/(\d)/g, '-$1').toLowerCase()}`;
}

export const themeStorageKey = 'bookclub.theme';
