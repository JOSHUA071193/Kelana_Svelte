/**
 * Reading an uploaded spreadsheet in the browser, for the import dialogs. The file never goes to
 * the server — the `xlsx` package (already shipped for the grid exports) turns it into plain
 * rows, and these helpers read their cells the way people in this office type them.
 */
import { completeDate } from '$lib/date-mask';

/** The first sheet as one object per data row, keyed by header. */
export async function readSheetRows(file: File): Promise<Record<string, unknown>[]> {
	const XLSX = await import('xlsx');
	// `raw` for CSV: left to guess, SheetJS reads "01/10/2026" as US month-first (10 January)
	// and "29.300" as 29.3. Kept as text, both go through the readers below.
	const workbook = file.name.toLowerCase().endsWith('.csv')
		? XLSX.read(await file.text(), { type: 'string', raw: true })
		: XLSX.read(await file.arrayBuffer(), { type: 'array' });
	const sheet = workbook.Sheets[workbook.SheetNames[0]];
	return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '', raw: true });
}

/**
 * The row's number as Excel shows it, for error messages. Not the index + 2: SheetJS skips
 * blank rows, so after one the index drifts. It notes each row's own place (`__rowNum__`,
 * 0-based); `index` is only the fallback for a row that didn't come from `readSheetRows`.
 */
export function sheetRowNumber(row: Record<string, unknown>, index: number): number {
	const at = (row as { __rowNum__?: unknown }).__rowNum__;
	return typeof at === 'number' ? at + 1 : index + 2;
}

/** A header-row sheet written to a file the browser downloads. */
export async function downloadSheet(fileName: string, sheetName: string, rows: unknown[][]): Promise<void> {
	const XLSX = await import('xlsx');
	const workbook = XLSX.utils.book_new();
	XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), sheetName);
	XLSX.writeFile(workbook, fileName);
}

/** The cell under the first header that matches, ignoring case, spacing and a trailing "#". */
export function getField(row: Record<string, unknown>, ...names: string[]): unknown {
	const norm = (s: string) => s.trim().toLowerCase().replace(/#$/, '').replace(/\s+/g, ' ');
	const keys = Object.keys(row);
	for (const name of names) {
		const key = keys.find((k) => norm(k) === norm(name));
		if (key !== undefined) return row[key];
	}
	return '';
}

export function getText(row: Record<string, unknown>, ...names: string[]): string {
	return String(getField(row, ...names) ?? '').trim();
}

/**
 * Excel stores a date as days since 1899-12-30, the time of day as the fraction; read it in UTC
 * so no timezone shifts it. Floored, not rounded: a cell holding 1 Oct 18:00 is still 1 Oct.
 */
function serialToIso(serial: number): string {
	return new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86_400_000).toISOString().slice(0, 10);
}

/** A date cell: an Excel date, `YYYY-MM-DD`, or anything the date fields accept (DD-MM-YYYY…). */
export function readDate(value: unknown): { iso: string } | { error: string } {
	if (typeof value === 'number') return { iso: serialToIso(value) };
	const text = String(value ?? '').trim();
	if (!text) return { error: 'tanggal kosong' };
	if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return { iso: text };
	const parsed = completeDate(text);
	return 'iso' in parsed && !parsed.iso ? { error: 'tanggal kosong' } : parsed;
}

/** 25000, "25000", "25.000" or "25,000" — thousands separators dropped. NaN when not a number. */
export function readNumber(value: unknown): number {
	if (typeof value === 'number') return value;
	const text = String(value ?? '').trim().replace(/\s|rp/gi, '');
	if (!text) return NaN;
	if (/^\d{1,3}([.,]\d{3})+$/.test(text)) return Number(text.replace(/[.,]/g, ''));
	// "0,25" / "2,5": a comma with fewer than three digits after it is a decimal point, as typed here.
	if (/^-?\d+,\d{1,2}$/.test(text)) return Number(text.replace(',', '.'));
	return Number(text);
}

/** "Ya" / "Tidak" style cells; `fallback` when the cell is empty, null when unreadable. */
export function readYesNo(value: unknown, fallback: boolean): boolean | null {
	if (typeof value === 'boolean') return value;
	const text = String(value ?? '').trim().toLowerCase();
	if (!text) return fallback;
	if (['ya', 'y', 'yes', 'true', '1', 'aktif', 'active'].includes(text)) return true;
	if (['tidak', 't', 'no', 'n', 'false', '0', 'nonaktif', 'inactive'].includes(text)) return false;
	return null;
}
