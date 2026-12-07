import { bayarActions, loadBayar } from '$lib/server/bayar-route';
import type { Actions, PageServerLoad } from './$types';

/** AR05 Pembayaran Piutang Dagang & Uang Muka Penjualan — see $lib/server/bayar-route. */
export const load: PageServerLoad = ({ url, locals }) => loadBayar('ar', url, locals);

export const actions: Actions = bayarActions('ar');
