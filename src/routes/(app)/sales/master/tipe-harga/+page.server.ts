import { error, fail, type ServerLoadEvent } from '@sveltejs/kit';
import { masterRoute } from '$lib/server/master/route';
import { getMemberId } from '$lib/server/member';
import { listPrinsipalHarga, listTipeHarga, openHarga, updateHargaKecil } from '$lib/server/repositories/harga-tipe';
import type { Actions } from './$types';

const master = masterRoute('/sales/master/tipe-harga');

/** The Tipe Harga master as before, plus the old second grid "Daftar Prinsipal" (mTipeHarga2). */
export const load = async (event: ServerLoadEvent) => {
	const page = await master.load(event);
	if (!event.locals.user) error(401);
	const memberId = await getMemberId(event.locals.user.username);
	const [tipeHarga, prinsipal] = await Promise.all([listTipeHarga(memberId), listPrinsipalHarga(memberId)]);
	return { ...page, tipeHarga, prinsipal };
};

async function context(request: Request, locals: App.Locals) {
	if (!locals.user) error(401);
	const form = await request.formData();
	const memberId = await getMemberId(locals.user.username);
	const str = (n: string) => String(form.get(n) ?? '').trim();
	const prinsipalId = str('prinsipalId');
	const tipeHarga = str('tipeHarga');
	const [tipes, prinsipal] = await Promise.all([listTipeHarga(memberId), listPrinsipalHarga(memberId)]);
	const valid = tipes.some((t) => t.value === tipeHarga) && prinsipal.some((p) => p.prinsipalId === prinsipalId);
	return { memberId, prinsipalId, tipeHarga, valid, str };
}

export const actions: Actions = {
	...master.actions,
	/** "Edit Harga Barang": adds missing 0 prices for the principal and tipe, then lists them. */
	hargaOpen: async ({ request, locals }) => {
		const c = await context(request, locals);
		if (!c.valid) return fail(400, { error: 'Prinsipal atau Tipe Harga tidak valid.' });
		try {
			return { success: true, ...(await openHarga(c.memberId, c.prinsipalId, c.tipeHarga)) };
		} catch (err) {
			console.error('[tipe-harga open]', err);
			return fail(500, { error: 'Gagal memuat harga barang.' });
		}
	},
	/** The old Edit on DAFTAR HARGA BARANG: Harga Kecil only. */
	hargaSave: async ({ request, locals }) => {
		const c = await context(request, locals);
		if (!c.valid) return fail(400, { error: 'Prinsipal atau Tipe Harga tidak valid.' });
		const id = Number(c.str('id'));
		if (!Number.isSafeInteger(id) || id <= 0) return fail(400, { error: 'Data tidak valid.' });
		const raw = c.str('hargaKecil');
		const harga = raw === '' ? 0 : Number(raw);
		if (!Number.isFinite(harga) || harga < 0) return fail(400, { error: 'Harga Kecil harus angka 0 atau lebih.' });
		if (harga > 999_999_999_999.99) return fail(400, { error: 'Harga Kecil terlalu besar.' });
		try {
			if (!(await updateHargaKecil(c.memberId, c.prinsipalId, c.tipeHarga, id, Math.round(harga * 100) / 100))) {
				return fail(404, { error: 'Data tidak ditemukan.' });
			}
			return { success: true };
		} catch (err) {
			console.error('[tipe-harga save]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	}
};
