import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { getSalesmanOptions } from '$lib/server/repositories/customers';
import { isSalesLogin, linkSalesman, listSalesmanLinks } from '$lib/server/repositories/salesman-link';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const [member, result, salesmen] = await Promise.all([
		getMemberInfo(memberId),
		listSalesmanLinks(memberId, parseTableParams(url, '', 20)),
		// The old dialog's list: active salesmen not yet tied to a login.
		getSalesmanOptions(memberId)
	]);
	return { memberId, member, result, salesmen };
};

export const actions: Actions = {
	link: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const form = await request.formData();
		const userName = String(form.get('userName') ?? '').trim();
		const salesmanId = String(form.get('salesmanId') ?? '').trim();
		const memberId = await getMemberId(locals.user.username);
		if (!(await isSalesLogin(memberId, userName))) return fail(404, { error: 'User tidak ditemukan.' });
		const options = await getSalesmanOptions(memberId);
		if (!options.some((o) => o.value === salesmanId)) {
			console.warn(`[link-salesman] ${userName} ditolak: salesman "${salesmanId}" tidak ada di daftar`);
			return fail(400, { error: 'Salesman wajib dipilih dari daftar (aktif dan belum dipakai user lain).' });
		}
		try {
			await linkSalesman(memberId, userName, salesmanId);
			return { success: true, focusId: userName };
		} catch (err) {
			console.error('[link-salesman]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	}
};
