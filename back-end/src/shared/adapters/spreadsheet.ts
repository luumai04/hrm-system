import ExcelJS from 'exceljs';

// Adapter: nghiệp vụ chỉ làm việc với mảng hàng, không biết thư viện Excel.
export type Cell = string | number | boolean | null;

function splitCsvLine(line: string) {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) {
      cells.push(current);
      current = '';
    } else current += char;
  }
  return [...cells, current];
}

const cellText = (value: ExcelJS.CellValue) => {
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === 'object' && 'text' in value) return String(value.text);
  return value === null || value === undefined ? '' : String(value);
};

// Hàng đầu tiên là tiêu đề nên được bỏ qua.
export async function readRows(buffer: Buffer, fileName: string): Promise<string[][]> {
  if (fileName.toLowerCase().endsWith('.csv')) {
    const text = buffer.toString('utf8').replace(/^﻿/, '');
    return text.split(/\r?\n/).slice(1).filter((line) => line.trim()).map(splitCsvLine);
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as never);
  const sheet = workbook.worksheets[0];
  const rows: string[][] = [];
  sheet?.eachRow((row, index) => {
    if (index > 1) rows.push((row.values as ExcelJS.CellValue[]).slice(1).map(cellText));
  });
  return rows;
}

interface Sheet {
  name: string;
  header: string[];
  rows: Cell[][];
}

// Sheet phụ (vd. danh mục để tra khi điền file mẫu) đứng sau sheet chính.
export async function buildWorkbook(sheetName: string, header: string[], rows: Cell[][], more: Sheet[] = []) {
  const workbook = new ExcelJS.Workbook();
  for (const data of [{ name: sheetName, header, rows }, ...more]) {
    const sheet = workbook.addWorksheet(data.name);
    sheet.addRow(data.header).font = { bold: true };
    data.rows.forEach((row) => sheet.addRow(row));
    sheet.columns.forEach((column) => {
      column.width = 16;
    });
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export const buildCsv = (header: string[], rows: Cell[][]) =>
  Buffer.from(`﻿${[header, ...rows].map((row) => row.map((c) => `"${String(c ?? '').replaceAll('"', '""')}"`).join(',')).join('\n')}`, 'utf8');
