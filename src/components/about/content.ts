import type { ImageSourcePropType } from 'react-native';

export type Screenshot = { source: ImageSourcePropType; width: number; height: number; alt: string };
export type LoopVideoSource = { webm: string; mp4: string };
export type Feature = { tag: string; title: string; text: string; screenshot: Screenshot; phone: boolean; video?: LoopVideoSource };

// The screenshots show real catalogue titles and covers inside a fictional library, clubs and members. Regenerate them
// with scripts/about-screenshots/capture.ts.
export const screenshots = {
  // The poster for the promo video at the top of the page, which also describes it: the video plays muted.
  // The video is edited in DaVinci Resolve from the marketing recording; the poster is its opening title card.
  promoVideo: {
    source: require('../../../assets/about/promo-hero-poster.webp'), width: 1280, height: 720,
    alt: 'A short silent video: quick glimpses of the app, then title cards and screen recordings showing members ranking books, staff comparing what every club wants to read, a schedule with a flagged kit clash and a book traced across clubs, kit loan calendars, and ready-to-send PDF schedules for several clubs, with captions on screen.',
  },
  // The poster for the schedule video, which also describes it: the video itself has no audio or captions.
  scheduleHighlight: {
    source: require('../../../assets/about/schedule-highlight-poster.webp'), width: 1280, height: 800,
    alt: 'A short silent video: a flagged meeting is opened to show a turnaround warning, then its title is highlighted and a line traces that book through the schedules of five clubs.',
  },
  preferenceComparison: {
    source: require('../../../assets/about/preference-comparison.webp'), width: 1440, height: 900,
    alt: 'The preference comparison grid with a row for each title and a column for each club, showing every club’s ranking and assigned month.',
  },
  kitCalendar: {
    source: require('../../../assets/about/kit-calendar.webp'), width: 1440, height: 900,
    alt: 'A kit’s twelve-month calendar with coloured bars showing the days it is out on loan.',
  },
  memberRanking: {
    source: require('../../../assets/about/member-ranking.webp'), width: 780, height: 1688,
    alt: 'A member’s phone screen showing their ranked book choices as numbered covers.',
  },
  // The poster for the share video, which also describes it: the video itself has no audio or captions.
  clubShareVideo: {
    source: require('../../../assets/about/club-calendar.webp'), width: 1280, height: 800,
    alt: 'A short silent video: staff copy a club’s shareable schedule link, scroll the overview calendars with each book cover, then export the compact PDF to send to the club.',
  },
  // The poster for the preference video, which also describes it: the video itself has no audio or captions.
  preferenceDemoVideo: {
    source: require('../../../assets/about/preference-demo-poster.webp'), width: 1280, height: 800,
    alt: 'A short silent video: a member ranks book covers in their choices, then staff sort the preference grid by one club’s ranking to compare demand across clubs.',
  },
} satisfies Record<string, Screenshot>;

export const hume = {
  logo: require('../../../assets/Hume Libraries Logo - White Background.png'),
  logoRatio: 3171 / 1086,
  // Wording needs the library's approval before it goes live.
  line: 'Developed with Hume Libraries',
};

export const benefits = [
  { icon: 'ranking', title: 'Ranked choices', text: 'Every club ranks the books it wants to read, so schedules start from real preferences.' },
  { icon: 'kit', title: 'Kit availability', text: 'Schedules respect copies, loan dates and turnaround, so a kit is never double-booked.' },
  { icon: 'calendar', title: 'Meeting rules built in', text: 'Set each club’s cadence, meeting day and pickup timing once and reuse them in every plan.' },
  { icon: 'share', title: 'Exports and handouts', text: 'Share schedules as CSV or PDF, and print one-page handouts for each club.' },
] as const;

export const steps = [
  { title: 'Clubs rank their choices', text: 'Members rank titles from your catalogue, and club leaders finalise the group’s list.' },
  { title: 'Compare demand', text: 'See which books several clubs want, side by side, before you commit any kits.' },
  { title: 'Generate a schedule', text: 'Fill every meeting using preferences, reading history and kit availability, then adjust by hand.' },
  { title: 'Publish and share', text: 'Clubs see their dates and covers, and staff track pickups, returns and inspections.' },
];

// Served from public/media. Bump the version when the video is re-recorded so browsers fetch the new file.
export const scheduleVideo: LoopVideoSource = { webm: '/media/schedule-highlight.webm?v=1', mp4: '/media/schedule-highlight.mp4?v=1' };
export const shareVideo: LoopVideoSource = { webm: '/media/club-share.webm?v=1', mp4: '/media/club-share.mp4?v=1' };
export const preferenceVideo: LoopVideoSource = { webm: '/media/preference-demo.webm?v=1', mp4: '/media/preference-demo.mp4?v=1' };
export const promoVideo: LoopVideoSource = { webm: '/media/promo-hero.webm?v=4', mp4: '/media/promo-hero.mp4?v=4' };

export const features: Feature[] = [
  {
    tag: 'Gather', title: 'Hear from every club.', screenshot: screenshots.memberRanking, phone: true,
    text: 'Members rank the titles they would like to read, with covers, genres and vibes to help them choose. Autosave keeps their choices safe, or they can draft changes and save when ready. Club leaders review the group’s ranking and finalise it.',
  },
  {
    tag: 'Compare', title: 'See demand across all your clubs.', screenshot: screenshots.preferenceDemoVideo, phone: false, video: preferenceVideo,
    text: 'Compare every club’s ranking side by side. Spot the titles several clubs want, see what each club has been assigned, and sort or hide rows and columns. Export the comparison as CSV, PDF or an HTML snapshot to share.',
  },
  {
    tag: 'Schedule', title: 'Turn preferences into a draft schedule.', screenshot: screenshots.scheduleHighlight, phone: false, video: scheduleVideo,
    text: 'Generate a full year of meetings that respects reading history, kit availability, loan windows and turnaround. Prioritise clubs or kit utilisation, review each club’s fairness score, adjust any meeting, then save a draft and publish when you are ready. If a loan looks tight, open it to see why, then highlight its title to trace it through every club’s schedule.',
  },
  {
    tag: 'Track', title: 'Know where every kit is.', screenshot: screenshots.kitCalendar, phone: false,
    text: 'Manage titles, kits, copy counts, barcodes and genre and vibe labels. See each kit’s loans on a calendar, and record pickups, deliveries, returns and inspections so staff always know what is out and what is back.',
  },
  {
    tag: 'Share', title: 'Give members and clubs a clear view.', screenshot: screenshots.clubShareVideo, phone: false, video: shareVideo,
    text: 'Every club gets a shareable schedule with calendars that mark pickup, meeting and return dates beside each book’s cover. Staff can also export schedules and one-page club handouts as PDF.',
  },
];
