import { cadenceLabel } from './cadence';
import { findLabel, parseCsvRecords, unguardCell } from './csv';
import { clubDefinitionHeaders, monthNames, skippedMonthNames } from './club-export';
import { isPickupOffset, meetingOccurrences, meetingWeekdays } from './meeting-rule';
import type { Club } from './model';

export type ClubDefinition = Pick<Club, 'cadence' | 'meetingWeekday' | 'meetingOccurrence' | 'pickupOffsetDays' | 'skipMonths'>;
export type ClubDefinitionRow = { line: number; name: string; definition: ClubDefinition };
export type ClubDefinitionChange = { field: string; from: string; to: string };
export type ClubDefinitionUpdate = { club: Club; definition: ClubDefinition; changes: ClubDefinitionChange[] };
export type ClubImportPlan = {
  updates: ClubDefinitionUpdate[];
  unchanged: number;
  unmatched: { line: number; name: string }[];
  errors: string[];
};

const [, occurrenceField, weekdayField, repeatsField, pickupField, skippedField] = clubDefinitionHeaders;
const cadences: Club['cadence'][] = [1, 2];

// Each reads one cell of a club's rule, and throws an explanation if it can't. Library setup templates use the same columns.
export const clubRuleCells = {
  meetingOccurrence(text: string): Club['meetingOccurrence'] {
    const found = findLabel(meetingOccurrences, text);
    if (found === undefined) throw new Error(`${occurrenceField} "${text.trim()}" must be one of ${meetingOccurrences.map((item) => item.label).join(', ')}.`);
    return found;
  },
  meetingWeekday(text: string): Club['meetingWeekday'] {
    const found = findLabel(meetingWeekdays, text);
    if (found === undefined) throw new Error(`${weekdayField} "${text.trim()}" must be a weekday name.`);
    return found;
  },
  cadence(text: string): Club['cadence'] {
    const found = cadences.find((item) => cadenceLabel(item).toLowerCase() === text.trim().toLowerCase());
    if (found === undefined) throw new Error(`${repeatsField} "${text.trim()}" must be ${cadences.map(cadenceLabel).join(' or ')}.`);
    return found;
  },
  pickupOffsetDays(text: string): number {
    const days = /^-?\d+$/.test(text.trim()) ? Number(text) : NaN;
    if (!isPickupOffset(days)) throw new Error(`${pickupField} "${text.trim()}" must be a whole number of days from -7 to 7.`);
    return days;
  },
  skipMonths(text: string): number {
    let skipMonths = 0;
    for (const part of text.split(/[;,]/).map((item) => item.trim()).filter(Boolean)) {
      const index = monthNames.findIndex((month) => month.toLowerCase() === part.toLowerCase());
      if (index < 0) throw new Error(`${skippedField} "${part}" is not a month abbreviation such as Jan.`);
      skipMonths |= 1 << index;
    }
    return skipMonths;
  },
};

function parseDefinitionCells(cells: string[]): { name: string; definition: ClubDefinition } {
  const [rawName = '', occurrence = '', weekday = '', repeats = '', pickup = '', skipped = ''] = cells;
  const name = unguardCell(rawName).trim();
  if (!name) throw new Error('Club name is missing.');
  return { name, definition: {
    meetingOccurrence: clubRuleCells.meetingOccurrence(occurrence), meetingWeekday: clubRuleCells.meetingWeekday(weekday),
    cadence: clubRuleCells.cadence(repeats), pickupOffsetDays: clubRuleCells.pickupOffsetDays(pickup), skipMonths: clubRuleCells.skipMonths(skipped),
  } };
}

export function parseClubDefinitionsCsv(text: string): { rows: ClubDefinitionRow[]; errors: string[] } {
  const records = parseCsvRecords(text);
  const header = (records[0] ?? []).map((cell) => cell.trim());
  if (header.length !== clubDefinitionHeaders.length || header.some((cell, index) => cell !== clubDefinitionHeaders[index])) {
    return { rows: [], errors: ['The file header does not match the club definitions export.'] };
  }

  const rows: ClubDefinitionRow[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  records.forEach((cells, index) => {
    const line = index + 1;
    if (index === 0 || cells.every((cell) => cell.trim() === '')) return;
    try {
      const { name, definition } = parseDefinitionCells(cells);
      const firstLine = seen.get(name);
      if (firstLine !== undefined) throw new Error(`Club "${name}" is also listed on line ${firstLine}.`);
      seen.set(name, line);
      rows.push({ line, name, definition });
    } catch (error) {
      errors.push(`Line ${line}: ${error instanceof Error ? error.message : 'invalid row.'}`);
    }
  });
  return { rows, errors };
}

function describeDefinition(definition: ClubDefinition): Record<string, string> {
  return {
    [occurrenceField]: meetingOccurrences.find((item) => item.value === definition.meetingOccurrence)?.label ?? '',
    [weekdayField]: meetingWeekdays.find((item) => item.value === definition.meetingWeekday)?.label ?? '',
    [repeatsField]: cadenceLabel(definition.cadence),
    [pickupField]: String(definition.pickupOffsetDays),
    [skippedField]: skippedMonthNames(definition.skipMonths),
  };
}

// Matches each row to a club by trimmed, case-sensitive name and lists only the clubs whose rule actually changes.
export function planClubDefinitionImport(rows: ClubDefinitionRow[], clubs: Club[]): ClubImportPlan {
  const plan: ClubImportPlan = { updates: [], unchanged: 0, unmatched: [], errors: [] };
  for (const row of rows) {
    const matches = clubs.filter((club) => club.name.trim() === row.name);
    if (matches.length === 0) {
      plan.unmatched.push({ line: row.line, name: row.name });
      continue;
    }
    if (matches.length > 1) {
      plan.errors.push(`Line ${row.line}: more than one club is named "${row.name}".`);
      continue;
    }
    const club = matches[0];
    const before = describeDefinition(club);
    const after = describeDefinition(row.definition);
    const changes = Object.keys(after)
      .filter((field) => before[field] !== after[field])
      .map((field) => ({ field, from: before[field], to: after[field] }));
    if (changes.length) plan.updates.push({ club, definition: row.definition, changes });
    else plan.unchanged += 1;
  }
  return plan;
}
