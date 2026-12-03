import { loadTukarGuling, tukarGulingActions } from '$lib/server/tukar-guling-route';
import type { Actions, PageServerLoad } from './$types';

/** Tukar Guling Keluar (Inventory28) — see $lib/server/tukar-guling-route. */
export const load: PageServerLoad = ({ url, locals }) => loadTukarGuling('keluar', url, locals);

export const actions: Actions = tukarGulingActions('keluar');
