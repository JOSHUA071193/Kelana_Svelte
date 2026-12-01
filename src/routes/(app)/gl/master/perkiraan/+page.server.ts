import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	accountNoTaken,
	deactivatePerkiraan,
	getPerkiraanCurrent,
	getPerkiraanLookups,
	insertPerkiraan,
	listPerkiraan,
	updatePerkiraan,
	type PerkiraanValues
} from '$lib/server/repositories/perkiraan';
import { needsNoSeri, type Perkiraan, type PerkiraanLookups } from '$lib/types/perkiraan';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const [member, lookups, result] = await Promise.all([getMemberInfo(memberId), getPerkiraanLookups(), listPerkiraan(memberId, parseTableParams(url, '', 20))]);
	return { memberId, member, lookups, result };
};

/**
 * The old createForm1/editForm1 and their rules: Kode, Nama, Tipe Account and No.Seri in upper
 * case; No.Seri shown (and then required) for KAS/BANK posting accounts and always exactly 4
 * characters when filled ("No.Seri harus 4 digit"); "Perkiraan Posting" is set on create only.
 */
function parseForm(form: FormData, current: Perkiraan | undefined, lookups: PerkiraanLookups): { values: PerkiraanValues } | { error: string } {
	const raw = (n: string) => String(form.get(n) ?? '');
	const str = (n: string) => raw(n).trim();

	const accountNo = str('accountNo').toUpperCase();
	if (!accountNo) return { error: 'Kode Perkiraan wajib diisi.' };
	if (accountNo.length > 25) return { error: 'Kode Perkiraan maksimal 25 karakter.' };
	if (/\s/.test(accountNo)) return { error: 'Kode Perkiraan tidak boleh berisi spasi.' };

	const accountName = str('accountName').toUpperCase();
	if (!accountName) return { error: 'Nama Perkiraan wajib diisi.' };
	if (accountName.length > 250) return { error: 'Nama Perkiraan maksimal 250 karakter.' };

	// Tipe Account keeps the master's exact spelling (a leading space included).
	const tipeAccount = raw('tipeAccount').trimEnd();
	if (!tipeAccount.trim()) return { error: 'Tipe Account wajib dipilih.' };
	if (!lookups.tipeAccount.some((o) => o.value === tipeAccount) && tipeAccount !== current?.tipeAccount) return { error: 'Tipe Account tidak valid.' };

	const currId = str('currId');
	if (!lookups.currency.some((o) => o.value === currId) && currId !== current?.currId) return { error: 'Curr ID wajib dipilih.' };

	const tipePosted = current ? current.tipePosted : form.get('tipePosted') === 'true';
	const noSeri = str('noSeri').toUpperCase();
	if (needsNoSeri(tipeAccount, tipePosted) && !noSeri) return { error: 'No.Seri wajib diisi untuk perkiraan KAS/BANK posting.' };
	if (noSeri && noSeri.length !== 4) return { error: 'No.Seri harus 4 digit.' };

	const values: PerkiraanValues = { AccountNo: accountNo, AccountName: accountName, TipeAccount: tipeAccount, City: noSeri || null, CurrID: currId };
	if (current) values.StatusAktif = form.get('aktif') === 'true';
	else values.TipePosted = tipePosted;
	return { values };
}

export const actions: Actions = {
	save: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const form = await request.formData();
		const id = String(form.get('id') ?? '');
		const memberId = await getMemberId(locals.user.username);
		const lookups = await getPerkiraanLookups();
		const current = id ? await getPerkiraanCurrent(memberId, id) : undefined;
		if (id && !current) return fail(404, { error: 'Perkiraan tidak ditemukan.' });

		const parsed = parseForm(form, current, lookups);
		if ('error' in parsed) {
			console.warn(`[perkiraan] ${id ? 'edit ' + id : 'tambah'} ditolak: ${parsed.error}`);
			return fail(400, { error: parsed.error });
		}
		try {
			if (await accountNoTaken(memberId, parsed.values.AccountNo, id || undefined)) {
				return fail(400, { error: `Kode Perkiraan "${parsed.values.AccountNo}" sudah ada.` });
			}
			if (!id) return { success: true, focusId: await insertPerkiraan(memberId, parsed.values, locals.user.username) };
			if (!(await updatePerkiraan(memberId, id, parsed.values, locals.user.username))) return fail(404, { error: 'Perkiraan tidak ditemukan.' });
			return { success: true, focusId: id };
		} catch (err) {
			console.error('[perkiraan]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	},
	remove: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const id = String((await request.formData()).get('id') ?? '');
		const memberId = await getMemberId(locals.user.username);
		try {
			if (!(await deactivatePerkiraan(memberId, id, locals.user.username))) return fail(404, { error: 'Perkiraan tidak ditemukan.' });
			return { success: true };
		} catch (err) {
			console.error('[perkiraan]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	}
};
