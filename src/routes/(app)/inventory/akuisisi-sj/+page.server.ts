import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	addItemKembali,
	deleteItemKembali,
	getAkuisisi,
	listAkuisisi,
	listAkuisisiLines,
	listItemKembali,
	prosesAkuisisi
} from '$lib/server/repositories/akuisisi-sj';
import type { AkuisisiAksi } from '$lib/types/akuisisi-sj';
import type { Actions, PageServerLoad } from './$types';

/** `?sj=` the note open in the popup. */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const [member, result] = await Promise.all([getMemberInfo(memberId), listAkuisisi(memberId, parseTableParams(url, '', 10))]);
	const sjParam = Number(url.searchParams.get('sj'));
	const selected = Number.isSafeInteger(sjParam) && sjParam > 0 ? await getAkuisisi(memberId, sjParam) : undefined;
	const [lines, kembali] = selected ? await Promise.all([listAkuisisiLines(memberId, sjParam), listItemKembali(memberId, sjParam)]) : [[], []];
	return { memberId, member, result, sjId: selected?.id ?? null, selected: selected ?? null, lines, kembali };
};

const AKSI: AkuisisiAksi[] = ['terimaFull', 'batalSemua', 'kembaliSebagian'];
const idOf = (form: FormData, k: string) => {
	const v = Number(form.get(k));
	return Number.isSafeInteger(v) && v > 0 ? v : 0;
};

export const actions: Actions = {
	/** Terima Full / Batal Semua / Kembali Sebagian ("Yakin mau diproses ?"). */
	proses: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const form = await request.formData();
		const sjId = idOf(form, 'sjId');
		const aksi = String(form.get('aksi') ?? '') as AkuisisiAksi;
		if (!sjId || !AKSI.includes(aksi)) return fail(400, { error: 'Permintaan tidak valid.' });
		try {
			const r = await prosesAkuisisi(memberId, sjId, aksi, locals.user.username);
			return r.ok ? { success: true, message: r.message } : fail(400, { error: r.error });
		} catch (err) {
			console.error('[akuisisi-sj proses]', err);
			return fail(500, { error: 'Gagal Proses Approved Dokumen, periksa kembali' });
		}
	},

	/** "Retur Sebagian" on one item. */
	returSebagian: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const form = await request.formData();
		const sjId2 = idOf(form, 'sjId2');
		const qty = Number(form.get('qty'));
		if (!sjId2) return fail(400, { error: 'Item tidak valid.' });
		try {
			const r = await addItemKembali(memberId, sjId2, qty);
			return r.ok ? { success: true, message: r.message } : fail(400, { error: r.error });
		} catch (err) {
			console.error('[akuisisi-sj returSebagian]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	},

	/** Item Kembali "Delete Item". */
	hapusKembali: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const sjId2 = idOf(await request.formData(), 'sjId2');
		if (!sjId2) return fail(400, { error: 'Item tidak valid.' });
		try {
			if (!(await deleteItemKembali(memberId, sjId2))) return fail(404, { error: 'Item tidak ditemukan atau surat jalan sudah diproses.' });
		} catch (err) {
			console.error('[akuisisi-sj hapusKembali]', err);
			return fail(500, { error: 'Gagal menghapus dari database.' });
		}
		return { success: true, message: 'Item kembali dihapus.' };
	}
};
