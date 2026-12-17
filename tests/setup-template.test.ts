import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { newSetup, setupRequest, stepProblem, type SetupDraft } from '../src/domain/library-setup';
import { exampleLibrary, readTemplate, templateCsv, templateXlsx } from '../src/domain/setup-template';
import { readDay, readMonth, unclear } from '../src/domain/spreadsheet-dates';
import { starterTitles } from '../src/domain/starter-titles';
import { maxTemplateBytes, readTemplateFile } from '../src/domain/template-file';
import { readXlsx, writeXlsx, type NewSheet } from '../src/domain/xlsx';

const { demoLibrary } = createRequire(__filename)('../server/src/demo-library.js') as { demoLibrary: (today: string) => [string, Record<string, unknown>[]][] };
const day = '2026-12-18';
const read = (file: Uint8Array | string) => readTemplate(readTemplateFile(typeof file === 'string' ? strToU8(file) : file), day);
// Ids are new each time a file is read.
const withoutIds = (draft: SetupDraft) => ({ ...draft, requestId: '', clubs: draft.clubs.map((club) => ({ ...club, id: '' })) });
// The CSV with each change made once.
const edited = (...changes: [string, string][]) => changes.reduce((text, [from, to]) => {
  assert.equal(text.split(from).length, 2, `"${from}" should be in the template once`);
  return text.replace(from, () => to);
}, templateCsv(day));
const rowOf = (text: string, find: string) => text.split('\r\n').findIndex((line) => line.includes(find)) + 1;

test('the template is a complete setup, the same from either kind of file', () => {
  const fromXlsx = read(templateXlsx(day));
  const fromCsv = read(templateCsv(day));
  for (const { problems, ignored } of [fromXlsx, fromCsv]) assert.deepEqual([problems, ignored], [[], []]);
  assert.deepEqual(withoutIds(fromXlsx.draft), withoutIds(fromCsv.draft));
  const { draft } = fromXlsx;
  assert.equal(draft.step, 4);
  assert.deepEqual([draft.name, draft.loanDays, draft.bufferDays, draft.branches], ['Harbour Library', '42', '7', ['Central', 'West', 'Riverside']]);
  assert.deepEqual(draft.plan, newSetup(day).plan);
  assert.deepEqual(draft.books.map(({ name, author, isbn, pages, genres, coverUrl }) => ({ name, author, isbn, pages, genres, coverUrl })), exampleLibrary.isbns.map((isbn) => starterTitles.find((title) => title.isbn === isbn)));
  for (const step of [0, 1, 2, 3]) assert.equal(stepProblem(draft, step, day), '');
  assert.equal(setupRequest(draft).plan?.slots.length, 60);
  for (const month of ['2024-02-29', '2026-12-31', '2027-01-31']) assert.deepEqual(readTemplate(readTemplateFile(templateXlsx(month)), month).problems, []);
});

test('the example is the demo library', () => {
  const rows = Object.fromEntries(demoLibrary(day));
  const [library] = rows.lending_settings;
  assert.deepEqual([library.branches, library.loan_days, library.buffer_days], [exampleLibrary.branches, exampleLibrary.loanDays, exampleLibrary.bufferDays]);
  assert.equal(library.name, `${exampleLibrary.name} (demo)`);
  assert.deepEqual(rows.clubs.map((club) => ({ name: club.name, branch: club.branch, size: club.size, meetingWeekday: club.meeting_weekday, meetingOccurrence: club.meeting_occurrence,
    cadence: club.cadence, pickupOffsetDays: club.pickup_offset_days, skipMonths: club.skip_months, address: club.address })).sort((a, b) => String(a.name).localeCompare(String(b.name))),
  [...exampleLibrary.clubs].map(({ name, branch, size, meetingWeekday, meetingOccurrence, cadence, pickupOffsetDays, skipMonths, address }) =>
    ({ name, branch, size, meetingWeekday, meetingOccurrence, cadence, pickupOffsetDays, skipMonths, address })).sort((a, b) => a.name.localeCompare(b.name)));
  const { draft } = read(templateXlsx(day));
  const kits = new Map(rows.kits.map((kit) => [kit.title_id, kit]));
  const key = (name: unknown, branch: unknown, copies: unknown) => `${name} ${branch} ${copies}`;
  assert.deepEqual(draft.books.map((book) => key(book.name, book.branch, book.copies)).sort(),
    rows.titles.map((title) => key(title.name, kits.get(title.id)?.branch, kits.get(title.id)?.copies)).sort());
});

test('edits are read, blanks use the usual settings, and names can be anything', () => {
  const { draft, problems } = read(edited(
    ['"Harbour Library"', '"Müller & Søn, ""City"""'], ['"Loan length (days)","42"', '"Loan length (days)",""'],
    ['"Harbour Readers","10","Central","1st","Monday","Monthly","-2","",""', '"=Readers"" <1>","12","west","last","sunday","every 6 weeks","3","jan, Dec","1 High St"\r\n"Plain","5","","2nd","Friday","","","",""'],
  ));
  assert.deepEqual(problems, []);
  assert.deepEqual([draft.name, draft.loanDays], ['Müller & Søn, "City"', '28']);
  const { id: _id, ...club } = draft.clubs[0];
  assert.deepEqual(club, { name: '=Readers" <1>', size: '12', branch: 'West', meetingOccurrence: -1, meetingWeekday: 0, cadence: 2, pickupOffsetDays: 3, skipMonths: 1 | 1 << 11, address: '1 High St' });
  const { id: _other, ...plain } = draft.clubs[1];
  assert.deepEqual(plain, { name: 'Plain', size: '5', branch: 'Central', meetingOccurrence: 2, meetingWeekday: 5, cadence: 1, pickupOffsetDays: -7, skipMonths: 0, address: '' });
});

test('books, clubs and dates can be left out', () => {
  const text = templateCsv(day);
  const cut = (from: string, to: string) => (source: string) => source.slice(0, source.indexOf('\r\n', source.indexOf(from)) + 2) + source.slice(source.indexOf(to));
  const bare = cut('"[Dates and voting]"', '"[How to use this]"')(cut('"[Clubs]"', '"[Dates and voting]"')(cut('"[Books]"', '"[Clubs]"')(text)));
  const { draft, problems } = read(bare);
  assert.deepEqual(problems, []);
  assert.deepEqual([draft.books, draft.clubs, draft.plan.wanted], [[], [], false]);
  assert.equal(setupRequest(draft).plan, null);
});

test('what Excel does to a CSV is undone', () => {
  const plan = newSetup(day).plan;
  // Dates rewritten, quotes dropped, every row padded to the widest, and saved in an older encoding with semicolons.
  const padded = edited(['"February 2027"', '"Feb-27"'], ['"January 2028"', '"Jan-28"'], ['"17 January 2027"', '"17-Jan-27"'], ['"Central"\r\n"West"\r\n', '"Café"\r\n"Central"\r\n"West"\r\n'])
    .replace('﻿', '').split('\r\n').map((line) => line.replace(/","/g, '";"') + ';;').join('\r\n');
  const windows = Uint8Array.from([...padded], (letter) => letter === '’' ? 0x92 : letter.charCodeAt(0));
  const { draft, problems } = read(windows);
  assert.deepEqual(problems, []);
  assert.equal(draft.branches[0], 'Café');
  assert.deepEqual(draft.plan, plan);
  assert.equal(draft.books.length, 24);

  const tabs = `﻿${templateCsv(day).slice(1).replace(/","/g, '"\t"')}`;
  for (const littleEndian of [true, false]) {
    const bytes = new Uint8Array(tabs.length * 2);
    [...tabs].forEach((letter, index) => new DataView(bytes.buffer).setUint16(index * 2, letter.charCodeAt(0), littleEndian));
    assert.deepEqual(read(bytes).problems, []);
  }
});

test('dates are read as typed or rewritten, and never guessed', () => {
  for (const text of ['17 January 2027', '17-Jan-27', '17 Jan 2027', 'January 17, 2027', 'Sunday, 17 January 2027', '17th January 2027', '2027-01-17', '2027-01-17T00:00:00', '17/01/2027', '1/17/2027', '46404']) assert.equal(readDay(text), '2027-01-17', text);
  assert.equal(readDay('44942', true), '2027-01-17');
  assert.equal(readDay('03/04/2027'), unclear);
  for (const text of ['31 February 2027', 'soon', '17 Ja 2027', '2027-13-01', '40/01/2027', '']) assert.equal(readDay(text), null, text);
  for (const text of ['February 2027', 'Feb-27', 'feb 2027', '2027-02', '02/2027', '1 February 2027', '46419']) assert.equal(readMonth(text), '2027-02', text);
  assert.equal(readMonth('02/03/2027'), unclear);
  for (const text of ['2027-13', 'Month 2027', '2027']) assert.equal(readMonth(text), null, text);
});

test('every problem is listed at once, with its row', () => {
  const text = edited(
    ['"Harbour Library"', '""'], ['"Days between loans","7"', '"Days between loans","a week"'], ['"Riverside"\r\n\r\n', '"Riverside"\r\n"WEST"\r\n\r\n'],
    ['"978-1804941430"', '"9.78167E+12"'], ['"978-1035053827"', '"978-1035053828"'],
    ['"Harbour Readers","10","Central","1st","Monday"', '"Evening Chapter","ten","Centrel","1st","Wensday"'],
    ['"Westside Page Turners","9","West","2nd","Wednesday","Monthly","0"', '"","9","West","","Wednesday","Weekly","9"'],
    ['"17 January 2027"', '"03/04/2027"'], ['"Open voting now","Yes"', '"Open voting now","Maybe Yes"'],
  );
  const { problems } = read(text);
  const has = (part: string, find: string, message: RegExp) => {
    const start = `${part}, row ${rowOf(text, find)}: `;
    assert.ok(problems.some((problem) => problem.startsWith(start) && message.test(problem)), `${start}${message} in\n${problems.join('\n')}`);
  };
  has('Library', '"Library name"', /blank/);
  has('Library', '"a week"', /whole number/);
  has('Branches', '"WEST"', /also on row/);
  has('Books', '9.78167E+12', /digits are lost/);
  has('Books', '978-1035053828', /valid ISBN/);
  has('Clubs', '"ten"', /"?“Members” is “ten”/);
  has('Clubs', '"Centrel"', /“Centrel” isn’t one of the branches/);
  has('Clubs', '"Wensday"', /"Wensday" must be a weekday/);
  has('Clubs', '"","9"', /“Club” is blank/);
  has('Clubs', '"","9"', /“First meeting occurrence” is blank/);
  has('Clubs', '"Weekly"', /Monthly or Every 6 weeks/);
  has('Clubs', '"Weekly"', /-7 to 7/);
  has('Clubs', '"Evening Chapter","10"', /also on row/);
  has('Dates and voting', '"03/04/2027"', /two different dates/);
  has('Dates and voting', '"Maybe Yes"', /Yes or No/);
});

test('problems that depend on several parts are found', () => {
  assert.match(read(edited(['"January 2028"', '"January 2027"'])).problems.join(), /^Dates and voting: The last month/);
  assert.match(read(edited(['"17 January 2027"', '"17 January 2025"'])).problems.join(), /today or later/);
  assert.match(read(edited(['"January 2028"', '""'])).problems.join(), /“Last month” is blank/);
  const first = '"Atmosphere","Taylor Jenkins Reid","978-1804941430"';
  assert.match(read(edited([first, `${first},"10"\r\n${first}`])).problems.join(), /same book as row/);
  const many = Array.from({ length: 60 }, (_, index) => `"Club ${index}","5","","1st","Monday"`).join('\r\n');
  assert.match(read(edited(['"Harbour Readers"', `${many}\r\n"Harbour Readers"`])).problems.join(), /there are 65, and a new library can start with 50/);
});

test('columns can move, and anything unknown is mentioned rather than lost quietly', () => {
  const moved = read(edited(['"Branch"\r\n', '"Notes","Branch"\r\n'], ['"Central"\r\n"West"\r\n"Riverside"\r\n\r\n', '"main","Central"\r\n"","West"\r\n"","Riverside"\r\n\r\n'],
    ['"Plan name","2027', '"Plan nmae","2027'], ['"[How to use this]"', '"[Members]"\r\n"Nora"\r\n"[How to use this]"']));
  assert.deepEqual(moved.problems, []);
  assert.deepEqual(moved.draft.branches, ['Central', 'West', 'Riverside']);
  assert.deepEqual(moved.ignored, ['everything in “Members”', 'the “Notes” column in Branches', '“Plan nmae” in Dates and voting']);
  assert.match(read(edited(['"Title","Author"', '"Name","Author"'])).problems.join(), /“Title” is missing/);
  assert.match(read(edited(['"[Clubs]"', '"[Club]"'])).problems.join(), /Clubs: this part is missing/);
});

test('files that can’t be used are explained', () => {
  const fails = (bytes: Uint8Array | string, message: RegExp) => assert.throws(() => read(bytes), message);
  fails('', /empty/);
  fails('Club,Day\r\nA,Monday\r\n', /doesn’t look like the template/);
  fails(`${templateCsv(day)}"open`, /quote mark/);
  fails(new Uint8Array(maxTemplateBytes + 1), /over 2 MB/);
  fails(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0]), /isn’t a spreadsheet/);
  fails(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0]), /older Excel file/);
  fails(templateXlsx(day).slice(0, 4000), /damaged/);
  fails(zipSync({ 'content.xml': strToU8('<x/>') }), /isn’t an Excel workbook/);
  fails(zipSync({ 'xl/workbook.xml': new Uint8Array(13 * 1024 * 1024) }), /far more in it/);
  fails(writeXlsx([{ name: 'Sheet1', rows: [['a']], widths: [10], headingRow: 0 }]), /doesn’t look like the template/);
});

test('Excel files from other programs are read', () => {
  const main = 'http://purl.oclc.org/ooxml/spreadsheetml/main';
  const { sheets, date1904 } = readXlsx(zipSync({
    '_rels/.rels': strToU8('<Relationships><Relationship Id="a" Type="http://x/officeDocument" Target="/book/wb.xml"/></Relationships>'),
    'book/wb.xml': strToU8(`<x:workbook xmlns:x="${main}" xmlns:rel="r"><x:workbookPr date1904="1"/><x:sheets><x:sheet name="A &amp; B" sheetId="1" rel:id="s"/></x:sheets></x:workbook>`),
    'book/_rels/wb.xml.rels': strToU8('<Relationships><Relationship Id="s" Type="http://x/worksheet" Target="one.xml"/><Relationship Id="t" Type="http://x/sharedStrings" Target="/book/st.xml"/></Relationships>'),
    'book/st.xml': strToU8(`<x:sst xmlns:x="${main}"><x:si><x:r><x:rPr/><x:t>Two </x:t></x:r><x:r><x:t>runs</x:t></x:r><x:rPh><x:t>no</x:t></x:rPh></x:si></x:sst>`),
    'book/one.xml': strToU8(`<?xml version="1.0"?><!-- a > b --><x:worksheet xmlns:x="${main}"><x:sheetData><x:row><x:c t="s"><x:v>0</x:v></x:c><x:c t="inlineStr"><x:is><x:t>a&#x20AC;&lt;_x0041_</x:t></x:is></x:c></x:row>`
      + '<x:row r="5"><x:c r="AB5"><x:v>9.780349435497E12</x:v></x:c><x:c r="AC5" t="b"><x:v>1</x:v></x:c><x:c r="AD5" t="str"><x:f>"a>b"</x:f><x:v>sum</x:v></x:c><x:c r="AE5" s="1"/></x:row></x:sheetData></x:worksheet>'),
  }));
  assert.equal(date1904, true);
  assert.equal(sheets[0].name, 'A & B');
  assert.deepEqual(sheets[0].rows[0], { row: 1, cells: ['Two runs', 'a€<A'] });
  assert.equal(sheets[0].rows[1].row, 5);
  assert.deepEqual(sheets[0].rows[1].cells.slice(26), ['', '9780349435497', 'TRUE', 'sum']);
});

test('the workbook keeps text as text and offers lists', () => {
  const files = unzipSync(templateXlsx(day));
  const clubs = strFromU8(files['xl/worksheets/sheet5.xml']);
  assert.match(clubs, /sqref="D2:D51"><formula1>&quot;1st,2nd,3rd,4th,Last&quot;/);
  assert.match(clubs, /sqref="C2:C51"><formula1>Branches!\$A\$2:\$A\$101/);
  const text: NewSheet = { name: 'T', rows: [['Title'], [' a <b> & "c"\n2 ']], widths: [10], textColumns: [0], headingRow: 0 };
  assert.deepEqual(readXlsx(writeXlsx([text])).sheets[0].rows[1].cells, [' a <b> & "c"\n2 ']);
});
