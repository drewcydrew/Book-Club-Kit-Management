// The privacy policy shown at /privacy and linked from the app store listings. Edit the wording here; the page in
// src/components/privacy/policy-page.tsx only lays it out. Update `effectiveDate` whenever the policy changes.

export const operator = 'Convivial Technologies Pty Ltd';
export const contactEmail = 'andrewj@convivialtech.com.au';
export const effectiveDate = '31 December 2026';

const mail = { text: contactEmail, href: `mailto:${contactEmail}` };

// A run of text, or a link inside it.
export type Inline = string | { text: string; href: string };
export type Paragraph = string | Inline[];
export type Section = { heading: string; paragraphs?: Paragraph[]; bullets?: Paragraph[]; after?: Paragraph[] };

export const intro: Paragraph[] = [
  `This policy explains how ${operator} ("we", "us") handles personal information in Book Club Paradise, including the iOS and Android apps and the website at bookclubparadise.app. We follow the Australian Privacy Principles in the Privacy Act 1988 (Cth).`,
];

export const sections: Section[] = [
  {
    heading: 'Who we are',
    paragraphs: [
      `Book Club Paradise helps libraries plan book-club reading, schedules and the circulation of book club kits. ${operator} runs the service. Our customers are libraries. Library staff enter most of the information in the service, and we hold it on the library's behalf.`,
      ['Questions about this policy can be sent to ', mail, '.'],
    ],
  },
  {
    heading: 'Information we collect',
    bullets: [
      'Staff accounts: library staff sign in with an email address and password. We keep the email address, any display name and whether the address has been verified. Sign-in is handled by Google Firebase Authentication, and your password goes to Firebase, never to us.',
      'Library records: library staff enter the names and roles of the people who use their library\'s service, along with clubs, branches, meeting schedules, kit delivery addresses, the book catalogue, kit loans and reading plans.',
      'Book club members: members do not create an account. They join a club with a code from their library, choose or enter their name, and rank the books they would like to read. Other members of the club and the library\'s staff can see that name and those choices.',
      'On your device: the app keeps your sign-in or member session, the library you opened, and display choices such as the theme in your device\'s storage (local storage in a web browser). Removing the app or clearing your browser data deletes them.',
      'Technical information: like any online service, our servers receive your IP address when your device connects. We use it to deliver the service and keep it only briefly, in memory, to limit repeated wrong access codes and excessive book lookups.',
    ],
    after: [
      'We do not collect your location, contacts, photos or advertising identifiers. We do not use analytics, tracking or advertising, and we do not sell personal information.',
    ],
  },
  {
    heading: 'How we use information',
    paragraphs: ['We use personal information only to:'],
    bullets: [
      'run the service for libraries and their book clubs;',
      'sign people in and keep each library\'s information separate from every other library;',
      'look up book details and covers;',
      'keep the service secure and prevent misuse;',
      'respond to support requests and to questions about privacy.',
    ],
  },
  {
    heading: 'Who we share it with',
    paragraphs: ['We share personal information only with the service providers that run the service, and only as far as they need it:'],
    bullets: [
      'Google Firebase Authentication, which handles staff sign-in and stores account email addresses and passwords.',
      'Render, which hosts the website, the app\'s server and its database.',
      'ISBNdb, which provides book details. We send it ISBNs and book search terms, never personal information. Book cover images load directly from ISBNdb, so ISBNdb receives your device\'s IP address when it shows a cover.',
    ],
    after: [
      'Within a library, staff can see that library\'s records. Club members can see the names and choices of members of their own club. We may also disclose information when the law requires it.',
    ],
  },
  {
    heading: 'Overseas disclosure',
    paragraphs: [
      'Our service providers may store or process information outside Australia, including in the United States. We use providers that protect information with security measures appropriate to the service.',
    ],
  },
  {
    heading: 'How we protect information',
    paragraphs: [
      'Information travels over encrypted HTTPS connections. Access codes and member sessions are stored only as one-way hashes. The server lets each person reach only the libraries they belong to. No system is perfectly secure, but we take reasonable steps to protect personal information from misuse, loss and unauthorised access.',
    ],
  },
  {
    heading: 'Keeping and deleting information',
    paragraphs: [
      'We keep a library\'s information while the library uses Book Club Paradise. Library staff can remove people, clubs and other records at any time. When a library stops using the service, we delete its information on request.',
      'Library staff can delete their account at any time in Account settings. This deletes their sign-in, email address and name, and any library that only they can open. Libraries that other staff can open are kept, with the account removed from them.',
      'Book club members can delete their name, club memberships and votes in Account settings, or ask their library to. A final book ranking the club had already agreed is kept, and does not name them.',
      ['Deleted information can remain in our database backups until those backups expire. ', { text: 'How to delete your account', href: '/delete-account' }, ' has the steps, and what to do if you can\'t sign in.'],
      'The demonstration library contains fictional clubs and members.',
    ],
  },
  {
    heading: 'Access and correction',
    paragraphs: [
      ['You can ask to see or correct the personal information we hold about you by emailing ', mail, '. Your library may also be able to correct member records directly. We will respond within 30 days.'],
    ],
  },
  {
    heading: 'Reporting a concern',
    paragraphs: [
      ['Names that members enter can be seen by other members of their club. To report an offensive name or other content, use Report a concern in Account settings or email ', mail, '. We will respond within 2 business days. Library staff can remove a member and block them from rejoining with their old club code.'],
    ],
  },
  {
    heading: 'Children',
    paragraphs: [
      'Book Club Paradise is designed for libraries to run book clubs. We do not knowingly collect personal information directly from children under 13. If a library runs a club for children, the library manages that club\'s records.',
    ],
  },
  {
    heading: 'Complaints',
    paragraphs: [
      ['If you have a concern about how we have handled your personal information, please email ', mail, ' first and we will respond within 30 days. If you are not satisfied, you can complain to the Office of the Australian Information Commissioner at ', { text: 'oaic.gov.au', href: 'https://www.oaic.gov.au' }, '.'],
    ],
  },
  {
    heading: 'Changes to this policy',
    paragraphs: [
      'We may update this policy as the service changes. The current version is always published at bookclubparadise.app/privacy, with its effective date shown at the top.',
    ],
  },
];
