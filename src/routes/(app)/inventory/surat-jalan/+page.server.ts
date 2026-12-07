import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { isIsoDate, resolveRange, saveRange } from '$lib/server/repositories/faktur-penjualan';
import {
	ekspedisiExists,
	getSuratJalan,
	listEkspedisi,
	listSjLines,
	listSuratJalan,
	updateSuratJalan
} from '$lib/server/repositories/surat-jalan';
import { SJ_TABS, type SjTab } from '$lib/types/surat-jalan';
import type { Actions, PageServerLoad } from './$types';

const parseTab = (v: string | null): SjTab => (SJ_TABS.some((t) => t.id === v) ? (v as SjTab) : 'sj');

/** `?tab=sj|full|batal|sebagian`; `?dari=&sampai=` (else the user's Get Data range); `?sj=` the note in the popup. */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const user = locals.user.username;
	const memberId = await getMemberId(user);
	const tab = parseTab(url.searchParams.get('tab'));
	const range = await resolveRange(url, user);
	const [member, ekspedisi, result] = await Promise.all([
		getMemberInfo(memberId),
		listEkspedisi(memberId),
		listSuratJalan(memberId, tab, range.dari, range.sampai, parseTableParams(url, '', 10))
	]);
	const sjParam = Number(url.searchParams.get('sj'));
	const selected = Number.isSafeInteger(sjParam) && sjParam > 0 ? await getSuratJalan(memberId, sjParam) : undefined;
	const lines = selected ? await listSjLines(memberId, sjParam) : [];
	return { memberId, member, tab, range, ekspedisi, result, sjId: selected?.id ?? null, selected: selected ?? null, lines };
};

const text = (form: FormData, k: string) => String(form.get(k) ?? '').trim();

export const actions: Actions = {
	/** "Get Data" (dialog_tgl_tgl): the range, kept for the user as the old action did. */
	getData: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const form = await request.formData();
		const dari = text(form, 'dari');
		const sampai = text(form, 'sampai');
		if (!isIsoDate(dari) || !isIsoDate(sampai)) return fail(400, { error: 'Tanggal awal dan akhir wajib diisi.' });
		if (dari > sampai) return fail(400, { error: 'Tanggal awal tidak boleh setelah tanggal akhir.' });
		try {
			await saveRange(locals.user.username, dari, sampai);
		} catch (err) {
			console.error('[surat-jalan getData]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
		return { success: true, dari, sampai };
	},

	/** "Edit Keterangan": courier, koli note (upper case, as the old form converted it), contact and address. */
	edit: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const form = await request.formData();
		const sjId = Number(form.get('id'));
		const ekspedisiId = Number(form.get('ekspedisiId'));
		const e = {
			ekspedisiId,
			keterangan: text(form, 'keterangan').toUpperCase().slice(0, 100),
			alamat: text(form, 'alamat').slice(0, 250),
			cp1: text(form, 'cp1').slice(0, 75),
			noHp: text(form, 'noHp').slice(0, 25)
		};
		if (!Number.isSafeInteger(sjId) || sjId <= 0) return fail(400, { error: 'Surat jalan tidak valid.' });
		if (!Number.isSafeInteger(ekspedisiId) || ekspedisiId <= 0) return fail(400, { error: 'Ekspedisi wajib dipilih.' });
		if (!e.cp1) return fail(400, { error: 'Kontak personal wajib diisi.' });
		if (!e.noHp) return fail(400, { error: 'No HP wajib diisi.' });
		if (!e.alamat) return fail(400, { error: 'Alamat wajib diisi.' });
		try {
			if (!(await ekspedisiExists(memberId, ekspedisiId))) return fail(400, { error: 'Ekspedisi tidak ditemukan.' });
			if (!(await updateSuratJalan(memberId, sjId, e, locals.user.username))) return fail(404, { error: 'Surat jalan tidak ditemukan.' });
		} catch (err) {
			console.error('[surat-jalan edit]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
		return { success: true };
	}
};
