export function csvCell(value: string | number | boolean | null): string {
  let text = value === null ? '' : String(value);
  if (typeof value === 'string' && /^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

// Reverses the formula guard added by csvCell, which prefixes text that looks like formulas with a quote.
export function unguardCell(value: string): string {
  return /^'\s*[=+\-@\t\r]/.test(value) ? value.slice(1) : value;
}

// Minimal RFC 4180 parser: handles quoted fields, doubled quotes, and CRLF/LF. Blank records are kept so line numbers stay aligned.
export function parseCsvRecords(text: string, delimiter = ','): string[][] {
  const source = text.replace(/^\uFEFF/, '');
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (source[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      record.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i++;
      record.push(field);
      records.push(record);
      record = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (quoted) throw new Error('The file has an unterminated quoted field.');
  if (field !== '' || record.length > 0) {
    record.push(field);
    records.push(record);
  }
  return records;
}

export function findLabel<T extends number>(items: { value: T; label: string }[], text: string): T | undefined {
  const wanted = text.trim().toLowerCase();
  return items.find((item) => item.label.toLowerCase() === wanted)?.value;
}
