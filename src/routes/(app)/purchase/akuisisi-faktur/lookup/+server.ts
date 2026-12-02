import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { listUmbSuppliers } from '$lib/server/repositories/uang-muka-pembelian';
import { listAfPo } from '$lib/server/repositories/akuisisi-faktur';
import type { RequestHandler } from './$types';

/**
 * The form's lookup windows:
 *   ?kind=supplier          the member's suppliers (ddw_mSupplier)
 *   ?kind=po&supplier=      the supplier's P.O's with an approved PIB (dropdown_PurchaseOrder_Akuisisi_Faktur)
 */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const kind = url.searchParams.get('kind');
	if (kind === 'supplier') return json(await listUmbSuppliers(memberId));
	if (kind === 'po') return json(await listAfPo(memberId, url.searchParams.get('supplier') ?? ''));
	error(400, 'Lookup tidak dikenal.');
};
