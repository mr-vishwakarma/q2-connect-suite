/**
 * Export table data to PDF using dynamic import to preserve bundle size
 * @param title Document title
 * @param headers Array of column headers
 * @param data Array of arrays containing row data
 * @param filename File name (without extension)
 */
import type { RowInput } from 'jspdf-autotable';

export const exportToPDF = async (
  title: string,
  headers: string[],
  data: RowInput[],
  filename: string = 'export'
) => {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new jsPDF();
  
  doc.setFontSize(18);
  doc.text(title, 14, 22);
  
  doc.setFontSize(11);
  doc.text(`Generated on: ${new Date().toLocaleDateString()}`, 14, 30);

  autoTable(doc, {
    startY: 36,
    head: [headers],
    body: data,
    theme: 'grid',
    headStyles: { fillColor: [249, 115, 22] }, // Primary color
    styles: { fontSize: 10, cellPadding: 3 },
  });

  doc.save(`${filename}.pdf`);
};

const sanitizeSpreadsheetValue = (val: unknown): string | number | boolean | Date | null => {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number' || typeof val === 'boolean' || val instanceof Date) return val;
  const str = String(val);
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
};

/**
 * Export table data to Excel (XLSX) using dynamic import to preserve bundle size
 * @param headers Array of column headers
 * @param data Array of objects containing row data (keys must match headers)
 * @param filename File name (without extension)
 */
export const exportToExcel = async (
  headers: string[],
  data: Record<string, unknown>[],
  filename: string = 'export'
) => {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');

  const headerRow = headers.map((h) => ({ value: sanitizeSpreadsheetValue(h) ?? '', fontWeight: 'bold' as const }));
  const dataRows = data.map((row) => headers.map((h) => ({ value: sanitizeSpreadsheetValue(row[h]) })));

  await writeXlsxFile([headerRow, ...dataRows], { sheet: 'Sheet1' }).toFile(`${filename}.xlsx`);
};
