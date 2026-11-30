import { fail } from '@sveltejs/kit';
import type { FormError } from '$lib/form-errors';

/**
 * Rejects a form action in the shape `reportFormError` reads: `{ error, field }`. Use it for
 * every validation failure that's about one field, so the page can put the cursor on it —
 * see `$lib/form-errors.ts` for the whole rule.
 */
export function failField(field: string, message: string, status = 400) {
	return fail(status, { error: message, field });
}

/** `failField` for a validator that returns a `FormError`. */
export function failForm(err: FormError, status = 400) {
	return fail(status, { error: err.message, field: err.field });
}
