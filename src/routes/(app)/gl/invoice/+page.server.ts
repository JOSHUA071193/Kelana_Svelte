import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { getGlInvoice, listGlInvoice, listGlInvoiceLines, prosesGlInvoice } from '$lib/server/repositories/gl-invoice';
import type { GlInvoiceTab } from '$lib/types/gl-invoice';
import type { Actions, PageServerLoad } from './$types';

/** `?tab=cetak` the processed invoices (default: those waiting), `?ar=` the one whose items show. */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const tab: GlInvoiceTab = url.searchParams.get('tab') === 'cetak' ? 'cetak' : 'proses';
	const [member, result] = await Promise.all([getMemberInfo(memberId), listGlInvoice(memberId, tab, parseTableParams(url, '', 10))]);
	const arParam = Number(url.searchParams.get('ar'));
	const selected = Number.isSafeInteger(arParam) && arParam > 0 ? await getGlInvoice(memberId, tab, arParam) : undefined;
	const lines = selected ? await listGlInvoiceLines(memberId, arParam) : [];
	return { memberId, member, tab, result, selected: selected ?? null, lines };
};

/** Total Ongkir is a whole rupiah amount (dialog_Invoice's Int64). */
const MAX_ONGKIR = 9_999_999_999_999;

export const actions: Actions = {
	/** "Proses Invoice" (dialog_Invoice). */
	proses: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const form = await request.formData();
		const arId = Number(form.get('arId'));
		if (!Number.isSafeInteger(arId) || arId <= 0) return fail(400, { error: 'Invoice tidak valid.' });
		const raw = String(form.get('totalOngkir') ?? '').trim();
		const ongkir = Number(raw);
		if (!raw || !Number.isSafeInteger(ongkir) || ongkir < 0 || ongkir > MAX_ONGKIR) return fail(400, { error: 'Total Ongkir harus bilangan bulat 0 atau lebih.' });
		try {
			if (!(await prosesGlInvoice(memberId, arId, ongkir, locals.user.username))) return fail(404, { error: 'Invoice tidak ditemukan atau sudah diproses.' });
		} catch (err) {
			console.error('[gl-invoice proses]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
		return { success: true, message: 'Invoice diproses.' };
	}
};
