import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { getGlClosing, prosesGlClosing, saveGlClosingSetting } from '$lib/server/repositories/gl-closing';
import { listGlPerkiraan, listGlReport } from '$lib/server/repositories/report-gl';
import { checkClosingSetting, type GlClosingSetting } from '$lib/types/gl-closing';
import type { GlPilihan } from '$lib/types/report-gl';
import type { Actions, PageServerLoad } from './$types';

/** Proses_ClosingGL2's grid: the trial balance of the month the next closing closes. */
const closingPilihan = (periode: string): GlPilihan => ({ tglStart: '', tglEnd: '', periode, accountNo: '', accountName: '' });

export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const [member, closing, accounts] = await Promise.all([getMemberInfo(memberId), getGlClosing(memberId), listGlPerkiraan(memberId)]);
	const periode = closing?.setting.periode ?? '';
	const trial = periode ? await listGlReport(memberId, 'trial', closingPilihan(periode), parseTableParams(url, '', 15)) : null;
	return { memberId, member, closing, accounts, trial };
};

export const actions: Actions = {
	/** "CLOSING G/L". */
	proses: async ({ locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		try {
			const r = await prosesGlClosing(memberId, locals.user.username);
			return r.ok ? { success: true, message: r.message } : fail(400, { error: r.error });
		} catch (err) {
			console.error('[gl-closing proses]', err);
			return fail(500, { error: 'Proses closing G/L gagal; tidak ada yang tersimpan.' });
		}
	},

	/** Setting: Periode Terakhir and the closing accounts. */
	setting: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const form = await request.formData();
		const str = (k: string) => String(form.get(k) ?? '').trim();
		const v: GlClosingSetting = {
			periode: str('periode'),
			bs1: str('bs1'),
			bs2: str('bs2'),
			is1: str('is1'),
			is2: str('is2'),
			rl1: str('rl1'),
			rl2: str('rl2'),
			rl3: str('rl3')
		};
		const accounts = new Set((await listGlPerkiraan(memberId)).map((a) => a.accountNo));
		const err = checkClosingSetting(v, (no) => accounts.has(no));
		if (err) return fail(400, { error: err });
		try {
			if (!(await saveGlClosingSetting(memberId, v))) return fail(404, { error: 'Member tidak ditemukan.' });
		} catch (e) {
			console.error('[gl-closing setting]', e);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
		return { success: true, message: 'Setting closing disimpan.' };
	}
};
