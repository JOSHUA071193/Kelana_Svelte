import { arapActions, loadArap } from '$lib/server/arap-route';
import type { Actions, PageServerLoad } from './$types';

/** Retur Pembelian (AP02) — see $lib/server/arap-route. */
export const load: PageServerLoad = ({ url, locals }) => loadArap('ap-retur', url, locals);

export const actions: Actions = arapActions('ap-retur');
