import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { navItems, splitTabs } from '../src/components/shell/nav-items';
import { cssVariableName, palettes, themeStorageKey, type ThemeColors } from '../src/theme/tokens';

const src = path.resolve(__dirname, '..', 'src');

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

type Token = keyof ThemeColors;
const panels: Token[] = ['background', 'surface', 'sunken', 'raised'];
const textPairs: [Token, Token][] = [
  ...(['text', 'muted', 'primaryText', 'purpleText', 'warningText', 'dangerText', 'successText'] as Token[])
    .flatMap((color) => panels.map((panel): [Token, Token] => [color, panel])),
  ['text', 'hover'], ['muted', 'coverBackground'], ['text', 'primarySoft'], ['muted', 'primarySoft'],
  ['onPrimary', 'primary'], ['onPrimary', 'primaryHover'], ['onYellow', 'yellow'], ['onDanger', 'danger'],
  ['primaryText', 'primarySoft'], ['warningText', 'warningSoft'], ['dangerText', 'dangerSoft'], ['successText', 'successSoft'],
  ['onMarkerReady', 'markerReady'], ['onMarkerMeeting', 'markerMeeting'], ['onMarkerDue', 'markerDue'],
];
const shapePairs: [Token, Token][] = (['controlBorder', 'markerReady', 'markerMeeting', 'markerDue', 'series1', 'series2', 'series3', 'series4', 'series5', 'series6'] as Token[])
  .map((color) => [color, 'surface']);

for (const [scheme, colors] of Object.entries(palettes)) {
  test(`${scheme} theme keeps text and controls readable`, () => {
    for (const [pairs, minimum] of [[textPairs, 4.5], [shapePairs, 3]] as const) {
      for (const [front, back] of pairs) {
        const ratio = contrast(colors[front], colors[back]);
        assert.ok(ratio >= minimum, `${front} on ${back} is ${ratio.toFixed(2)}:1, below ${minimum}:1`);
      }
    }
  });
}

test('the page shown before the app loads matches the theme', () => {
  const html = fs.readFileSync(path.resolve(src, '..', 'public', 'index.html'), 'utf8');
  for (const [scheme, colors] of Object.entries(palettes)) {
    const rule = new RegExp(`\\[data-theme='${scheme}'\\] \\{[^}]*background: ([^;]+);`).exec(html);
    assert.equal(rule?.[1], colors.background);
  }
  assert.ok(html.includes(`localStorage.getItem('${themeStorageKey}')`));
});

function sourceFiles(folder: string): string[] {
  return fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    return entry.isDirectory() ? sourceFiles(full) : /\.(tsx?|css)$/.test(entry.name) ? [full] : [];
  });
}

// The About page has its own always-light palette.
const appFiles = ['app', 'components', 'state'].flatMap((folder) => sourceFiles(path.join(src, folder)))
  .filter((file) => !file.includes(`${path.sep}about${path.sep}`) && path.basename(file) !== 'about.tsx');

test('screens take their colours from the theme', () => {
  const found = appFiles.flatMap((file) => fs.readFileSync(file, 'utf8').split('\n').flatMap((line, index) =>
    /['"\s:(]#[0-9a-f]{3,8}\b|rgba?\(/i.test(line) ? [`${path.relative(src, file)}:${index + 1}`] : []));
  assert.deepEqual(found, []);
});

test('screens use the themed text, input and spinner', () => {
  const found = appFiles.filter((file) => !['text.tsx', 'ui.tsx', 'spinner.tsx'].includes(path.basename(file))).filter((file) => {
    const imported = /import \{([^}]*)\} from ['"]react-native['"]/.exec(fs.readFileSync(file, 'utf8'))?.[1] ?? '';
    return /\b(Text|TextInput|ActivityIndicator|Button)\b/.test(imported);
  });
  assert.deepEqual(found.map((file) => path.relative(src, file)), []);
});

// On web, Pressable drops the click handler Link gives it, so the browser reloads the app and the selected member is lost.
test('in-app links do not wrap another control', () => {
  const found = appFiles.filter((file) => /<Link\b[^>]*\basChild\b/.test(fs.readFileSync(file, 'utf8')));
  assert.deepEqual(found.map((file) => path.relative(src, file)), []);
});

test('stylesheets only use variables the theme provides', () => {
  const provided = new Set(Object.keys(palettes.light).map(cssVariableName));
  for (const file of appFiles.filter((name) => name.endsWith('.css'))) {
    for (const [, name] of fs.readFileSync(file, 'utf8').matchAll(/var\((--[\w-]+)/g)) assert.ok(provided.has(name), `${path.basename(file)} uses ${name}`);
  }
});

test('phone navigation keeps every page reachable', () => {
  const guest = navItems({ hasPerson: false, member: false, signedIn: false, hasService: true });
  assert.deepEqual(guest.map((item) => item.label), ['Home', 'Club schedule']);
  const member = splitTabs(navItems({ hasPerson: true, member: true, signedIn: false, hasService: true }));
  assert.deepEqual(member.tabs.map((item) => item.label), ['Home', 'Preferences', 'Schedule', 'Club schedule']);
  assert.equal(member.more.length, 0);
  const all = navItems({ hasPerson: true, member: false, signedIn: true, hasService: true });
  const staff = splitTabs(all);
  assert.deepEqual(staff.tabs.map((item) => item.label), ['Home', 'Preferences', 'Schedule', 'Circulation']);
  assert.equal(staff.tabs.length + staff.more.length, all.length);
});
