import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { listReturPo, listReturProduk } from '$lib/server/repositories/retur-pembelian';
import type { RequestHandler } from './$types';

/**
 * The form's lookup windows:
 *   ?kind=po&prinsipal=   the prinsipal's processed P.O's (sp_retrieve_PurchaseOrder_LBK)
 *   ?kind=produk&lbk=     the draft return's products (ddw_mProduk_by_Divisi_dan_Prinsipal)
 */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const kind = url.searchParams.get('kind');
	if (kind === 'po') return json(await listReturPo(memberId, url.searchParams.get('prinsipal') ?? ''));
	if (kind === 'produk') {
		const id = Number(url.searchParams.get('lbk'));
		if (!Number.isSafeInteger(id) || id <= 0) error(400, 'Retur tidak valid.');
		return json(await listReturProduk(memberId, id));
	}
	error(400, 'Lookup tidak dikenal.');
};
