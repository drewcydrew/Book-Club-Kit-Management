import { contactEmail, operator, type Paragraph, type Section } from './content';

// The page at /delete-account, which Google Play links to. Keep it in step with src/components/shell/delete-account.tsx.
const mail = { text: contactEmail, href: `mailto:${contactEmail}` };
const app = { text: 'bookclubparadise.app', href: '/' };

export const deletionIntro: Paragraph[] = [
  `You can delete your Book Club Paradise account, and the information held with it, at any time in the iOS and Android apps or on the website. Book Club Paradise is operated by ${operator}.`,
];

export const deletionSections: Section[] = [
  {
    heading: 'Library staff: delete your account',
    bullets: [
      ['Open the app, or go to ', app, ', and sign in.'],
      'Choose the person icon at the top right to open Account settings.',
      'Under Delete account, choose Delete account and review what will be deleted.',
      'Enter your password, type DELETE, and choose Permanently delete account.',
    ],
    after: ['Your account is deleted straight away. This cannot be undone.'],
  },
  {
    heading: 'Book club members: delete your details',
    paragraphs: ['Members do not have an account, but can delete the name and votes held about them.'],
    bullets: [
      ['Open the app, or go to ', app, ', on a device where you have joined your club.'],
      'Choose the person icon at the top right to open Account settings.',
      'Choose Delete my details, then Permanently delete my details.',
    ],
  },
  {
    heading: 'What is deleted',
    bullets: [
      'Staff: your sign-in, email address and name, your demo library, and any library that only you can open, including its catalogue, clubs, members, votes, schedules and loans.',
      'Members: your name, club memberships, book choices and votes in that library, and your sign-in on every device.',
    ],
  },
  {
    heading: 'What is kept',
    bullets: [
      'Libraries that other staff can open, with their records. Your account is removed from them.',
      'Clubs and their schedules, and any final book ranking a club had already agreed. These do not name you.',
      'Copies in our database backups, until those backups expire.',
    ],
  },
  {
    heading: 'If you can’t sign in',
    paragraphs: [
      ['Staff can email ', mail, ' from the address they sign in with and ask us to delete the account. Members can ask their library, or email us. We will respond within 30 days.'],
    ],
  },
];
