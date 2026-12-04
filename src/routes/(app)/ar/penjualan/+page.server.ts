import { arapActions, loadArap } from '$lib/server/arap-route';
import type { Actions, PageServerLoad } from './$types';

/** Penjualan (AR01) — see $lib/server/arap-route. */
export const load: PageServerLoad = ({ url, locals }) => loadArap('ar-penjualan', url, locals);

export const actions: Actions = arapActions('ar-penjualan');
