import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	getSaldoAwalCurr,
	isTahun,
	listSaldoAwal,
	listTahun,
	retrieveSaldoAwal,
	updateSaldoAwal,
	TAHUN_MAX,
	TAHUN_MIN
} from '$lib/server/repositories/saldo-awal-gl';
import type { Actions, PageServerLoad } from './$types';

/** `?tahun=` picks the year; without it the current year, as the old page did when none was set. */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const t = Number(url.searchParams.get('tahun'));
	const tahun = isTahun(t) ? t : new Date().getFullYear();
	const [member, years, result] = await Promise.all([
		getMemberInfo(memberId),
		listTahun(memberId),
		listSaldoAwal(memberId, tahun, parseTableParams(url, '', 15))
	]);
	return { memberId, member, tahun, years, result, tahunMin: TAHUN_MIN, tahunMax: TAHUN_MAX };
};

export const actions: Actions = {
	/** "Retrieve" with the old dialog_tahun check. */
	retrieve: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const tahun = Number((await request.formData()).get('tahun'));
		if (!isTahun(tahun)) return fail(400, { error: 'Entry data Tahun salah, periksa kembali.' });
		const memberId = await getMemberId(locals.user.username);
		if (!memberId) return fail(400, { error: 'Akun Anda belum terhubung ke Member.' });
		try {
			return { success: true, tahun, added: await retrieveSaldoAwal(memberId, tahun, locals.user.username) };
		} catch (err) {
			console.error('[saldo-awal-gl retrieve]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	},
	/**
	 * The old Edit and its Calculate rule: RP rows keep rate 1; Saldo Awal Rp = Saldo Awal × Rate RP.
	 * Saldo Awal may be negative (a credit balance).
	 */
	save: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const form = await request.formData();
		const str = (k: string) => String(form.get(k) ?? '').trim();
		const tahun = Number(str('tahun'));
		const accountNo = str('accountNo');
		if (!isTahun(tahun) || !accountNo) return fail(400, { error: 'Data tidak valid.' });
		const memberId = await getMemberId(locals.user.username);
		const currId = await getSaldoAwalCurr(memberId, tahun, accountNo);
		if (currId === undefined) return fail(404, { error: 'Saldo awal tidak ditemukan.' });

		const saldoAwal = str('saldoAwal') === '' ? 0 : Number(str('saldoAwal'));
		if (!Number.isFinite(saldoAwal) || Math.abs(saldoAwal) > 9_999_999_999_999_999.99) return fail(400, { error: 'Saldo Awal tidak valid.' });
		let rateRp = 1;
		if (currId !== 'RP') {
			rateRp = str('rateRp') === '' ? 0 : Number(str('rateRp'));
			if (!Number.isFinite(rateRp) || rateRp <= 0 || rateRp > 9_999_999_999_999_999.99) return fail(400, { error: 'Rate RP harus lebih dari 0.' });
		}
		const round2 = (v: number) => Math.round(v * 100) / 100;
		const saldoAwalRp = round2(round2(saldoAwal) * round2(rateRp));
		if (Math.abs(saldoAwalRp) > 9_999_999_999_999_999.99) return fail(400, { error: 'Saldo Awal Rp terlalu besar.' });
		try {
			const ok = await updateSaldoAwal(memberId, tahun, accountNo, { saldoAwal: round2(saldoAwal), rateRp: round2(rateRp), saldoAwalRp }, locals.user.username);
			return ok ? { success: true } : fail(404, { error: 'Saldo awal tidak ditemukan.' });
		} catch (err) {
			console.error('[saldo-awal-gl save]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	}
};
