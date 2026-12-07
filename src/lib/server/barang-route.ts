import { error, fail, type Actions, type ServerLoadEvent } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import type { MemberInfo } from '$lib/types/member';
import {
	deactivateBarang,
	getBarangCurrent,
	getBarangLookups,
	getPpnRate,
	insertBarang,
	listBarang,
	produkIdTaken,
	updateBarang,
	type BarangColumns
} from '$lib/server/repositories/barang';
import type { Barang, BarangLookups, BarangVariant } from '$lib/types/barang';
import type { PaginatedResult } from '$lib/types';

export interface BarangPageData {
	variant: BarangVariant;
	title: string;
	memberId: number;
	member: MemberInfo | null;
	ppnRate: number;
	lookups: BarangLookups;
	result: PaginatedResult<Barang>;
}

const TITLES: Record<BarangVariant, string> = {
	purchase: 'Barang (Purchase)',
	sales: 'Barang (Sales)',
	inventory: 'Barang (Inventory)'
};

/** Harga Jual PPN, the old `Calculate` rule: List Price + PPN when Kena PPN, else 0. */
export function hargaJualPpn(listPrice: number, kenaPpn: boolean, ppnRate: number): number {
	return kenaPpn ? Math.round(listPrice * (1 + ppnRate / 100) * 10000) / 10000 : 0;
}

type Parsed = { values: BarangColumns } | { error: string };

/**
 * Reads the form for one variant. Lengths and numeric ranges follow the mProduk columns, so a
 * value the database would refuse is caught here with a readable message.
 */
function parseForm(
	form: FormData,
	variant: BarangVariant,
	creating: boolean,
	ppnRate: number,
	lookups: BarangLookups,
	current?: { produkGroup: string }
): Parsed {
	const values: BarangColumns = {};
	const str = (name: string) => String(form.get(name) ?? '').trim();
	const upper = (name: string) => str(name).toUpperCase();

	const text = (name: string, column: keyof BarangColumns, label: string, max: number, opts: { upper?: boolean; fallback?: string } = {}) => {
		let v = opts.upper === false ? str(name) : upper(name);
		if (!v && opts.fallback !== undefined) v = opts.fallback;
		if (!v) return `${label} wajib diisi.`;
		if (v.length > max) return `${label} maksimal ${max} karakter.`;
		values[column] = v;
		return null;
	};
	const num = (name: string, column: keyof BarangColumns, label: string, max: number, decimals: number) => {
		// MaskedNumberInput posts the raw number (1250000.5), never the formatted text.
		const raw = str(name);
		const v = raw === '' ? 0 : Number(raw);
		if (!Number.isFinite(v) || v < 0) return `${label} harus angka 0 atau lebih.`;
		if (v > max) return `${label} terlalu besar.`;
		values[column] = Math.round(v * 10 ** decimals) / 10 ** decimals;
		return null;
	};
	/**
	 * A choice from a lookup, matched ignoring case (the old data has "Belum Ada" next to the
	 * master's "BELUM ADA") and saved as the master's spelling. `keep` is the record's current
	 * value, accepted unchanged even when the master no longer has it.
	 */
	const pick = (name: string, column: keyof BarangColumns, label: string, options: { value: string }[], keep?: string) => {
		const v = str(name);
		if (!v) return `${label} wajib dipilih.`;
		const match = options.find((o) => o.value.toLowerCase() === v.toLowerCase());
		if (match) values[column] = match.value;
		else if (keep && v === keep) values[column] = keep;
		else return `${label} tidak valid.`;
		return null;
	};

	// Inventory may only touch these two (old mBarang1_Inventory edit form).
	const checks: (string | null)[] = [
		text('barcode', 'PrincipalBarcode', 'Barcode', 50, { fallback: '-' }),
		text('keterangan', 'keterangan', 'Keterangan', 250, { fallback: '-' })
	];

	if (variant !== 'inventory') {
		if (creating) {
			checks.push(
				text('produkId', 'ProdukID', 'Produk ID', 100),
				pick('divisiId', 'DivisiID', 'Divisi', lookups.divisi),
				pick('prinsipalId', 'PrinsipalID', 'Prinsipal', lookups.prinsipal),
				pick('supplierId', 'SupplierID', 'Supplier', lookups.supplier)
			);
		}
		checks.push(
			text('namaProduk', 'NamaProduk', 'Nama Produk', 255),
			pick('produkGroup', 'ProdukGroup', 'Produk Group', lookups.produkGroup, current?.produkGroup),
			text('produkSubGroup', 'ProdukSubGroup', 'Produk Sub Group', 50, { fallback: '-' }),
			text('satKecil', 'SatKecil', 'Satuan', 10, { fallback: 'PCS' }),
			num('listPrice', 'ListPrice', 'Harga Jual Retail', 999_999_999_999.99, 2),
			num('tinggi', 'tinggi', 'Tinggi', 9_999_999_999.99, 2),
			num('lebar', 'lebar', 'Lebar', 9_999_999_999.99, 2),
			num('panjang', 'panjang', 'Panjang', 9_999_999_999.99, 2),
			num('berat', 'berat', 'Berat', 999_999_999.999, 3),
			num('minStok', 'MinStok', 'Min Stok', 9_999_999_999, 0),
			num('maxStok', 'MaxStok', 'Max Stok', 9_999_999_999, 0),
			num('umurStok', 'UmurStok', 'Umur Stok', 9_999, 0)
		);
		values.KenaPPN = form.get('kenaPpn') === 'true';
		values.StatusAktif = creating ? true : form.get('aktif') === 'true';
		values.HargaJualPPN = hargaJualPpn(Number(values.ListPrice ?? 0), values.KenaPPN, ppnRate);
		if (variant === 'purchase') {
			checks.push(
				pick('currId', 'CurrID', 'Mata Uang', lookups.currency),
				num('hargaBeli', 'HargaBeli', 'Harga Beli', 99_999_999.99, 2)
			);
		}
	}

	const problem = checks.find((c) => c !== null);
	return problem ? { error: problem } : { values };
}

export function barangRoute(variant: BarangVariant): {
	load: (event: ServerLoadEvent) => Promise<BarangPageData>;
	actions: Actions;
} {
	const load = async ({ url, locals }: ServerLoadEvent): Promise<BarangPageData> => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const [ppnRate, lookups, result, member] = await Promise.all([
			getPpnRate(memberId),
			getBarangLookups(memberId),
			listBarang(memberId, parseTableParams(url, '', 15), variant),
			getMemberInfo(memberId)
		]);
		return { variant, title: TITLES[variant], memberId, member, ppnRate, lookups, result };
	};

	const actions: Actions = {
		save: async ({ request, locals }) => {
			if (!locals.user) error(401);
			const form = await request.formData();
			const id = String(form.get('id') ?? '');
			if (!id && variant === 'inventory') return fail(403, { error: 'Barang baru dibuat dari menu Purchase atau Sales.' });

			const memberId = await getMemberId(locals.user.username);
			const [ppnRate, lookups] = await Promise.all([getPpnRate(memberId), getBarangLookups(memberId)]);
			const current = id ? await getBarangCurrent(memberId, id) : undefined;
			if (id && !current) return fail(404, { error: 'Barang tidak ditemukan.' });
			const parsed = parseForm(form, variant, !id, ppnRate, lookups, current);
			if ('error' in parsed) {
				console.warn(`[barang] ${variant} ${id ? 'edit ' + id : 'tambah'} ditolak: ${parsed.error}`);
				return fail(400, { error: parsed.error });
			}

			try {
				if (!id) {
					const produkId = String(parsed.values.ProdukID);
					if (await produkIdTaken(memberId, produkId)) return fail(400, { error: `Produk ID "${produkId}" sudah ada.` });
					return { success: true, focusId: await insertBarang(memberId, parsed.values, locals.user.username) };
				}
				if (!(await updateBarang(memberId, id, parsed.values, locals.user.username))) {
					return fail(404, { error: 'Barang tidak ditemukan.' });
				}
				return { success: true, focusId: id };
			} catch (err) {
				console.error(`[barang] ${variant} ${id ? 'edit ' + id : 'tambah'} gagal:`, err);
				// IX_mProduk is unique on (PrinsipalID, ProdukID) across every member, a wider rule than
				// the member check above.
				const number = (err as { number?: number }).number;
				if (number === 2601 || number === 2627) {
					return fail(400, { error: `Produk ID "${parsed.values.ProdukID ?? ''}" sudah dipakai untuk prinsipal ini.` });
				}
				return fail(500, { error: `Gagal menyimpan ke database: ${(err as Error).message ?? err}` });
			}
		},
		remove: async ({ request, locals }) => {
			if (!locals.user) error(401);
			const id = String((await request.formData()).get('id') ?? '');
			const memberId = await getMemberId(locals.user.username);
			try {
				if (!(await deactivateBarang(memberId, id, locals.user.username))) return fail(404, { error: 'Barang tidak ditemukan.' });
				return { success: true };
			} catch (err) {
				console.error('[barang]', err);
				return fail(500, { error: 'Gagal menyimpan ke database.' });
			}
		}
	};

	return { load, actions };
}
