import { arapActions, loadArap } from '$lib/server/arap-route';
import type { Actions, PageServerLoad } from './$types';

/** Retur Penjualan (AR02) — see $lib/server/arap-route. */
export const load: PageServerLoad = ({ url, locals }) => loadArap('ar-retur', url, locals);

export const actions: Actions = arapActions('ar-retur');
