import { loadNota, notaActions } from '$lib/server/nota-route';
import type { Actions, PageServerLoad } from './$types';

/** Nota Debet AR (AR03) — see $lib/server/nota-route. */
export const load: PageServerLoad = ({ url, locals }) => loadNota('ar-nd', url, locals);

export const actions: Actions = notaActions('ar-nd');
