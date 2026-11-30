import { MONTHS_SHORT as MONTHS } from '$lib/field-format';

/**
 * `08-Jun-2021 14:52` — an audit stamp in the app's one date format (dd-MMM-yyyy, Indonesian
 * month names, see $lib/field-format). The `mssql` driver reads a `datetime` as UTC, so the UTC
 * getters give back exactly the wall-clock time stored in the column.
 */
export function formatLegacyStamp(value: Date | string | null | undefined): string {
	if (!value) return '';
	const d = new Date(value);
	if (Number.isNaN(d.getTime())) return '';
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${pad(d.getUTCDate())}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** `14-Oct-2021` — the date-only form, for document dates. Same UTC reading as above. */
export function formatLegacyDate(value: Date | string | null | undefined): string {
	return formatLegacyStamp(value).slice(0, 11);
}
