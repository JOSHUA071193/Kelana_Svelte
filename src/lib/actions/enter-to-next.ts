/**
 * Svelte action for a `<form>`: pressing Enter in a text-like field moves focus to the next field
 * in the form (matching visual/tab order) instead of submitting right away — the classic
 * desktop/ERP data-entry pattern. Only Enter on the LAST field actually submits, and it does so by
 * clicking the form's own submit button (found *within* the form), so a Dialog's close button —
 * which lives outside the `<form>` in this app's dialogs — is never mistaken for "Save".
 *
 * Select triggers, switches, and checkboxes are left alone: Enter there keeps its native meaning
 * (open the dropdown, toggle the switch, ...) rather than being hijacked to "jump to next field".
 * They still count as stops when computing where "next"/"last" is, so Enter from a text field
 * correctly lands on — or skips past, once the user tabs on manually — the field after them.
 *
 * Shift+Enter moves to the *previous* field instead, mirroring Shift+Tab.
 *
 * A field marked `data-enter-submit` submits on Enter even when it is not the last stop — for a
 * form like login, where a trailing "remember me" checkbox would otherwise swallow the Enter
 * pressed in the password field.
 *
 * Usage: `<form use:enterToNext> ... </form>`
 */
const FIELD_SELECTOR = [
	'input:not([type="hidden"]):not([disabled])',
	'textarea:not([disabled])',
	'button[aria-haspopup="listbox"]:not([disabled])',
	'button[role="switch"]:not([disabled])',
	'button[role="checkbox"]:not([disabled])'
].join(',');

const NON_TEXT_INPUT_TYPES = new Set(['checkbox', 'radio', 'submit', 'button', 'file', 'range', 'color']);

export function enterToNext(form: HTMLFormElement) {
	function handleKeydown(e: KeyboardEvent) {
		if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey) return;

		const target = e.target;
		if (!(target instanceof HTMLInputElement) || NON_TEXT_INPUT_TYPES.has(target.type)) return;

		const fields = [...form.querySelectorAll<HTMLElement>(FIELD_SELECTOR)];
		const index = fields.indexOf(target);
		if (index === -1) return;

		// Consume the keypress even at either end of the sequence — otherwise it falls through to
		// the browser's own "Enter submits the form" default, which is exactly what this whole
		// action exists to prevent.
		e.preventDefault();

		if (!e.shiftKey && target.dataset.enterSubmit !== undefined) {
			form.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
			return;
		}

		if (e.shiftKey) {
			if (index > 0) {
				const prev = fields[index - 1];
				prev.focus();
				if (prev instanceof HTMLInputElement) prev.select();
			}
			return;
		}

		if (index < fields.length - 1) {
			const next = fields[index + 1];
			next.focus();
			if (next instanceof HTMLInputElement) next.select();
			return;
		}

		form.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
	}

	form.addEventListener('keydown', handleKeydown);
	return {
		destroy() {
			form.removeEventListener('keydown', handleKeydown);
		}
	};
}
