import { cadenceLabel } from './cadence';
import { clubDefinitionHeaders, skippedMonthNames } from './club-export';
import { clubRuleCells } from './club-import';
import { csvCell } from './csv';
import { today } from './dates';
import { clubDefaults, newSetup, setupLimits, setupSteps, stepProblem, wholeNumber, type SetupBook, type SetupClub, type SetupDraft } from './library-setup';
import { id } from './logic';
import { meetingOccurrences, meetingWeekdays } from './meeting-rule';
import { dayText, monthText, readDay, readMonth, unclear } from './spreadsheet-dates';
import { starterTitles } from './starter-titles';
import { notTemplate } from './template-file';
import { writeXlsx, type NewSheet, type Sheet, type SheetRow, type Workbook } from './xlsx';

// The spreadsheet a new library can be created from. It is downloaded filled in with the demo library's details, as an
// Excel workbook or a CSV, then edited and read back as a setup to review. template-file.ts opens the edited file.

type Column = { name: string; required?: boolean; help: string };
const [clubColumn, occurrenceColumn, weekdayColumn, repeatsColumn, pickupColumn, skippedColumn] = clubDefinitionHeaders;

const librarySettings = {
  name: { name: 'Library name', required: true, help: 'What members will see.' },
  loanDays: { name: 'Loan length (days)', help: `How long a kit is usually borrowed for, 1 to ${setupLimits.days}. Blank means 28.` },
  bufferDays: { name: 'Days between loans', help: `Time to check a kit before it goes out again, 0 to ${setupLimits.days}. Blank means 3.` },
} satisfies Record<string, Column>;
const branchColumns = {
  branch: { name: 'Branch', required: true, help: 'The places that keep your book kits, one on each row. You need at least one.' },
} satisfies Record<string, Column>;
const bookColumns = {
  name: { name: 'Title', required: true, help: 'List each book once. It becomes one kit; you can add more kits later.' },
  author: { name: 'Author', required: true, help: 'The author’s name.' },
  isbn: { name: 'ISBN', help: '10 or 13 digits, used to find the cover. Hyphens are fine. Can be blank.' },
  copies: { name: 'Copies', required: true, help: 'How many copies are in the kit.' },
  branch: { name: 'Branch', help: 'One of your branches. Blank means the first one.' },
  pages: { name: 'Pages', help: 'A number, or blank.' },
  genres: { name: 'Genres', help: 'Anything that helps members choose, or blank.' },
} satisfies Record<string, Column>;
const clubColumns = {
  name: { name: clubColumn, required: true, help: 'A different name for each club.' },
  size: { name: 'Members', required: true, help: 'About how many people are in the club.' },
  branch: { name: 'Branch', help: 'One of your branches. Blank means the first one.' },
  meetingOccurrence: { name: occurrenceColumn, required: true, help: 'Which week of the month it meets: 1st, 2nd, 3rd, 4th or Last.' },
  meetingWeekday: { name: weekdayColumn, required: true, help: 'Which day it meets, such as Monday.' },
  cadence: { name: repeatsColumn, help: 'Monthly or Every 6 weeks. Blank means Monthly.' },
  pickupOffsetDays: { name: pickupColumn, help: 'When the next kit is picked up, counted from the previous meeting: -7 is a week before it, 0 is the same day, 7 is a week after. Blank means -7.' },
  skipMonths: { name: skippedColumn, help: 'Months with no meeting, such as Jan; Dec. Blank means none.' },
  address: { name: 'Delivery address', help: 'Where to deliver kits. Blank means the club picks them up.' },
} satisfies Record<string, Column>;
const planSettings = {
  name: { name: 'Plan name', help: 'A name for these dates, such as 2027 book clubs.' },
  startMonth: { name: 'First month', help: 'Such as February 2027. Clear both months to set dates later.' },
  endMonth: { name: 'Last month', help: 'Such as January 2028. A plan can cover two years at most.' },
  openVoting: { name: 'Open voting now', help: 'Yes or No. Voting needs at least one book and one club.' },
  deadline: { name: 'Voting deadline', help: 'The last day members can vote, such as 17 January 2027.' },
} satisfies Record<string, Column>;

const names = { library: 'Library', branches: 'Branches', books: 'Books', clubs: 'Clubs', plan: 'Dates and voting' } as const;
const helpName = 'How to use this';
const settingHeadings = ['Setting', 'Value'];

// The demo library's details, from server/src/demo-library.js. tests/setup-template.test.ts checks they agree.
const club = (name: string, branch: string, size: number, meetingWeekday: SetupClub['meetingWeekday'], meetingOccurrence: SetupClub['meetingOccurrence'], pickupOffsetDays: number, address = '') =>
  ({ ...clubDefaults, name, branch, size, meetingWeekday, meetingOccurrence, pickupOffsetDays, address });
export const exampleLibrary = {
  name: 'Harbour Library', loanDays: 42, bufferDays: 7, branches: ['Central', 'West', 'Riverside'], copies: 10,
  isbns: [
    '9781804941430', '9781035053827', '9780008511685', '9781250843937', '9781922790859', '9781460712757',
    '9780143779957', '9781761264542', '9781804991800', '9781923135871', '9781761470974', '9780593320648',
    '9781398516403', '9781804940204', '9780063049581', '9781761262197', '9781984818379', '9781922930484',
    '9781529384727', '9781923022829', '9780349435497', '9781786892737', '9781399624046', '9780063571778',
  ],
  clubs: [
    club('Harbour Readers', 'Central', 10, 1, 1, -2),
    club('Westside Page Turners', 'West', 9, 3, 2, 0),
    club('Riverside Reading Circle', 'Riverside', 10, 4, 3, -3),
    club('Lantern Lane Lit Club', 'Central', 8, 2, 4, 0, 'Lantern Lane community centre'),
    club('Evening Chapter', 'West', 10, 3, -1, -1),
  ],
};

const label = <T extends number>(items: { value: T; label: string }[], value: T) => items.find((item) => item.value === value)!.label;
const choices = (items: string[]) => `"${items.join(',')}"`;

function templateSheets(day: string): NewSheet[] {
  const { plan } = newSetup(day);
  const { name, loanDays, bufferDays, branches, clubs, copies, isbns } = exampleLibrary;
  const books = isbns.map((isbn) => starterTitles.find((title) => title.isbn === isbn)!);
  const branchList = `${names.branches}!$A$2:$A$${setupLimits.branches + 1}`;
  const dropdowns = (columns: Record<string, Column>, limit: number, sources: Record<string, string>) =>
    Object.entries(sources).map(([key, source]) => ({ column: Object.keys(columns).indexOf(key), lastRow: limit + 1, source }));
  const headings = (columns: Record<string, Column>) => Object.values(columns).map((column) => column.name);
  return [
    { name: names.library, widths: [24, 40], headingRow: 0, rows: [settingHeadings,
      [librarySettings.name.name, name], [librarySettings.loanDays.name, loanDays], [librarySettings.bufferDays.name, bufferDays]] },
    { name: names.branches, widths: [32], textColumns: [0], headingRow: 0, rows: [headings(branchColumns), ...branches.map((branch) => [branch])] },
    { name: names.books, widths: [40, 28, 17, 9, 16, 9, 20], textColumns: [0, 1, 2, 6], headingRow: 0,
      dropdowns: dropdowns(bookColumns, setupLimits.books, { branch: branchList }),
      rows: [headings(bookColumns), ...books.map((book, index) => [book.name, book.author, book.isbn, copies, branches[index % branches.length], book.pages, book.genres])] },
    { name: names.clubs, widths: [30, 10, 16, 25, 22, 16, 20, 20, 34], textColumns: [0, 7, 8], headingRow: 0,
      dropdowns: dropdowns(clubColumns, setupLimits.clubs, { branch: branchList, meetingOccurrence: choices(meetingOccurrences.map((item) => item.label)),
        meetingWeekday: choices(meetingWeekdays.map((item) => item.label)), cadence: choices([cadenceLabel(1), cadenceLabel(2)]) }),
      rows: [headings(clubColumns), ...clubs.map((item) => [item.name, item.size, item.branch, label(meetingOccurrences, item.meetingOccurrence),
        label(meetingWeekdays, item.meetingWeekday), cadenceLabel(item.cadence), item.pickupOffsetDays, skippedMonthNames(item.skipMonths), item.address])] },
    { name: names.plan, widths: [24, 28], textColumns: [1], headingRow: 0, dropdowns: [{ column: 1, firstRow: 5, lastRow: 5, source: choices(['Yes', 'No']) }],
      rows: [settingHeadings, [planSettings.name.name, plan.name], [planSettings.startMonth.name, monthText(plan.startMonth)], [planSettings.endMonth.name, monthText(plan.endMonth)],
        [planSettings.openVoting.name, plan.openVoting ? 'Yes' : 'No'], [planSettings.deadline.name, dayText(plan.deadline)]] },
  ];
}

const columnHelp: [string, Record<string, Column>][] = [
  [names.library, librarySettings], [names.branches, branchColumns], [names.books, bookColumns], [names.clubs, clubColumns], [names.plan, planSettings],
];
const helpRows = [['Part', 'Column or setting', 'Needed?', 'What to enter'],
  ...columnHelp.flatMap(([part, columns]) => Object.values(columns).map((column) => [part, column.name, column.required ? 'Yes' : '', column.help]))];

export function templateXlsx(day = today()): Uint8Array {
  const steps = [
    ['This template is filled in with an example library.'],
    ['1. Replace the details on each sheet with your own. The sheets are along the bottom.'],
    ['2. Delete any example rows you don’t need. Books and Clubs can be left empty.'],
    ['3. Keep the sheet names, and the headings in the first row of each, as they are.'],
    ['4. Save the file, then choose it on the page where you downloaded this template.'],
    ['Nothing is created until you’ve checked it there. If something isn’t right, you’ll see which row to fix.'],
    [],
  ];
  return writeXlsx([{ name: helpName, widths: [22, 27, 10, 110], headingRow: steps.length, rows: [...steps, ...helpRows] }, ...templateSheets(day)]);
}

// A CSV holds one table, so each sheet becomes a section under its name in square brackets.
export function templateCsv(day = today()): string {
  const line = (cells: (string | number)[]) => cells.map(csvCell).join(',');
  // Excel shortens a 13-digit number when it saves a CSV. A hyphen keeps an ISBN as text.
  const keepIsbn = (cell: string | number) => typeof cell === 'string' ? cell.replace(/^(97[89])(\d{10})$/, '$1-$2') : cell;
  const steps = [
    'This template is filled in with an example library.',
    'Replace the details under each [heading] with your own. Delete any example rows you don’t need.',
    'Keep the [headings], and the column names under them, as they are. Help for each column is at the bottom.',
    'Save it as a CSV, then choose it on the page where you downloaded this template.',
  ];
  const section = (name: string, rows: (string | number)[][]) => ['', line([`[${name}]`]), ...rows.map((cells) => line(cells.map(keepIsbn)))];
  return `﻿${[...steps.map((step) => line([step])), ...templateSheets(day).flatMap((sheet) => section(sheet.name, sheet.rows)), ...section(helpName, helpRows)].join('\r\n')}\r\n`;
}

function validIsbn(isbn: string): boolean {
  if (/^\d{13}$/.test(isbn)) return [...isbn].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0) % 10 === 0;
  return /^\d{9}[\dX]$/.test(isbn) && [...isbn].reduce((total, digit, index) => total + (digit === 'X' ? 10 : Number(digit)) * (10 - index), 0) % 11 === 0;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const cellAt = (row: SheetRow, index: number) => (row.cells[index] ?? '').trim();
const filledRows = (sheet?: Sheet) => sheet?.rows.filter((row) => row.cells.some((cell) => cell.trim())) ?? [];
// Finds a repeated name, and says which row it was on first.
function repeats() {
  const rows = new Map<string, number>();
  return (text: string, row: number) => {
    const first = rows.get(text.toLowerCase());
    if (first === undefined) rows.set(text.toLowerCase(), row);
    return first;
  };
}

export type TemplateResult = { draft: SetupDraft; problems: string[]; ignored: string[] };

// Turns an edited template into a setup ready to review. Everything wrong with it is listed at once. Anything that
// wasn't recognised is in `ignored`, in case it was meant to count.
export function readTemplate(file: Workbook, day = today()): TemplateResult {
  const problems: string[] = [];
  const ignored: string[] = [];
  const parts = Object.values(names);
  if (!file.sheets.some((sheet) => parts.some((name) => same(name, sheet.name)))) throw new Error(notTemplate);
  for (const sheet of file.sheets) if (![...parts, helpName].some((name) => same(name, sheet.name)) && filledRows(sheet).length) ignored.push(`everything in “${sheet.name}”`);

  function findSheet(name: string): Sheet | undefined {
    const matches = file.sheets.filter((sheet) => same(sheet.name, name));
    if (!matches.length) problems.push(`${name}: this part is missing. Put it back under that name, even if there’s nothing in it.`);
    if (matches.length > 1) problems.push(`${name}: this part is there twice. Keep one.`);
    return matches[0];
  }
  // Columns are found by their names, so they can be in any order.
  function readTable<Key extends string>(name: string, columns: Record<Key, Column>): { row: number; cells: Record<Key, string> }[] {
    const [header, ...rows] = filledRows(findSheet(name));
    if (!header) return [];
    const keys = Object.keys(columns) as Key[];
    const positions = new Map(keys.map((key) => [key, header.cells.findIndex((cell) => same(cell, columns[key].name))]));
    const missing = keys.filter((key) => columns[key].required && positions.get(key)! < 0);
    if (missing.length) {
      problems.push(`${name}, row ${header.row}: this row should have the column names, but ${missing.map((key) => `“${columns[key].name}”`).join(', ')} ${missing.length === 1 ? 'is' : 'are'} missing.`);
      return [];
    }
    header.cells.forEach((cell, index) => {
      if (!cell.trim() || [...positions.values()].includes(index)) return;
      if (keys.some((key) => same(cell, columns[key].name))) problems.push(`${name}, row ${header.row}: there are two “${cell.trim()}” columns. Keep one.`);
      else ignored.push(`the “${cell.trim()}” column in ${name}`);
    });
    return rows.map((row) => ({ row: row.row, cells: Object.fromEntries(keys.map((key) => [key, cellAt(row, positions.get(key)!)])) as Record<Key, string> }))
      .filter((row) => keys.some((key) => row.cells[key]));
  }
  // Settings are one to a row, also in any order. `at` says where one is.
  function readSettings<Key extends string>(name: string, settings: Record<Key, Column>) {
    const keys = Object.keys(settings) as Key[];
    const values = Object.fromEntries(keys.map((key) => [key, ''])) as Record<Key, string>;
    const rows = new Map<Key, number>();
    for (const row of filledRows(findSheet(name))) {
      const text = cellAt(row, 0);
      if (settingHeadings.every((heading, index) => same(cellAt(row, index), heading))) continue;
      const key = keys.find((item) => same(text, settings[item].name));
      if (!key) ignored.push(`“${text || cellAt(row, 1)}” in ${name}`);
      else if (rows.has(key)) problems.push(`${name}, row ${row.row}: “${settings[key].name}” is also on row ${rows.get(key)}. Keep one.`);
      else { rows.set(key, row.row); values[key] = cellAt(row, 1); }
    }
    return { values, at: (key: Key) => rows.has(key) ? `${name}, row ${rows.get(key)}` : name };
  }

  function present(where: string, column: Column, text: string): boolean {
    if (!text) problems.push(`${where}: “${column.name}” is blank.`);
    return Boolean(text);
  }
  function wholeIn(where: string, column: Column, text: string, min: number, max: number) {
    if (text && !wholeNumber(text, min, max)) problems.push(`${where}: “${column.name}” is “${text}”. It must be a whole number from ${min} to ${max}.`);
  }
  function fits(where: string, column: Column, text: string, max = setupLimits.text) {
    if (text.length > max) problems.push(`${where}: “${column.name}” is too long. The most is ${max} characters.`);
  }
  function atMost(name: string, count: number, max: number, later: string) {
    if (count > max) problems.push(`${name}: there are ${count}, and a new library can start with ${max} at most. Add the rest later in ${later}.`);
  }

  const base = newSetup(day);
  const library = readSettings(names.library, librarySettings);
  const { name, loanDays, bufferDays } = library.values;
  present(library.at('name'), librarySettings.name, name);
  fits(library.at('name'), librarySettings.name, name);
  wholeIn(library.at('loanDays'), librarySettings.loanDays, loanDays, 1, setupLimits.days);
  wholeIn(library.at('bufferDays'), librarySettings.bufferDays, bufferDays, 0, setupLimits.days);

  const branches: string[] = [];
  const earlierBranch = repeats();
  const problemsBefore = problems.length;
  for (const { row, cells: { branch } } of readTable(names.branches, branchColumns)) {
    const where = `${names.branches}, row ${row}`;
    const first = earlierBranch(branch, row);
    if (first !== undefined) problems.push(`${where}: “${branch}” is also on row ${first}.`);
    else branches.push(branch);
    fits(where, branchColumns.branch, branch);
  }
  if (!branches.length && problems.length === problemsBefore) problems.push(`${names.branches}: enter at least one branch. If you only have one building, use its name.`);
  atMost(names.branches, branches.length, setupLimits.branches, 'Admin');
  function readBranch(where: string, text: string): string {
    const found = text ? branches.find((branch) => same(branch, text)) : branches[0];
    // With no branches at all, that is the thing to fix.
    if (found === undefined && branches.length) problems.push(`${where}: “${text}” isn’t one of the branches listed in ${names.branches}.`);
    return found ?? '';
  }

  const earlierBook = repeats();
  const books = readTable(names.books, bookColumns).map(({ row, cells }): SetupBook => {
    const where = `${names.books}, row ${row}`;
    present(where, bookColumns.name, cells.name);
    fits(where, bookColumns.name, cells.name);
    present(where, bookColumns.author, cells.author);
    fits(where, bookColumns.author, cells.author);
    present(where, bookColumns.copies, cells.copies);
    wholeIn(where, bookColumns.copies, cells.copies, 1, setupLimits.count);
    wholeIn(where, bookColumns.pages, cells.pages, 0, 100000);
    fits(where, bookColumns.genres, cells.genres, setupLimits.longText);
    const isbn = cells.isbn.replace(/[\s-]/g, '').toUpperCase();
    if (/^\d([.,]\d+)?E\+?\d+$/.test(isbn)) problems.push(`${where}: the ISBN was shortened to “${cells.isbn}” when the file was saved, so some digits are lost. Type it again with a hyphen after the first three digits, such as 978-0349435497.`);
    else if (isbn && !validIsbn(isbn)) problems.push(`${where}: “${cells.isbn}” isn’t a valid ISBN. Check it, or leave it blank.`);
    const first = isbn || cells.name ? earlierBook(isbn || `${cells.name}\n${cells.author}`, row) : undefined;
    if (first !== undefined) problems.push(`${where}: this is the same book as row ${first}. List each book once; you can add more kits later.`);
    const coverUrl = starterTitles.find((title) => title.isbn === isbn)?.coverUrl;
    return { key: isbn || id(), name: cells.name, author: cells.author, isbn, copies: cells.copies, branch: readBranch(where, cells.branch),
      ...(cells.pages ? { pages: Number(cells.pages) } : {}), ...(cells.genres ? { genres: cells.genres } : {}), ...(coverUrl ? { coverUrl } : {}) };
  });
  atMost(names.books, books.length, setupLimits.books, 'Catalog');

  const earlierClub = repeats();
  const clubs = readTable(names.clubs, clubColumns).map(({ row, cells }): SetupClub => {
    const where = `${names.clubs}, row ${row}`;
    const first = present(where, clubColumns.name, cells.name) ? earlierClub(cells.name, row) : undefined;
    if (first !== undefined) problems.push(`${where}: “${cells.name}” is also on row ${first}. Give each club a different name.`);
    fits(where, clubColumns.name, cells.name);
    present(where, clubColumns.size, cells.size);
    wholeIn(where, clubColumns.size, cells.size, 1, setupLimits.count);
    fits(where, clubColumns.address, cells.address, setupLimits.longText);
    function rule<T>(key: keyof typeof clubRuleCells, read: (text: string) => T, fallback: T): T {
      const column: Column = clubColumns[key];
      if (column.required && !present(where, column, cells[key])) return fallback;
      if (!cells[key]) return fallback;
      try { return read(cells[key]); }
      catch (error) { problems.push(`${where}: ${error instanceof Error ? error.message : `“${column.name}” isn’t right.`}`); return fallback; }
    }
    return { id: id(), name: cells.name, size: cells.size, branch: readBranch(where, cells.branch),
      meetingOccurrence: rule('meetingOccurrence', clubRuleCells.meetingOccurrence, 1), meetingWeekday: rule('meetingWeekday', clubRuleCells.meetingWeekday, 1),
      cadence: rule<SetupClub['cadence']>('cadence', clubRuleCells.cadence, clubDefaults.cadence),
      pickupOffsetDays: rule<number>('pickupOffsetDays', clubRuleCells.pickupOffsetDays, clubDefaults.pickupOffsetDays),
      skipMonths: rule<number>('skipMonths', clubRuleCells.skipMonths, clubDefaults.skipMonths), address: cells.address };
  });
  atMost(names.clubs, clubs.length, setupLimits.clubs, 'Clubs');

  const dates = readSettings(names.plan, planSettings);
  function readDate(key: 'startMonth' | 'endMonth' | 'deadline', read: typeof readDay, example: string): string {
    const text = dates.values[key];
    if (!present(dates.at(key), planSettings[key], text)) return '';
    const found = read(text, file.date1904);
    if (found === unclear) problems.push(`${dates.at(key)}: “${text}” could be two different dates. Write it like ${example}.`);
    else if (!found) problems.push(`${dates.at(key)}: “${text}” isn’t a date we can read. Write it like ${example}.`);
    return typeof found === 'string' ? found : '';
  }
  function readPlan(): SetupDraft['plan'] {
    const { name: planName, startMonth, endMonth, openVoting, deadline } = dates.values;
    if (!startMonth && !endMonth) return { ...base.plan, wanted: false };
    fits(dates.at('name'), planSettings.name, planName);
    if (openVoting && !/^(yes|y|true|no|n|false)$/i.test(openVoting)) problems.push(`${dates.at('openVoting')}: “${planSettings.openVoting.name}” is “${openVoting}”. It must be Yes or No.`);
    const voting = !/^(no|n|false)$/i.test(openVoting) && Boolean(openVoting || deadline);
    return { wanted: true, name: planName || base.plan.name, openVoting: voting,
      startMonth: readDate('startMonth', readMonth, monthText(base.plan.startMonth)), endMonth: readDate('endMonth', readMonth, monthText(base.plan.endMonth)),
      deadline: voting ? readDate('deadline', readDay, dayText(base.plan.deadline)) : base.plan.deadline };
  }

  const draft: SetupDraft = { ...base, step: setupSteps.length - 1, name, branches, loanDays: loanDays || base.loanDays, bufferDays: bufferDays || base.bufferDays, books, clubs, plan: readPlan() };
  // The wizard's own checks, for problems that only show once everything is together, such as months in the wrong order.
  if (!problems.length) {
    [names.library, names.books, names.clubs, names.plan].forEach((part, step) => {
      const problem = stepProblem(draft, step, day);
      if (problem) problems.push(`${part}: ${problem}`);
    });
  }
  return { draft, problems, ignored };
}
