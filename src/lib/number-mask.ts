/**
 * The number input mask used by every numeric field in the app (`MaskedNumberInput`), in
 * Indonesian notation: `.` groups thousands, `,` marks decimals — 1.250.000 and 0,25.
 *
 * Kept free of the DOM so the rules can be tested on their own; the component only wires them
 * to keystrokes and the caret.
 */

export interface MaskOptions {
	/** Digits allowed after the decimal comma. 0 = whole numbers only. */
	decimals: number;
	/** Digits allowed before it — keeps values inside the SQL column they end up in. */
	maxIntegerDigits: number;
	allowNegative: boolean;
}

export interface MaskState {
	/** What the field shows. */
	text: string;
	/** The number it means; `null` for an empty field (or a lone "-"). */
	value: number | null;
}

/** Groups on the digit string itself, so a 15-digit value never passes through a lossy Number. */
function group(intDigits: string): string {
	return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Reads whatever is in the field — typed, pasted, or half-edited — into a normalised display and
 * value. A comma is the decimal mark; dots are grouping and are ignored.
 *
 * Only for `pasted` text, a single dot with one or two digits after it ("1234.5", "0.25") is
 * read as a decimal point, since that is plainly what it means. Never for typing: deleting the
 * last digit of "1.250" leaves "1.25", which is still one thousand two hundred and fifty.
 */
export function readMasked(raw: string, options: MaskOptions, pasted = false): MaskState {
	let text = raw.trim();
	const negative = options.allowNegative && text.startsWith('-');

	if (pasted && options.decimals > 0 && !text.includes(',')) {
		const dots = text.split('.').length - 1;
		const afterLastDot = text.slice(text.lastIndexOf('.') + 1);
		if (dots === 1 && /^\d{0,2}$/.test(afterLastDot) && afterLastDot.length !== 3) {
			text = text.replace('.', ',');
		}
	}

	const commaAt = options.decimals > 0 ? text.indexOf(',') : -1;
	const intPart = (commaAt === -1 ? text : text.slice(0, commaAt)).replace(/\D/g, '');
	const fracPart = commaAt === -1 ? '' : text.slice(commaAt + 1).replace(/\D/g, '').slice(0, options.decimals);

	const intDigits = intPart.replace(/^0+(?=\d)/, '').slice(0, options.maxIntegerDigits);
	const hasComma = commaAt !== -1;

	if (intDigits === '' && !hasComma) {
		return { text: negative ? '-' : '', value: null };
	}

	const shownInt = intDigits === '' ? '0' : group(intDigits);
	const shown = `${negative ? '-' : ''}${shownInt}${hasComma ? `,${fracPart}` : ''}`;
	const value = Number(`${negative ? '-' : ''}${intDigits || '0'}.${fracPart || '0'}`);
	return { text: shown, value };
}

/** The display for a value set from outside (a loaded record, a reverted cell). */
export function formatMasked(value: number | null | undefined, options: MaskOptions): string {
	if (value === null || value === undefined || !Number.isFinite(value)) return '';
	const negative = value < 0 && options.allowNegative;
	const fixed = Math.abs(value).toFixed(options.decimals);
	const [intDigits, frac = ''] = fixed.split('.');
	const trimmedFrac = frac.replace(/0+$/, '');
	return `${negative ? '-' : ''}${group(intDigits)}${trimmedFrac ? `,${trimmedFrac}` : ''}`;
}

/**
 * Where the caret belongs after re-masking: after the same number of meaningful characters
 * (digits, and the comma) that preceded it before, so separators appearing or vanishing never
 * make it jump.
 */
export function caretAfter(text: string, meaningfulBefore: number): number {
	if (meaningfulBefore <= 0) return text.startsWith('-') ? 1 : 0;
	let seen = 0;
	for (let i = 0; i < text.length; i++) {
		if (/[\d,-]/.test(text[i])) seen++;
		if (seen === meaningfulBefore) return i + 1;
	}
	return text.length;
}

export function countMeaningful(text: string): number {
	return text.replace(/[^\d,-]/g, '').length;
}
