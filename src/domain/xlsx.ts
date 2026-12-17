import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

// Just enough of the Excel format for setup templates: text, numbers, dropdowns and column widths. Values are read as
// text, with formulas giving their last result and dates giving their serial number.
export type SheetRow = { row: number; cells: string[] };
export type Sheet = { name: string; rows: SheetRow[] };
export type Workbook = { sheets: Sheet[]; date1904: boolean };
// Columns and the heading row count from 0. Text columns keep what is typed, so Excel doesn't turn an ISBN or a month
// into something else. A dropdown's source is a quoted list or a range.
export type NewSheet = {
  name: string;
  rows: (string | number)[][];
  widths: number[];
  headingRow: number;
  textColumns?: number[];
  dropdowns?: { column: number; firstRow?: number; lastRow: number; source: string }[];
};

const maxUnzippedBytes = 12 * 1024 * 1024;
const declaration = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelationships = 'http://schemas.openxmlformats.org/package/2006/relationships';
const contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

const escapeXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const columnName = (index: number): string => (index >= 26 ? columnName(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + index % 26);

// In the order they are listed in styles.xml.
const plain = 0, heading = 1, asText = 2;

export function writeXlsx(sheets: readonly NewSheet[]): Uint8Array {
  const strings = new Map<string, number>();
  const stringIndex = (text: string) => {
    if (!strings.has(text)) strings.set(text, strings.size);
    return strings.get(text)!;
  };
  function sheetXml({ rows, widths, headingRow, textColumns = [], dropdowns = [] }: NewSheet): string {
    const frozen = headingRow === 0 ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';
    const columns = widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" style="${textColumns.includes(index) ? asText : plain}" customWidth="1"/>`).join('');
    const data = rows.map((cells, rowIndex) => `<row r="${rowIndex + 1}">${cells.map((cell, column) => {
      if (cell === '') return '';
      const style = rowIndex === headingRow ? heading : textColumns.includes(column) ? asText : plain;
      const position = `r="${columnName(column)}${rowIndex + 1}" s="${style}"`;
      return typeof cell === 'number' ? `<c ${position}><v>${cell}</v></c>` : `<c ${position} t="s"><v>${stringIndex(cell)}</v></c>`;
    }).join('')}</row>`).join('');
    const lists = dropdowns.map(({ column, firstRow = 2, lastRow, source }) =>
      `<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Choose from the list" error="Choose one of the options in the list." sqref="${columnName(column)}${firstRow}:${columnName(column)}${lastRow}"><formula1>${escapeXml(source)}</formula1></dataValidation>`).join('');
    return `${declaration}<worksheet xmlns="${main}">${frozen}<cols>${columns}</cols><sheetData>${data}</sheetData>${
      lists && `<dataValidations count="${dropdowns.length}">${lists}</dataValidations>`}</worksheet>`;
  }
  const parts = [...sheets.map((_, index) => ['worksheet', `worksheets/sheet${index + 1}.xml`]), ['sharedStrings', 'sharedStrings.xml'], ['styles', 'styles.xml']];
  const files: Record<string, string> = {};
  // First, because they fill the list of strings.
  sheets.forEach((sheet, index) => { files[`xl/worksheets/sheet${index + 1}.xml`] = sheetXml(sheet); });
  files['xl/sharedStrings.xml'] = `<sst xmlns="${main}" uniqueCount="${strings.size}">${[...strings.keys()].map((text) => `<si><t xml:space="preserve">${escapeXml(text)}</t></si>`).join('')}</sst>`;
  files['xl/styles.xml'] = `<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>`
    + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE3EAF2"/><bgColor indexed="64"/></patternFill></fill></fills>'
    + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
    + '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>'
    + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  files['xl/workbook.xml'] = `<workbook xmlns="${main}" xmlns:r="${relationships}"><sheets>${sheets.map((sheet, index) => `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`;
  files['xl/_rels/workbook.xml.rels'] = `<Relationships xmlns="${packageRelationships}">${parts.map(([type, target], index) => `<Relationship Id="rId${index + 1}" Type="${relationships}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
  files['_rels/.rels'] = `<Relationships xmlns="${packageRelationships}"><Relationship Id="rId1" Type="${relationships}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  files['[Content_Types].xml'] = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
    + `<Override PartName="/xl/workbook.xml" ContentType="${contentType}.sheet.main+xml"/>${parts.map(([type, target]) => `<Override PartName="/xl/${target}" ContentType="${contentType}.${type}+xml"/>`).join('')}</Types>`;
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text.startsWith('<?xml') ? text : declaration + text)])));
}

type XmlNode = { name: string; attributes: Record<string, string>; children: XmlNode[]; text: string };

const namedEntities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = (text: string) => text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (whole, hex?: string, decimal?: string, name?: string) => {
  if (name) return namedEntities[name] ?? whole;
  const code = hex ? parseInt(hex, 16) : Number(decimal);
  return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
});

// Elements lose their namespace prefix, because programs choose different ones.
function parseXml(source: string): XmlNode {
  const root: XmlNode = { name: '', attributes: {}, children: [], text: '' };
  const open = [root];
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*>|<(\/?)([^\s<>/]+)((?:[^<>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g;
  for (let match = token.exec(source); match; match = token.exec(source)) {
    const [, literal, closing, name, rest, text] = match;
    const parent = open[open.length - 1];
    if (literal !== undefined) parent.text += literal;
    else if (text !== undefined) parent.text += unescapeXml(text);
    else if (name && closing) { if (open.length > 1) open.pop(); }
    else if (name) {
      const node: XmlNode = { name: name.slice(name.indexOf(':') + 1), attributes: {}, children: [], text: '' };
      for (const attribute of rest.matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.attributes[attribute[1]] = unescapeXml(attribute[2] ?? attribute[3]);
      parent.children.push(node);
      if (!rest.endsWith('/')) open.push(node);
    }
  }
  return root;
}

const child = (node: XmlNode | undefined, name: string) => node?.children.find((item) => item.name === name);
const all = (node: XmlNode | undefined, name: string) => node?.children.filter((item) => item.name === name) ?? [];
// The text of a string, which may be in several styled runs. Pronunciation guides (rPh) aren't part of it.
const stringText = (node: XmlNode | undefined) => [...all(node, 't'), ...all(node, 'r').flatMap((run) => all(run, 't'))].map((item) => item.text).join('')
  .replace(/_x([0-9a-f]{4})_/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
const columnIndex = (reference: string) =>
  [...reference.replace(/[^A-Z]/gi, '').toUpperCase()].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1;

function cellText(cell: XmlNode, strings: string[]): string {
  const value = child(cell, 'v')?.text ?? '';
  switch (cell.attributes.t) {
    case 's': return strings[Number(value)] ?? '';
    case 'inlineStr': return stringText(child(cell, 'is'));
    case 'b': return value === '1' ? 'TRUE' : 'FALSE';
    case 'str': case 'e': case 'd': return value;
    // A long number such as an ISBN can be stored as 9.780349435497E12, with every digit still there.
    default: return value && Number.isFinite(Number(value)) ? String(Number(value)) : value;
  }
}

export function readXlsx(bytes: Uint8Array): Workbook {
  let size = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (file) => {
      if (!/\.(xml|rels)$/i.test(file.name) || /\/(theme|drawings|media)\//i.test(file.name)) return false;
      size += file.originalSize;
      return size <= maxUnzippedBytes;
    } });
  } catch { throw new Error('This file is damaged. Download the template again, or save your copy again in your spreadsheet program.'); }
  if (size > maxUnzippedBytes) throw new Error('This file has far more in it than a template needs. Copy your rows into a fresh template and try again.');
  const xml = (path: string) => files[path] ? parseXml(strFromU8(files[path])) : undefined;
  const resolve = (folder: string, target: string) => target.startsWith('/') ? target.slice(1) : `${folder}${target}`;
  const links = (path: string) => all(child(xml(path), 'Relationships'), 'Relationship').map((link) => link.attributes);

  const workbookPath = resolve('', links('_rels/.rels').find((link) => link.Type?.endsWith('/officeDocument'))?.Target ?? 'xl/workbook.xml');
  const workbook = child(xml(workbookPath), 'workbook');
  if (!workbook) throw new Error('This isn’t an Excel workbook. Save it as .xlsx or .csv and try again.');
  const folder = workbookPath.slice(0, workbookPath.lastIndexOf('/') + 1);
  const parts = links(`${folder}_rels/${workbookPath.slice(folder.length)}.rels`);
  const stringsPath = parts.find((link) => link.Type?.endsWith('/sharedStrings'))?.Target;
  const strings = stringsPath ? all(child(xml(resolve(folder, stringsPath)), 'sst'), 'si').map(stringText) : [];

  const sheets = all(child(workbook, 'sheets'), 'sheet').flatMap((sheet): Sheet[] => {
    const linkId = Object.entries(sheet.attributes).find(([name]) => /:id$/.test(name))?.[1];
    const path = parts.find((item) => item.Id === linkId)?.Target;
    const data = path && child(child(xml(resolve(folder, path)), 'worksheet'), 'sheetData');
    if (!data) return [];
    // Positions are optional. Without one, a row or cell follows the last.
    let row = 0;
    const rows = all(data, 'row').map((node): SheetRow => {
      row = Number(node.attributes.r) || row + 1;
      const cells: string[] = [];
      let column = -1;
      for (const cell of all(node, 'c')) {
        column = cell.attributes.r ? columnIndex(cell.attributes.r) : column + 1;
        const text = cellText(cell, strings);
        // Excel allows 16384 columns, so anything past that is damage.
        if (text && column >= 0 && column < 16384) cells[column] = text;
      }
      return { row, cells: Array.from(cells, (text) => text ?? '') };
    });
    return [{ name: sheet.attributes.name ?? '', rows: rows.filter((item) => item.cells.length) }];
  });
  return { sheets, date1904: /^(1|true)$/i.test(child(workbook, 'workbookPr')?.attributes.date1904 ?? '') };
}
