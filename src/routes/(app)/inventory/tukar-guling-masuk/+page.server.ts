import { loadTukarGuling, tukarGulingActions } from '$lib/server/tukar-guling-route';
import type { Actions, PageServerLoad } from './$types';

/** Tukar Guling Masuk (Inventory29) — see $lib/server/tukar-guling-route. */
export const load: PageServerLoad = ({ url, locals }) => loadTukarGuling('masuk', url, locals);

export const actions: Actions = tukarGulingActions('masuk');
