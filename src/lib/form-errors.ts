/**
 * The app-wide rule for a form that fails to save: say why, and put the cursor where the fix
 * goes. A toast alone leaves the user hunting a long form for the one field it means.
 *
 * - The server rejects with `fail(status, { error, field })` — see `$lib/server/form-errors.ts`.
 *   `field` is the name of the value that's wrong, as the form posts it.
 * - The form's enhance callback hands the result to `reportFormError(formElement, data)`,
 *   which shows the toast, scrolls the field into view, focuses it, and marks it red until
 *   it's changed.
 *
 * The field is found by, in order: `data-field="<field>"`, `id="<field>"`, then
 * `name="<field>"`. Give a control whose `id` differs from the posted name — a lookup behind a
 * hidden input, a pair of time pickers — a `data-field` on it or on its wrapper; on a wrapper,
 * the first empty required control inside is focused, else the first control. Rows of a
 * repeated section use `<section>.<index>` (e.g. `deliveryAddresses.2`).
 */
import { toast } from '$lib/components/ui/sonner';

/** A validation failure: the message to show and, when it's about one field, which. */
export interface FormError {
	message: string;
	field?: string;
}

const FOCUSABLE =
	'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

function controlWithin(el: Element | null): HTMLElement | null {
	if (!el) return null;
	if (el.matches(FOCUSABLE)) return el as HTMLElement;
	const controls = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)];
	// Something to type into, not a radio, checkbox or button that happens to come first.
	const fillable = controls.filter(
		(c) =>
			(c instanceof HTMLInputElement && !['radio', 'checkbox', 'button', 'submit'].includes(c.type)) ||
			c instanceof HTMLTextAreaElement
	) as (HTMLInputElement | HTMLTextAreaElement)[];
	const empty = fillable.filter((c) => !c.value.trim());
	return empty.find((c) => c.required) ?? empty[0] ?? fillable[0] ?? controls[0] ?? null;
}

/** Where `field` lives inside `root`, or null when it isn't on screen (a closed tab, say). */
export function findField(root: ParentNode, field: string): HTMLElement | null {
	const name = CSS.escape(field);
	return (
		controlWithin(root.querySelector(`[data-field="${name}"]`)) ??
		controlWithin(root.querySelector(`#${name}`)) ??
		controlWithin(root.querySelector(`[name="${name}"]:not([type="hidden"])`))
	);
}

function markInvalid(el: HTMLElement) {
	el.setAttribute('aria-invalid', 'true');
	const before = 'value' in el ? String((el as HTMLInputElement).value) : '';
	const clear = () => {
		el.removeAttribute('aria-invalid');
		el.removeEventListener('input', clear);
		el.removeEventListener('change', clear);
		el.removeEventListener('click', onClick);
		el.removeEventListener('blur', onBlur);
	};
	// A select trigger or similar button is "changed" once it's opened; a lookup is filled by
	// picking from its list, which sets the value without an input event — so also check on blur.
	const onClick = () => {
		if (el instanceof HTMLButtonElement) clear();
	};
	const onBlur = () => {
		if ('value' in el && String((el as HTMLInputElement).value) !== before) clear();
	};
	el.addEventListener('input', clear);
	el.addEventListener('change', clear);
	el.addEventListener('click', onClick);
	el.addEventListener('blur', onBlur);
}

/** Scrolls to the field, focuses it and marks it invalid. False when it can't be found. */
export function focusField(root: ParentNode | null | undefined, field: unknown): boolean {
	if (!root || typeof field !== 'string' || !field) return false;
	const el = findField(root, field);
	if (!el) return false;
	el.scrollIntoView({ block: 'center', behavior: 'smooth' });
	el.focus({ preventScroll: true });
	markInvalid(el);
	return true;
}

/** The standard failure handling for an enhanced form: toast the message, then focus the field. */
export function reportFormError(
	form: ParentNode | null | undefined,
	data: Record<string, unknown> | undefined,
	fallback = 'Terjadi kesalahan.'
): void {
	toast.error(typeof data?.error === 'string' && data.error ? data.error : fallback);
	focusField(form, data?.field);
}
