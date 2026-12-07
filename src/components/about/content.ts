import type { ImageSourcePropType } from 'react-native';

export type Screenshot = { source: ImageSourcePropType; width: number; height: number; alt: string };

// The screenshots show real catalogue titles and covers inside a fictional library, clubs and members. Regenerate them
// with scripts/about-screenshots/capture.ts.
export const screenshots = {
  scheduleGrid: {
    source: require('../../../assets/about/schedule-grid.webp'), width: 1440, height: 900,
    alt: 'The staff schedule grid showing a year of meetings for ten clubs, each with the assigned book cover and the club’s priority for that title.',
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
  clubCalendar: {
    source: require('../../../assets/about/club-calendar.webp'), width: 1280, height: 800,
    alt: 'A club’s schedule overview with monthly calendars marking pickup, meeting and return dates beside each book cover.',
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
  { icon: 'calendar', title: 'Meeting rules built in', text: 'Set each club’s cadence, meeting day and pickup timing once and reuse them every cycle.' },
  { icon: 'share', title: 'Exports and handouts', text: 'Share schedules as CSV or PDF, and print one-page handouts for each club.' },
] as const;

export const steps = [
  { title: 'Clubs rank their choices', text: 'Members rank titles from your catalogue, and club leaders finalise the group’s list.' },
  { title: 'Compare demand', text: 'See which books several clubs want, side by side, before you commit any kits.' },
  { title: 'Generate a schedule', text: 'Fill every meeting using preferences, reading history and kit availability, then adjust by hand.' },
  { title: 'Publish and share', text: 'Clubs see their dates and covers, and staff track pickups, returns and inspections.' },
];

export const features = [
  {
    tag: 'Gather', title: 'Hear from every club.', screenshot: screenshots.memberRanking, phone: true,
    text: 'Members rank the titles they would like to read, with covers, genres and vibes to help them choose. Autosave keeps their choices safe, or they can draft changes and save when ready. Club leaders review the group’s ranking and finalise it.',
  },
  {
    tag: 'Compare', title: 'See demand across all your clubs.', screenshot: screenshots.preferenceComparison, phone: false,
    text: 'Compare every club’s ranking side by side. Spot the titles several clubs want, see what each club has been assigned, and sort or hide rows and columns. Export the comparison as CSV, PDF or an HTML snapshot to share.',
  },
  {
    tag: 'Schedule', title: 'Turn preferences into a draft schedule.', screenshot: screenshots.scheduleGrid, phone: false,
    text: 'Generate a full year of meetings that respects reading history, kit availability, loan windows and turnaround. Prioritise clubs or kit utilisation, review each club’s fairness score, adjust any meeting, then save a draft and publish when you are ready.',
  },
  {
    tag: 'Track', title: 'Know where every kit is.', screenshot: screenshots.kitCalendar, phone: false,
    text: 'Manage titles, kits, copy counts, barcodes and genre and vibe labels. See each kit’s loans on a calendar, and record pickups, deliveries, returns and inspections so staff always know what is out and what is back.',
  },
  {
    tag: 'Share', title: 'Give members and clubs a clear view.', screenshot: screenshots.clubCalendar, phone: false,
    text: 'Every club gets a shareable schedule with calendars that mark pickup, meeting and return dates beside each book’s cover. Staff can also export schedules and one-page club handouts as PDF.',
  },
];
