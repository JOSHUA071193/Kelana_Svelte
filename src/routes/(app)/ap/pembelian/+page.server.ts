import { arapActions, loadArap } from '$lib/server/arap-route';
import type { Actions, PageServerLoad } from './$types';

/** Pembelian (AP01) — see $lib/server/arap-route. */
export const load: PageServerLoad = ({ url, locals }) => loadArap('ap-pembelian', url, locals);

export const actions: Actions = arapActions('ap-pembelian');
