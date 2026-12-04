import { loadNota, notaActions } from '$lib/server/nota-route';
import type { Actions, PageServerLoad } from './$types';

/** Nota Kredit AR (AR04) — see $lib/server/nota-route. */
export const load: PageServerLoad = ({ url, locals }) => loadNota('ar-nk', url, locals);

export const actions: Actions = notaActions('ar-nk');
