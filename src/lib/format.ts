import { MONTHS_SHORT } from './field-format';

// Rupiah amounts are shown as plain grouped numbers (no "Rp" prefix) — the column header/context
// already conveys the currency, so the symbol is redundant clutter in a dense grid of numbers.
const idrFormatter = new Intl.NumberFormat('id-ID', {
	maximumFractionDigits: 0
});

export function formatCurrency(value: number): string {
	return idrFormatter.format(value);
}

/** dd-MMM-yyyy in local time, like every other date the app shows (see $lib/field-format). */
export function formatDate(value: string | Date): string {
	const date = typeof value === 'string' ? new Date(value) : value;
	if (Number.isNaN(date.getTime())) return '-';
	const day = String(date.getDate()).padStart(2, '0');
	return `${day}-${MONTHS_SHORT[date.getMonth()]}-${date.getFullYear()}`;
}

// One formatter for every call: building an Intl.NumberFormat is far dearer than using one, and a
// grid of a few hundred rows calls this thousands of times.
const numberFormatter = new Intl.NumberFormat('id-ID');

export function formatNumber(value: number): string {
	return numberFormatter.format(value);
}

const timeFormatter = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' });

export function formatTime(value: string | Date): string {
	const date = typeof value === 'string' ? new Date(value) : value;
	if (Number.isNaN(date.getTime())) return '-';
	return timeFormatter.format(date);
}

const ORDER_TYPE_LABEL: Record<string, string> = { '1.Order Online': 'Online', '2.Order Offline': 'Offline', '3.Online': 'B2B' };

/** `sd_SO1.TipeTransaksi` as people say it: "1.Order Online" → Online, "3.Online" → B2B. */
export const orderTypeLabel = (value: string) => ORDER_TYPE_LABEL[value] ?? value.replace(/^\d+\.\s*/, '');
