// The six store images, in store order. Crops are measured in the source's own units: app points for the captures
// (iPhone 414 x 896, iPad 1032 x 1376), and PDF points for the printed page (595 x 842).
// Layout numbers are in the image's design pixels: iPad 2064 x 2752, iPhone 1242 wide (scaled to each output size).
export type Device = 'iphone' | 'ipad';
export type Scene = {
  name: string; label: string; icon: string;
  headline: [string, string] | Record<Device, [string, string]>;
  sub: Record<Device, string>;
} & Record<Device, string>;

// The width of each source, in the units its crops use.
const UNITS: Record<string, number> = { iphone: 414, ipad: 1032, pdf: 1786 / 3 };
const svg = (body: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/** A region [x, y, w, h] of a capture such as 'ipad/schedule', shown `width` px wide. */
const crop = (source: string, [x, y, w, h]: number[], width: number) => {
  const s = width / w;
  return `<div class="crop" style="width:${width}px;height:${h * s}px"><img src="../captures/${source}.png" alt="" style="width:${UNITS[source.split('/')[0]] * s}px;left:${-x * s}px;top:${-y * s}px"></div>`;
};
const STATUS = '<div class="status"><span>9:41</span><svg viewBox="0 0 78 20" fill="#111"><rect x="0" y="12" width="4" height="7" rx="1"/><rect x="6" y="9" width="4" height="10" rx="1"/><rect x="12" y="5" width="4" height="14" rx="1"/><rect x="18" y="1" width="4" height="18" rx="1"/><path d="M39 4c3.600 0 6.900 1.400 9.300 3.700l1.700-1.800A15.800 15.800 0 0 0 39 1.500 15.800 15.800 0 0 0 28 5.900l1.700 1.800A13.400 13.400 0 0 1 39 4zm0 5.300c2.200 0 4.200.800 5.700 2.200l1.700-1.800A10.800 10.800 0 0 0 39 6.800c-2.900 0-5.500 1.100-7.400 2.900l1.700 1.800A8.300 8.300 0 0 1 39 9.300zm0 5c-1.400 0-2.700.600-3.600 1.400L39 19.500l3.600-3.800a5.200 5.200 0 0 0-3.600-1.400z"/><rect x="54.500" y="2.500" width="20" height="15" rx="4" fill="none" stroke="#111" stroke-opacity=".45"/><rect x="56.500" y="4.500" width="16" height="11" rx="2.500"/></svg></div>';
/** A framed device showing a whole capture. */
const frame = (device: Device, name: string) => device === 'ipad'
  ? `<div class="device" style="left:218px;top:850px"><div class="screen">${STATUS}${crop(`ipad/${name}`, [0, 0, 1032, 1376], 1560)}</div></div>`
  : `<div class="device" style="left:92px;top:716px"><div class="screen">${STATUS}${crop(`iphone/${name}`, [0, 0, 414, 896], 1010)}</div></div>`;
const callout = (inner: string, style: string) => `<div class="callout" style="${style}">${inner}</div>`;
const tag = (text: string, style: string) => `<div class="tag" style="${style}">${text}</div>`;

export const scenes: Scene[] = [
  {
    name: 'schedule', label: 'Schedule',
    icon: svg('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>'),
    headline: { ipad: ['A year of book clubs,', 'scheduled in one tap'], iphone: ['A year of book clubs,', 'scheduled in one tap'] },
    sub: {
      ipad: 'Every club\u2019s books, meetings and kits for the year, worked out from what members want to read.',
      iphone: 'Books, meetings and kits for every club.',
    },
    ipad: frame('ipad', 'schedule')
      + callout(crop('ipad/generate-options', [180, 738, 852, 422], 1400), 'left:120px;top:1790px;transform:rotate(-1deg)')
      + tag('Fair for every club', 'right:130px;top:1720px;transform:rotate(2.5deg)'),
    iphone: frame('iphone', 'schedule')
      + callout(crop('iphone/generate-options', [8, 330, 398, 296], 1050), 'left:46px;top:1830px;transform:rotate(-1.5deg)')
      + tag('Fair for every club', 'right:56px;top:1770px;transform:rotate(2.5deg)'),
  },
  {
    name: 'vote', label: 'Vote',
    icon: svg('<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>'),
    headline: ['Every member', 'gets a say'],
    sub: {
      ipad: 'Members browse the shortlist, read about each book and rank their favourites, from any phone or computer.',
      iphone: 'Members rank the books they want to read.',
    },
    ipad: frame('ipad', 'rank-ranking')
      + callout(crop('ipad/rank-details', [136, 392, 760, 596], 1300), 'right:70px;top:1700px;transform:rotate(1.5deg)')
      + tag('Read before you rank', 'left:150px;top:1640px;transform:rotate(-2deg)'),
    iphone: frame('iphone', 'rank-ranking')
      + callout(crop('iphone/rank-details', [22, 40, 370, 345], 760), 'right:44px;top:1560px;transform:rotate(2deg)')
      + tag('Read before you rank', 'left:60px;top:2520px;transform:rotate(-2deg)'),
  },
  {
    name: 'compare', label: 'Compare',
    icon: svg('<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>'),
    headline: { ipad: ['See what every club', 'wants to read'], iphone: ['See what every club', 'wants to read'] },
    sub: {
      ipad: 'Compare every club\u2019s rankings side by side, and see which titles are in demand across the library.',
      iphone: 'Every club\u2019s rankings, side by side.',
    },
    ipad: frame('ipad', 'compare')
      + callout(crop('ipad/compare-demand', [192, 230, 840, 440], 1500), 'left:240px;top:1760px;transform:rotate(-1deg)')
      + tag('Title demand at a glance', 'right:150px;top:1700px;transform:rotate(2.5deg)'),
    iphone: frame('iphone', 'compare')
      + callout(crop('iphone/compare-demand', [6, 162, 402, 320], 900), 'right:40px;top:1700px;transform:rotate(1.5deg)')
      + tag('Title demand at a glance', 'left:60px;top:1640px;transform:rotate(-2deg)'),
  },
  {
    name: 'clashes', label: 'Clashes',
    icon: svg('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>'),
    headline: ['Clashes caught', 'before they happen'],
    sub: {
      ipad: 'Kits need time to come back and be checked. Any meeting that breaks the rules is flagged, with the reason.',
      iphone: 'See what\u2019s wrong, and which meetings to change.',
    },
    ipad: frame('ipad', 'clash-grid')
      + callout(crop('ipad/clash-why', [188, 1186, 840, 176], 1640), 'left:186px;top:1820px;transform:rotate(-1deg)')
      + tag('Flagged, with the reason', 'right:150px;top:1760px;transform:rotate(2.5deg)'),
    iphone: frame('iphone', 'clash-why')
      + tag('Flagged, with the reason', 'right:56px;top:1560px;transform:rotate(2.5deg)'),
  },
  {
    name: 'kits', label: 'Kits',
    icon: svg('<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.730l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.730z"/><path d="M12 22V12"/><path d="m3.300 7 7.703 4.734a2 2 0 0 0 1.994 0L20.700 7"/><path d="m7.500 4.270 9 5.150"/>'),
    headline: ['Know where every', 'kit is'],
    sub: {
      ipad: 'Follow each kit from pickup to return, month by month, and run the desk as kits go out and come back.',
      iphone: 'Every kit\u2019s loans, month by month.',
    },
    ipad: frame('ipad', 'kits-calendar')
      + callout(crop('ipad/desk', [188, 96, 844, 380], 1560), 'left:226px;top:1900px;transform:rotate(-1deg)')
      + tag('Out, back and checked', 'right:170px;top:1836px;transform:rotate(2deg)'),
    iphone: frame('iphone', 'kits-calendar')
      + callout(crop('iphone/desk-kit', [8, 424, 398, 332], 1060), 'left:46px;top:1660px;transform:rotate(-1.5deg)')
      + tag('Out, back and checked', 'right:56px;top:1600px;transform:rotate(2.5deg)'),
  },
  {
    name: 'members', label: 'Members',
    icon: svg('<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/>'),
    headline: ['Every club\u2019s year,', 'ready to share'],
    sub: {
      ipad: 'Members see their club\u2019s books and meetings on any device, and the whole year prints on a single page.',
      iphone: 'On any phone, or on one printed page.',
    },
    ipad: frame('ipad', 'member-overview')
      + callout(crop('pdf/c1', [0, 0, 1786 / 3, 842], 820), 'right:60px;top:1460px;transform:rotate(2deg);padding:18px')
      + tag('The year on one page', 'right:520px;top:2560px;transform:rotate(-2deg)'),
    iphone: frame('iphone', 'member-overview')
      + callout(crop('pdf/c1', [0, 0, 1786 / 3, 420], 760), 'right:44px;top:1720px;transform:rotate(2deg);padding:16px')
      + tag('The year on one page', 'left:60px;top:2520px;transform:rotate(-2deg)'),
  },
];
