import { error, json } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { getKwitansi, listKwCustomers, listTagihan, listUangMuka } from '$lib/server/repositories/kwitansi';
import type { RequestHandler } from './$types';

/**
 * The form's lookup windows:
 *   ?kind=customer               the member's active customers (ddw_mCustomer)
 *   ?kind=uangmuka&customer=     the customer's down payments (dropdown_kwitansi_uangmuka)
 *   ?kind=tagihan&kw=            invoices of a Tagihan draft's customer not on a receipt yet (sp_kwitansi_daftar)
 */
export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const kind = url.searchParams.get('kind');
	if (kind === 'customer') return json(await listKwCustomers(memberId));
	if (kind === 'uangmuka') return json(await listUangMuka(memberId, url.searchParams.get('customer') ?? ''));
	if (kind === 'tagihan') {
		const kwId = Number(url.searchParams.get('kw'));
		const kw = Number.isSafeInteger(kwId) && kwId > 0 ? await getKwitansi(memberId, 'tagihan', kwId) : undefined;
		if (!kw) error(400, 'Kwitansi tidak valid.');
		return json(await listTagihan(memberId, kw.customerId));
	}
	error(400, 'Lookup tidak dikenal.');
};
