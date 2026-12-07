import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId } from '$lib/server/member';
import { getGlPilihan, saveGlPilihan } from '$lib/server/repositories/report-gl';
import { getMobileTanggal, listMobileAktivitas, listMobileTanggal } from '$lib/server/repositories/mobile-aktivitas';
import type { Actions, PageServerLoad } from './$types';

/** Report › Mobile App › Aktivitas (COT ReportMOB01); `?absen=` is the chosen day (AbsenID1). */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const p = await getGlPilihan(memberId, locals.user.username);
	const pilihan = { tglStart: p.tglStart, tglEnd: p.tglEnd };
	const result = await listMobileTanggal(pilihan, parseTableParams(url, '', 10));
	const absen = Number(url.searchParams.get('absen'));
	const selected = Number.isSafeInteger(absen) && absen > 0 ? await getMobileTanggal(absen) : undefined;
	const [visits, calls] = selected
		? [await listMobileAktivitas(memberId, absen, 'Visit'), await listMobileAktivitas(memberId, absen, 'Call')]
		: [[], []];
	return { pilihan, result, selected: selected ?? null, visits, calls };
};

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

export const actions: Actions = {
	/** "Pilih Tanggal" (dialog_tgl_tgl), saved for the user. */
	pilih: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const form = await request.formData();
		const tglStart = String(form.get('tglStart') ?? '').trim();
		const tglEnd = String(form.get('tglEnd') ?? '').trim();
		if (!isDate(tglStart)) return fail(400, { error: 'Mulai Tanggal wajib diisi.' });
		if (!isDate(tglEnd)) return fail(400, { error: 'Sampai Dengan wajib diisi.' });
		if (tglEnd < tglStart) return fail(400, { error: 'Sampai Dengan tidak boleh sebelum Mulai Tanggal.' });
		try {
			await saveGlPilihan(locals.user.username, { tglStart, tglEnd });
		} catch (err) {
			console.error('[mobile aktivitas pilih]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
		return { success: true };
	}
};
