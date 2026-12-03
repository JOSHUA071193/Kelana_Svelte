import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { ekspedisiExists, listEkspedisi } from '$lib/server/repositories/surat-jalan';
import {
	addMutasiLine,
	deleteMutasi,
	deleteMutasiLine,
	getMutasi,
	getMutasiCustomer,
	getMutasiLookups,
	gudangValid,
	insertMutasi,
	listMutasi,
	listMutasiLines,
	prosesMutasi,
	setMutasiEkspedisi,
	updateMutasi,
	type MutasiEdit
} from '$lib/server/repositories/mutasi-pengeluaran';
import { JENIS_MUTASI, type JenisMutasi, type MutasiTab } from '$lib/types/mutasi-pengeluaran';
import type { Actions, PageServerLoad } from './$types';

/** `?tab=mutasi|history`; `?mt=` the transfer open in its form / view. */
export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const tab: MutasiTab = url.searchParams.get('tab') === 'history' ? 'history' : 'mutasi';
	const [member, lookups, ekspedisi, result] = await Promise.all([
		getMemberInfo(memberId),
		getMutasiLookups(memberId),
		listEkspedisi(memberId),
		listMutasi(memberId, tab, parseTableParams(url, '', 10))
	]);
	const idParam = Number(url.searchParams.get('mt'));
	const selected = Number.isSafeInteger(idParam) && idParam > 0 ? await getMutasi(memberId, tab, idParam) : undefined;
	const lines = selected ? await listMutasiLines(memberId, idParam) : [];
	return { memberId, member, tab, lookups, ekspedisi, result, mtId: selected?.id ?? null, selected: selected ?? null, lines };
};

async function context(request: Request, locals: App.Locals) {
	if (!locals.user) error(401);
	const form = await request.formData();
	const str = (k: string) => String(form.get(k) ?? '').trim();
	const id = (k: string) => {
		const v = Number(str(k));
		return Number.isSafeInteger(v) && v > 0 ? v : null;
	};
	return { user: locals.user.username, memberId: await getMemberId(locals.user.username), str, id };
}

const run = async <T>(label: string, work: () => Promise<T>) => {
	try {
		return await work();
	} catch (err) {
		console.error(`[mutasi-pengeluaran ${label}]`, err);
		return fail(500, { error: 'Gagal menyimpan ke database.' });
	}
};

const GONE = 'Mutasi tidak ditemukan atau sudah diproses.';

export const actions: Actions = {
	/** createForm1 / editForm1. Mutasi Reff# and Keterangan upper case, as the old converters did. */
	save: async ({ request, locals }) => {
		const c = await context(request, locals);
		const jenis = c.str('jenisTransaksi') as JenisMutasi;
		if (!JENIS_MUTASI.some((o) => o.value === jenis)) return fail(400, { error: 'Jenis Transaksi wajib dipilih.' });
		const orderReff = c.str('orderReff').toUpperCase();
		if (!orderReff) return fail(400, { error: 'Mutasi Reff# wajib diisi.' });
		if (orderReff.length > 25) return fail(400, { error: 'Mutasi Reff# maksimal 25 karakter.' });
		const keterangan = (c.str('keterangan') || '-').toUpperCase();
		if (keterangan.length > 100) return fail(400, { error: 'Keterangan maksimal 100 karakter.' });
		const e: MutasiEdit = { jenisTransaksi: jenis, customerId: null, alamat: '', cp1: '', noHp: '', orderReff, keterangan };
		// A loan names its recipient (the old Customer ID, shown only for Mutasi Pinjaman).
		if (jenis === 'M-PJM') {
			const customerId = c.str('customerId');
			if (!customerId || !(await getMutasiCustomer(c.memberId, customerId))) return fail(400, { error: 'Customer wajib dipilih untuk Mutasi Pinjaman.' });
			e.customerId = customerId;
			e.alamat = c.str('alamat').slice(0, 250);
			e.cp1 = c.str('cp1').slice(0, 75);
			e.noHp = c.str('noHp').slice(0, 25);
		}

		const id = c.id('id');
		if (id) return run('update', async () => ((await updateMutasi(c.memberId, id, e, c.user)) ? { success: true, id: String(id) } : fail(404, { error: GONE })));

		const tgl = c.str('tgl');
		if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl) || Number.isNaN(Date.parse(tgl))) return fail(400, { error: 'Tanggal wajib diisi.' });
		const gudangAsal = c.str('gudangAsal');
		const gudangTujuan = c.str('gudangTujuan');
		if (!gudangAsal || !(await gudangValid(c.memberId, gudangAsal))) return fail(400, { error: 'Gudang asal (Dikeluarkan Dari#) wajib dipilih.' });
		if (!gudangTujuan || !(await gudangValid(c.memberId, gudangTujuan))) return fail(400, { error: 'Gudang tujuan (Untuk Gudang#) wajib dipilih.' });
		return run('insert', async () => ({ success: true, id: await insertMutasi(c.memberId, { ...e, tgl, gudangAsal, gudangTujuan }, c.user) }));
	},
	delete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const id = c.id('id');
		if (!id) return fail(400, { error: 'Data tidak valid.' });
		return run('delete', async () => ((await deleteMutasi(c.memberId, id)) ? { success: true } : fail(404, { error: GONE })));
	},
	/** "Proses Approved Dokumen". */
	proses: async ({ request, locals }) => {
		const c = await context(request, locals);
		const id = c.id('id');
		if (!id) return fail(400, { error: 'Data tidak valid.' });
		return run('proses', async () => {
			const r = await prosesMutasi(c.memberId, id, c.user);
			return r.ok ? { success: true, orderId: r.orderId, noTerima: r.noTerima } : fail(400, { error: r.error });
		});
	},
	/** tMutasiOut2 New: Qty (Kecil), more than 0 (the old Qty_Validator). */
	lineAdd: async ({ request, locals }) => {
		const c = await context(request, locals);
		const id = c.id('id');
		const idProduk = c.id('idProduk');
		if (!id) return fail(400, { error: 'Data tidak valid.' });
		if (!idProduk) return fail(400, { error: 'Stok ID# wajib dipilih.' });
		const qty = Number(c.str('qty3'));
		if (!Number.isFinite(qty) || qty <= 0) return fail(400, { error: 'Qty (Kecil) tidak boleh 0 atau kurang.' });
		if (!Number.isInteger(qty) || qty > 999_999_999_999) return fail(400, { error: 'Qty (Kecil) tidak valid.' });
		return run('line', async () => {
			const r = await addMutasiLine(c.memberId, id, idProduk, qty, c.user);
			return r.ok ? { success: true } : fail(400, { error: r.error });
		});
	},
	lineDelete: async ({ request, locals }) => {
		const c = await context(request, locals);
		const id = c.id('id');
		const lineId = c.id('lineId');
		if (!id || !lineId) return fail(400, { error: 'Data tidak valid.' });
		return run('line delete', async () => ((await deleteMutasiLine(c.memberId, id, lineId)) ? { success: true } : fail(404, { error: 'Item tidak ditemukan.' })));
	},
	/** History "Ekspedisi" on a loan. */
	ekspedisi: async ({ request, locals }) => {
		const c = await context(request, locals);
		const id = c.id('id');
		const ekspedisiId = c.id('ekspedisiId');
		if (!id) return fail(400, { error: 'Data tidak valid.' });
		if (!ekspedisiId) return fail(400, { error: 'Ekspedisi wajib dipilih.' });
		return run('ekspedisi', async () => {
			if (!(await ekspedisiExists(c.memberId, ekspedisiId))) return fail(400, { error: 'Ekspedisi tidak ditemukan.' });
			return (await setMutasiEkspedisi(c.memberId, id, ekspedisiId, c.user)) ? { success: true } : fail(404, { error: 'Mutasi pinjaman tidak ditemukan.' });
		});
	}
};
