import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getMutasi, listMutasiCustomers, listMutasiProduk } from '$lib/server/repositories/mutasi-pengeluaran';
import type { RequestHandler } from './$types';

/**
 * The form's lookup windows:
 *   ?kind=customer        the member's customers (ddw_mCustomer)
 *   ?kind=produk&mt=      products for a draft, with the stock left in its source warehouse (ddw_mProduk_by_Divisi)
 */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const kind = url.searchParams.get('kind');
	if (kind === 'customer') return json(await listMutasiCustomers(memberId));
	if (kind === 'produk') {
		const id = Number(url.searchParams.get('mt'));
		if (!Number.isSafeInteger(id) || id <= 0 || !(await getMutasi(memberId, 'mutasi', id))) error(400, 'Mutasi tidak valid.');
		return json(await listMutasiProduk(memberId, id));
	}
	error(400, 'Lookup tidak dikenal.');
};
