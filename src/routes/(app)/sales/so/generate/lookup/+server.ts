import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getDraft, listSoCustomers, listSoProduk } from '$lib/server/repositories/sales-order';
import type { RequestHandler } from './$types';

/**
 * The form's lookup windows:
 *   ?kind=customer&divisi=&salesman=  the salesman's MasterList customers (ddw_mCustomer_by_Salesman)
 *   ?kind=produk&so=                  products for one of the user's drafts (ddw_mProduk_by_Divisi_SO)
 */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const kind = url.searchParams.get('kind');
	if (kind === 'customer') {
		return json(await listSoCustomers(memberId, url.searchParams.get('divisi') ?? '', url.searchParams.get('salesman') ?? ''));
	}
	if (kind === 'produk') {
		const soId = Number(url.searchParams.get('so'));
		if (!Number.isSafeInteger(soId) || soId <= 0 || !(await getDraft(memberId, locals.user.username, soId))) error(400, 'Sales order tidak valid.');
		return json(await listSoProduk(memberId, soId));
	}
	error(400, 'Lookup tidak dikenal.');
};
