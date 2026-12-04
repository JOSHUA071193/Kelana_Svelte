import { loadNota, notaActions } from '$lib/server/nota-route';
import type { Actions, PageServerLoad } from './$types';

/** Nota Debet AP (AP03) — see $lib/server/nota-route. */
export const load: PageServerLoad = ({ url, locals }) => loadNota('ap-nd', url, locals);

export const actions: Actions = notaActions('ap-nd');
