import { addDays, validDate } from './dates';

// Dates as people type them, and as spreadsheet programs rewrite them.

const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthText = (month: string) => `${months[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
export const dayText = (day: string) => `${Number(day.slice(8, 10))} ${monthText(day)}`;

// 03/04/2027 is 3 April or March 4, depending on who wrote it.
export const unclear = Symbol('unclear');
export type DateReading = string | typeof unclear | null;

const monthNumber = (text: string) => text.length < 3 ? 0 : months.findIndex((month) => month.toLowerCase().startsWith(text.toLowerCase())) + 1;
function makeDay(year: string, month: number, day: string): string | null {
  const text = `${year.length === 2 ? `20${year}` : year}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`;
  return validDate(text) ? text : null;
}

export function readDay(source: string, date1904 = false): DateReading {
  const text = source.trim().replace(/^[a-z]+day,?\s+/i, '');
  // Days since the start of Excel's calendar.
  if (/^\d{5}(\.\d+)?$/.test(text)) return addDays(date1904 ? '1904-01-01' : '1899-12-30', Math.floor(Number(text)));
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(text);
  if (match) return makeDay(match[1], Number(match[2]), match[3]);
  match = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]+)\.?,?[\s-]+(\d{4}|\d{2})$/i.exec(text);
  if (match) return makeDay(match[3], monthNumber(match[2]), match[1]);
  match = /^([a-z]+)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/i.exec(text);
  if (match) return makeDay(match[3], monthNumber(match[1]), match[2]);
  match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(text);
  if (!match) return null;
  const [, first, second, year] = match;
  if (Number(first) <= 12 && Number(second) <= 12 && Number(first) !== Number(second)) return unclear;
  return Number(first) > 12 ? makeDay(year, Number(second), first) : makeDay(year, Number(first), second);
}

export function readMonth(source: string, date1904 = false): DateReading {
  const text = source.trim();
  const named = /^([a-z]+)\.?[\s-]+(\d{4}|\d{2})$/i.exec(text);
  const yearFirst = /^(\d{4})-(\d{1,2})$/.exec(text);
  const yearLast = /^(\d{1,2})[/-](\d{4})$/.exec(text);
  const day = named ? makeDay(named[2], monthNumber(named[1]), '1') : yearFirst ? makeDay(yearFirst[1], Number(yearFirst[2]), '1')
    : yearLast ? makeDay(yearLast[2], Number(yearLast[1]), '1') : readDay(text, date1904);
  return typeof day === 'string' ? day.slice(0, 7) : day;
}
