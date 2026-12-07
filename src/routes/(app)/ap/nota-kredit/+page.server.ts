import { loadNota, notaActions } from '$lib/server/nota-route';
import type { Actions, PageServerLoad } from './$types';

/** Nota Kredit AP (AP04) — see $lib/server/nota-route. */
export const load: PageServerLoad = ({ url, locals }) => loadNota('ap-nk', url, locals);

export const actions: Actions = notaActions('ap-nk');
