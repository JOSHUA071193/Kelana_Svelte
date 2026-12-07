import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId } from '$lib/server/member';
import { createMobileUser, getMobileUser, listMobileLinks, listMobileUsers, updateMobileUser } from '$lib/server/repositories/mobile-user';
import { isUserType, linkOf } from '$lib/types/mobile-user';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const [result, links] = [await listMobileUsers(memberId, parseTableParams(url, '', 20)), await listMobileLinks(memberId)];
	return { result, links };
};

/** The salesman / teknisi the type carries, checked against the member's lists. */
async function links(memberId: number, userType: string, form: FormData) {
	const kind = linkOf(userType);
	const salesmanId = kind === 'salesman' ? String(form.get('salesmanId') ?? '').trim() || null : null;
	const teknisiId = kind === 'teknisi' ? String(form.get('teknisiId') ?? '').trim() || null : null;
	if (userType === 'Sales' && !salesmanId) return { error: 'Harap isi Kode Salesman.' };
	const opts = await listMobileLinks(memberId);
	if (salesmanId && !opts.salesman.some((o) => o.id === salesmanId)) return { error: 'Kode Salesman tidak dikenal.' };
	if (teknisiId && !opts.teknisi.some((o) => o.id === teknisiId)) return { error: 'Teknisi tidak dikenal.' };
	return { salesmanId, teknisiId };
}

export const actions: Actions = {
	/** "Buat Account". */
	create: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const form = await request.formData();
		const username = String(form.get('username') ?? '').trim();
		const userType = String(form.get('userType') ?? '');
		if (!username) return fail(400, { error: 'Nama User wajib diisi.' });
		if (username.length > 50) return fail(400, { error: 'Nama User maksimal 50 karakter.' });
		if (!isUserType(userType)) return fail(400, { error: 'Tipe User wajib dipilih.' });
		const l = await links(memberId, userType, form);
		if ('error' in l) return fail(400, { error: l.error });
		try {
			const r = await createMobileUser(username, userType, l.salesmanId, locals.user.username);
			return r.ok ? { success: true, message: 'Sukses, User telah dibuat.' } : fail(400, { error: r.error });
		} catch (err) {
			console.error('[mobile-user create]', err);
			return fail(500, { error: 'Gagal membuat user.' });
		}
	},

	/** editForm1 Update. */
	update: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const form = await request.formData();
		const id = Number(form.get('id'));
		if (!Number.isSafeInteger(id) || id <= 0) return fail(400, { error: 'User tidak valid.' });
		const userType = String(form.get('userType') ?? '');
		if (!isUserType(userType)) return fail(400, { error: 'Tipe User wajib dipilih.' });
		const l = await links(memberId, userType, form);
		if ('error' in l) return fail(400, { error: l.error });
		if (!(await getMobileUser(memberId, id))) return fail(404, { error: 'User tidak ditemukan.' });
		try {
			const r = await updateMobileUser(id, { registered: form.get('registered') === '1', userType, ...l }, locals.user.username);
			if (r === 'gone') return fail(404, { error: 'User tidak ditemukan.' });
			return r.ok ? { success: true, message: 'User disimpan.' } : fail(400, { error: r.error });
		} catch (err) {
			console.error('[mobile-user update]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	}
};
