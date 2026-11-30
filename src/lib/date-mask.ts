/**
 * Typing rules for the date field (`DateField`): DD-MM-YYYY, guarded while it's being typed
 * rather than only checked afterwards. Kept free of the DOM so the rules can be tested alone.
 *
 * While typing:
 * - a day can't pass 31 and a month can't pass 12; a first digit that can only start a
 *   single-digit value (4–9 for a day, 2–9 for a month) is completed with a leading zero;
 * - a month that the day already rules out (31 in April, 30 in February) is refused;
 * - a year can only be typed toward one inside the allowed range;
 * - "/", "." "-" or a space after a single digit pads it ("1/3/26" → 01-03-26).
 *
 * On leaving the field (`completeDate`) a two-digit year becomes 20xx, and the whole date must
 * exist — 29-02-2025 is refused with a message instead of silently snapping back.
 */

export interface DateRange {
	minYear: number;
	maxYear: number;
}

export const DEFAULT_DATE_RANGE: DateRange = { minYear: 1900, maxYear: 2099 };

const SEPARATOR = /[/.\-\s]/;

/** Three-letter stems per month, Indonesian first: "Agu"/"Aug", "Okt"/"Oct", "Des"/"Dec", "Mei"/"May". */
const MONTH_WORDS = [
	['jan'],
	['feb', 'peb'],
	['mar'],
	['apr'],
	['mei', 'may'],
	['jun'],
	['jul'],
	['agu', 'aug'],
	['sep'],
	['okt', 'oct'],
	['nov', 'nop'],
	['des', 'dec']
];

/** Days a month can have in any year — February counts 29 here; the leap year is checked at the end. */
function maxDays(month: number): number {
	return [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 31;
}

function dayFits(day: string, month: string): boolean {
	return day.length < 2 || Number(day) <= maxDays(Number(month));
}

/**
 * Whether typing can still reach a year inside the range. One or two digits are always allowed —
 * they may be the 20xx shorthand; from three digits on, they must begin a year in range.
 */
function yearReachable(prefix: string, range: DateRange): boolean {
	if (prefix.length <= 2) return true;
	const low = Number(prefix.padEnd(4, '0'));
	const high = Number(prefix.padEnd(4, '9'));
	return high >= range.minYear && low <= range.maxYear;
}

/**
 * The masked text for whatever is in the field. `forward` is true while characters are being
 * added: only then does a finished day or month get its trailing "-", so Backspace can step
 * back over it instead of having it put straight back.
 */
/**
 * Puts other ways of writing a date into day/month/year order with digits: a pasted ISO date
 * (2026-03-01, not day 20 of month 26), the app's own display form (13-Mar-2026), or a month
 * written out in Indonesian or English.
 */
function normalizeDateText(raw: string): string {
	const isoLike = /^\s*(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\s*$/.exec(raw);
	if (isoLike) raw = `${isoLike[3]}/${isoLike[2]}/${isoLike[1]}`;
	return raw.replace(/[a-z]+/gi, (word) => {
		const month = MONTH_WORDS.findIndex((names) => names.some((n) => word.toLowerCase().startsWith(n)));
		return month === -1 ? word : `/${String(month + 1).padStart(2, '0')}/`;
	});
}

export function maskDateTyping(raw: string, forward: boolean, range: DateRange = DEFAULT_DATE_RANGE): string {
	raw = normalizeDateText(raw);
	const seg = ['', '', ''];
	let at = 0;

	for (const ch of raw) {
		if (at > 2) break;
		if (/\d/.test(ch)) {
			if (at === 0) {
				if (seg[0] === '') {
					if (ch > '3') {
						seg[0] = `0${ch}`;
						at = 1;
					} else seg[0] = ch;
				} else {
					const day = seg[0] + ch;
					if (Number(day) < 1 || Number(day) > 31) continue;
					seg[0] = day;
					at = 1;
				}
			} else if (at === 1) {
				if (seg[1] === '') {
					if (ch > '1') {
						const month = `0${ch}`;
						if (!dayFits(seg[0], month)) continue;
						seg[1] = month;
						at = 2;
					} else seg[1] = ch;
				} else {
					const month = seg[1] + ch;
					if (Number(month) < 1 || Number(month) > 12 || !dayFits(seg[0], month)) continue;
					seg[1] = month;
					at = 2;
				}
			} else {
				const year = seg[2] + ch;
				if (year.length > 4 || !yearReachable(year, range)) continue;
				seg[2] = year;
			}
		} else if (SEPARATOR.test(ch) && at < 2 && seg[at].length === 1) {
			const padded = `0${seg[at]}`;
			if (padded === '00') continue;
			if (at === 1 && !dayFits(seg[0], padded)) continue;
			seg[at] = padded;
			at += 1;
		}
		// Any other character — letters, a separator with nothing to finish — is dropped.
	}

	let text = seg[0];
	if (at >= 1 && (seg[1] || forward)) text += `-${seg[1]}`;
	if (at >= 2 && (seg[2] || forward)) text += `-${seg[2]}`;
	return text;
}

export type DateResult = { iso: string } | { error: string };

/** Reads the field once it's left: `''` for empty, an ISO date, or what's wrong with it. */
export function completeDate(text: string, range: DateRange = DEFAULT_DATE_RANGE): DateResult {
	if (!text.trim()) return { iso: '' };
	// Read from the text itself, not from the mask: the mask drops digits it can't place, and
	// "01-03-1850" must be refused, not turned into 2018 from the "18" that survived.
	const normalized = normalizeDateText(text).trim();
	let parts = normalized.split(/[/.\-\s]+/).filter(Boolean);
	if (parts.length === 1 && /^(\d{6}|\d{8})$/.test(parts[0])) {
		parts = [parts[0].slice(0, 2), parts[0].slice(2, 4), parts[0].slice(4)];
	}
	const [rawDay = '', rawMonth = '', rawYear = ''] = parts;
	const incomplete = { error: `Tanggal "${text}" belum lengkap — isi dengan format DD-MM-YYYY.` };
	if (parts.length !== 3 || !parts.every((p) => /^\d+$/.test(p))) return incomplete;
	if (rawDay.length > 2 || rawMonth.length > 2 || (rawYear.length !== 2 && rawYear.length !== 4)) {
		return incomplete;
	}
	const day = rawDay.padStart(2, '0');
	const month = rawMonth.padStart(2, '0');
	const year = rawYear.length === 2 ? String(2000 + Number(rawYear)) : rawYear;

	if (Number(year) < range.minYear || Number(year) > range.maxYear) {
		return { error: `Tahun harus antara ${range.minYear} dan ${range.maxYear}.` };
	}
	const date = new Date(Number(year), Number(month) - 1, Number(day));
	if (
		date.getFullYear() !== Number(year) ||
		date.getMonth() !== Number(month) - 1 ||
		date.getDate() !== Number(day)
	) {
		return { error: `Tanggal ${day}-${month}-${year} tidak ada.` };
	}
	return { iso: `${year}-${month}-${day}` };
}

/** ISO date moved by whole days, in local time. */
export function shiftIsoDate(iso: string, days: number): string {
	const [y, m, d] = iso.split('-').map(Number);
	const date = new Date(y, m - 1, d + days);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
