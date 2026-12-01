import { error, fail } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	deactivateSupplier,
	getSupplierCurrent,
	getSupplierLookups,
	insertSupplier,
	listSuppliers,
	updateSupplier,
	type SupplierColumns
} from '$lib/server/repositories/supplier';
import { STATUS_EKSPEDISI, STATUS_PAJAK, TIPE_PEMBAYARAN, YA_TIDAK, type Option, type SupplierLookups } from '$lib/types/supplier';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const [member, lookups, result] = await Promise.all([
		getMemberInfo(memberId),
		getSupplierLookups(memberId),
		listSuppliers(memberId, parseTableParams(url, '', 15))
	]);
	return { memberId, member, lookups, result };
};

type Parsed = { values: SupplierColumns } | { error: string };

/**
 * Reads the form like the old createForm1/editForm1: required fields follow `allowNulls="false"`,
 * the converters upper-case Supplier#, Nama, Alamat, Kota and Nama PIC, and lengths/ranges follow
 * the mSupplier columns so the database never refuses a value.
 */
function parseForm(form: FormData, creating: boolean, lookups: SupplierLookups, current?: { prinsipalId: string; currId: string }): Parsed {
	const values: SupplierColumns = {};
	const str = (name: string) => String(form.get(name) ?? '').trim();

	const text = (name: string, column: keyof SupplierColumns, label: string, max: number, opts: { required?: boolean; upper?: boolean } = {}) => {
		let v = str(name);
		if (opts.upper) v = v.toUpperCase();
		if (!v && opts.required) return `${label} wajib diisi.`;
		if (v.length > max) return `${label} maksimal ${max} karakter.`;
		values[column] = v || null;
		return null;
	};
	const num = (name: string, column: keyof SupplierColumns, label: string, max: number, decimals: number) => {
		const raw = str(name);
		const v = raw === '' ? 0 : Number(raw);
		if (!Number.isFinite(v) || v < 0) return `${label} harus angka 0 atau lebih.`;
		if (v > max) return `${label} terlalu besar.`;
		values[column] = Math.round(v * 10 ** decimals) / 10 ** decimals;
		return null;
	};
	const choice = (name: string, column: keyof SupplierColumns, label: string, options: Option[], keep?: string) => {
		const v = str(name);
		if (!v) return `${label} wajib dipilih.`;
		if (options.some((o) => o.value === v) || (keep && v === keep)) values[column] = v;
		else return `${label} tidak valid.`;
		return null;
	};

	const checks: (string | null)[] = [];
	if (creating) {
		checks.push(text('id', 'SupplierID', 'Supplier#', 25, { required: true, upper: true }));
		if (/\s/.test(String(values.SupplierID ?? ''))) checks.push('Supplier# tidak boleh berisi spasi.');
	}
	checks.push(
		text('namaSupplier', 'NamaSupplier', 'Nama Supplier', 100, { required: true, upper: true }),
		text('alamat', 'Alamat1', 'Alamat', 150, { required: true, upper: true }),
		text('kota', 'Alamat2', 'Kota', 150, { required: true, upper: true }),
		text('telpon', 'Telpon', 'Telpon', 25),
		text('fax', 'Fax', 'Fax', 25),
		num('topHari', 'TopHari', 'Umur Tagihan', 9_999, 0),
		choice('currId', 'CurrID', 'Mata Uang', lookups.currency, current?.currId),
		choice('flagNpwp', 'FlagNPWP', 'Status Pajak', STATUS_PAJAK),
		text('npwp', 'NPWP', 'NPWP', 20, { required: true }),
		choice('paymentTipe', 'PaymentTipe', 'Tipe Pembayaran', TIPE_PEMBAYARAN),
		choice('prinsipalId', 'PrinsipalID', 'Untuk Prinsipal', lookups.prinsipal, current?.prinsipalId),
		text('email', 'Email', 'Email', 100),
		num('pctPot', 'PctPot', '% Pot. Pembelian', 100, 2),
		text('namaPimpinan', 'NamaPimpinan', 'Nama PIC', 50, { upper: true }),
		num('kreditLimit', 'KreditLimit', 'Kredit Limit', 999_999_999_999.99, 2),
		choice('statusEkspedisi', 'StatusEkspedisi', 'Status Ekspedisi', STATUS_EKSPEDISI),
		choice('tanggunganEkspedisi', 'tanggungan_ekspedisi', 'Ekspedisi Tanggungan Supplier', YA_TIDAK)
	);
	for (const i of [1, 2, 3]) {
		checks.push(
			text(`bank${i}`, `Bank${i}` as keyof SupplierColumns, `Bank (${i})`, 50),
			text(`ac${i}`, `Ac${i}` as keyof SupplierColumns, `A/C (${i})`, 25),
			text(`an${i}`, `An${i}` as keyof SupplierColumns, `A/N (${i})`, 50)
		);
	}
	const harga: [string, keyof SupplierColumns, string][] = [
		['hargaEkspedisiM3', 'harga_ekspedisi_m3', 'Harga Ekspedisi M3'],
		['hargaEkspedisiKg', 'harga_ekspedisi_kg', 'Harga Ekspedisi Kg'],
		['hargaEkspedisiKoli', 'harga_ekspedisi_koli', 'Harga Ekspedisi Koli'],
		['hargaVolume1', 'harga_volume1', 'Harga Volume-1'],
		['hargaVolume2', 'harga_volume2', 'Harga Volume-2'],
		['hargaCountainer1', 'harga_countainer1', 'Harga Countainer-1'],
		['hargaCountainer2', 'harga_countainer2', 'Harga Countainer-2']
	];
	for (const [name, column, label] of harga) checks.push(num(name, column, label, 9_999_999_999.99, 2));

	const email = String(values.Email ?? '');
	if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) checks.push('Format email tidak valid.');
	if (!creating) values.StatusAktif = form.get('aktif') === 'true';

	const problem = checks.find((c) => c !== null);
	return problem ? { error: problem } : { values };
}

export const actions: Actions = {
	save: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const form = await request.formData();
		const editId = String(form.get('editId') ?? '');
		const memberId = await getMemberId(locals.user.username);
		const lookups = await getSupplierLookups(memberId);
		const current = editId ? await getSupplierCurrent(memberId, editId) : undefined;
		if (editId && !current) return fail(404, { error: 'Supplier tidak ditemukan.' });

		const parsed = parseForm(form, !editId, lookups, current);
		if ('error' in parsed) {
			console.warn(`[supplier] ${editId ? 'edit ' + editId : 'tambah'} ditolak: ${parsed.error}`);
			return fail(400, { error: parsed.error });
		}
		try {
			if (!editId) {
				const id = String(parsed.values.SupplierID);
				if (!(await insertSupplier(memberId, parsed.values, locals.user.username))) {
					return fail(400, { error: `Supplier# "${id}" sudah ada.` });
				}
				return { success: true, focusId: id };
			}
			if (!(await updateSupplier(memberId, editId, parsed.values, locals.user.username))) {
				return fail(404, { error: 'Supplier tidak ditemukan.' });
			}
			return { success: true, focusId: editId };
		} catch (err) {
			console.error('[supplier]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	},
	remove: async ({ request, locals }) => {
		if (!locals.user) error(401);
		const id = String((await request.formData()).get('id') ?? '');
		const memberId = await getMemberId(locals.user.username);
		try {
			if (!(await deactivateSupplier(memberId, id, locals.user.username))) return fail(404, { error: 'Supplier tidak ditemukan.' });
			return { success: true };
		} catch (err) {
			console.error('[supplier]', err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	}
};
