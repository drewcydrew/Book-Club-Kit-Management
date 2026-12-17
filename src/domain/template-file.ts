import { parseCsvRecords, unguardCell } from './csv';
import { readXlsx, type Sheet, type Workbook } from './xlsx';

export const maxTemplateBytes = 2 * 1024 * 1024;
export const tooBig = 'This file is over 2 MB, which is far bigger than a template. Copy your rows into a fresh template and try again.';
export const notTemplate = 'This doesn’t look like the template. Download it again and copy your details in, keeping its headings.';

function utf8Codes(bytes: Uint8Array): number[] | null {
  const codes: number[] = [];
  for (let index = 0; index < bytes.length; index++) {
    const byte = bytes[index];
    const following = byte < 0x80 ? 0 : byte >= 0xc2 && byte < 0xe0 ? 1 : byte >= 0xe0 && byte < 0xf0 ? 2 : byte >= 0xf0 && byte < 0xf5 ? 3 : -1;
    if (following < 0) return null;
    let code = following ? byte & (0x3f >> following) : byte;
    for (let count = 0; count < following; count++) {
      const next = bytes[++index];
      if ((next & 0xc0) !== 0x80) return null;
      code = code << 6 | (next & 0x3f);
    }
    if (code > 0xffff) codes.push(0xd7c0 + (code >> 10), 0xdc00 + (code & 0x3ff));
    else codes.push(code);
  }
  return codes;
}

// Excel saves CSVs as UTF-8, as UTF-16 or, for its plain "CSV" type, as Windows-1252. React Native can't be relied on
// to decode the last two.
function decodeText(bytes: Uint8Array): string {
  const windows = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
  const littleEndian = bytes[0] === 0xff && bytes[1] === 0xfe;
  const bigEndian = bytes[0] === 0xfe && bytes[1] === 0xff;
  const codes = littleEndian || bigEndian
    ? Array.from({ length: (bytes.length >> 1) - 1 }, (_, index) => bytes[index * 2 + (littleEndian ? 2 : 3)] | bytes[index * 2 + (littleEndian ? 3 : 2)] << 8)
    : utf8Codes(bytes) ?? Array.from(bytes, (byte) => byte >= 0x80 && byte < 0xa0 ? windows.charCodeAt(byte - 0x80) : byte);
  let text = '';
  for (let index = 0; index < codes.length; index += 8192) text += String.fromCharCode(...codes.slice(index, index + 8192));
  return text;
}

// Each section starts with a row holding only its name, in square brackets.
function sectionName(cells: string[]): string | undefined {
  return cells.slice(1).some((cell) => cell.trim()) ? undefined : /^\[(.+)\]$/.exec((cells[0] ?? '').trim())?.[1];
}

function readCsv(bytes: Uint8Array): Workbook {
  const text = decodeText(bytes);
  if (text.includes('\0')) throw new Error('This isn’t a spreadsheet. Choose an .xlsx or .csv file.');
  let records: string[][] | undefined;
  try {
    // Excel separates with semicolons where commas are decimal points, and some programs use tabs. With the wrong one,
    // a row of several columns looks like a single cell.
    const widest = (rows: string[][]) => rows.reduce((most, cells) => Math.max(most, cells.filter((cell) => cell.trim()).length), 0);
    records = [',', ';', '\t'].map((delimiter) => parseCsvRecords(text, delimiter)).filter((rows) => rows.some(sectionName)).sort((a, b) => widest(b) - widest(a))[0];
  } catch { throw new Error('This file has a quote mark that is opened and never closed, so its rows can’t be told apart. Save it again in your spreadsheet program.'); }
  if (!records) throw new Error(notTemplate);
  const sheets: Sheet[] = [];
  records.forEach((cells, index) => {
    const name = sectionName(cells);
    if (name) sheets.push({ name, rows: [] });
    else sheets.at(-1)?.rows.push({ row: index + 1, cells: cells.map(unguardCell) });
  });
  return { sheets, date1904: false };
}

// Opens an edited template. What it is comes from its contents, because names and types are often wrong.
export function readTemplateFile(bytes: Uint8Array): Workbook {
  if (!bytes.length) throw new Error('This file is empty.');
  if (bytes.length > maxTemplateBytes) throw new Error(tooBig);
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return readXlsx(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    throw new Error('This is an older Excel file, or one with a password. Save it as an Excel Workbook (.xlsx) with no password and try again.');
  }
  return readCsv(bytes);
}
