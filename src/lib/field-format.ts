/**
 * Display helpers shared by the date and time fields, and today in local time. Every date the
 * app shows reads dd-MMM-yyyy — 20-Feb-2025, Indonesian month names — and a date being edited
 * DD-MM-YYYY. The typing rules themselves live in $lib/date-mask and $lib/number-mask.
 */
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** `YYYY-MM-DD` as "20-Feb-2025"; '' when it isn't one. */
export function isoToDisplay(iso: string): string {
	const [y, m, d] = iso.split('-');
	if (!y || !m || !d) return '';
	return `${d}-${MONTHS_SHORT[Number(m) - 1] ?? m}-${y}`;
}

/** A `YYYY-MM-DD HH:MM` stamp as "07-Sep-2026 13:27"; '—' when empty. */
export function stampToDisplay(stamp: string | null | undefined): string {
	if (!stamp) return '—';
	const [date, time = ''] = stamp.split(' ');
	return `${isoToDisplay(date)} ${time}`.trim();
}

/**
 * A delivery / receiving window as stored: "08:00 - 10:00", 24-hour, from before to. Edited as two
 * `TimeField`s so it can't be typed any other way.
 */
export const TIME_RANGE = /^([01]\d|2[0-3]):[0-5]\d - ([01]\d|2[0-3]):[0-5]\d$/;

export function formatTimeRange(from: string, to: string): string {
	return `${from} - ${to}`;
}

/**
 * The two times of a stored window, for the pickers. Older rows were typed freely ("Jam 6.00 -
 * 8.00 Pagi", "07.00-09.00"), so any two h:mm / h.mm times in it are read; null when there aren't two.
 */
export function parseTimeRange(text: string | null | undefined): [string, string] | null {
	const times = [...(text ?? '').matchAll(/(\d{1,2})[:.](\d{2})/g)]
		.filter(([, h, m]) => Number(h) <= 23 && Number(m) <= 59)
		.map(([, h, m]) => `${h.padStart(2, '0')}:${m}`);
	return times.length >= 2 ? [times[0], times[1]] : null;
}

/** Numbers are easier to edit than "Feb", so a focused field reverts to digits. */
export function isoToDigits(iso: string): string {
	const [y, m, d] = iso.split('-');
	return y && m && d ? `${d}-${m}-${y}` : '';
}

/**
 * Today as `YYYY-MM-DD` in local time.
 *
 * `new Date().toISOString().slice(0, 10)` looks equivalent but is UTC: in WIB (UTC+7) it
 * still reads as yesterday every day until 07:00 local.
 */
export function todayIso(): string {
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/**
 * Ceiling for the money fields (Limit Kredit, Minimum Order). `MinOrder` is `decimal(18,2)`
 * in SQL Server — 16 integer digits before it overflows (error 8115) — so this stays safely
 * under that regardless of which money field is asking. `LimitKredit` is a `float` and has
 * no real ceiling, but nothing legitimate needs more digits than this either.
 */
export const MAX_MONEY_DIGITS = 15;

/**
 * A real calendar date in `YYYY-MM-DD`, from 1753 on (what SQL Server's `datetime` holds).
 * The server checks this before a date reaches a `CONVERT(date, @x, 23)`, which would
 * otherwise reject 2025-02-30 with a raw conversion error.
 */
export function isValidIsoDate(value: string): boolean {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!m) return false;
	const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
	const date = new Date(Date.UTC(y, mo - 1, d));
	return (
		y >= 1753 &&
		date.getUTCFullYear() === y &&
		date.getUTCMonth() === mo - 1 &&
		date.getUTCDate() === d
	);
}

