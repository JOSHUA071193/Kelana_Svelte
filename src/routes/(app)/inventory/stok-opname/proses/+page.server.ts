import { loadStokOpname, stokOpnameActions } from '$lib/server/stok-opname-route';
import type { Actions, PageServerLoad } from './$types';

/** Proses Stok Opname & Adjustment (Inventory243) — see $lib/server/stok-opname-route. */
export const load: PageServerLoad = ({ url, locals }) => loadStokOpname('proses', url, locals);

export const actions: Actions = stokOpnameActions('proses');
