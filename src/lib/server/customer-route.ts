import { error, fail, type Actions, type ServerLoadEvent } from '@sveltejs/kit';
import { parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import {
	customerExists,
	deactivateCustomer,
	getCustomerDetail,
	getCustomerLookups,
	insertCustomer,
	listCustomers,
	nextCustomerId,
	updateCustomer,
	type CustomerField,
	type CustomerValues
} from '$lib/server/repositories/customers';
import { queryWith } from '$lib/server/db';
import { TIPE_PEMBAYARAN, type Customer, type CustomerDetail, type CustomerLookups, type Option } from '$lib/types/customer';
import type { MemberInfo } from '$lib/types/member';
import type { PaginatedResult } from '$lib/types';

export interface CustomerPageData {
	memberId: number;
	member: MemberInfo | null;
	lookups: CustomerLookups;
	result: PaginatedResult<Customer>;
	/** The customer picked in the grid (`?cust=`), with its details. */
	detail: CustomerDetail | null;
}

type TextRule = { max: number; required?: boolean; case?: 'upper' | 'lower'; fallback?: string };

/**
 * Text fields: lengths are the mCustomer columns; required and upper-case follow the old
 * controller (its `_Converter` rules — CustomerEmail's is named like the others but lower-cases).
 */
const TEXT: Partial<Record<CustomerField, TextRule>> = {
	prefixName: { max: 20, required: true, case: 'upper' },
	customerName: { max: 100, required: true, case: 'upper' },
	customerAddress: { max: 250, case: 'upper' },
	customerPostCode: { max: 7 },
	kota: { max: 50, case: 'upper' },
	phone: { max: 100 },
	fax: { max: 100 },
	latitude: { max: 50 },
	longitude: { max: 50 },
	kodeFaktur: { max: 3, required: true, case: 'upper' },
	bankId1: { max: 10 },
	bankAc1: { max: 20 },
	bankId2: { max: 10 },
	bankAc2: { max: 20 },
	customerTaxName: { max: 100, required: true, case: 'upper' },
	customerTaxAddress: { max: 150, case: 'upper' },
	customerTaxPostCode: { max: 7, case: 'upper' },
	npwp: { max: 20, required: true },
	noKtp: { max: 25, required: true },
	customerGroup: { max: 100, fallback: '-' },
	customerEmail: { max: 50, case: 'lower' },
	kontakPerson1: { max: 100 },
	kontakPerson2: { max: 100 },
	keterangan1: { max: 150 },
	keterangan2: { max: 150 },
	keterangan3: { max: 150 }
};

const LABEL: Partial<Record<CustomerField, string>> = {
	prefixName: 'Prefix',
	customerName: 'Nama Customer',
	kodeFaktur: 'Kode Faktur',
	customerTaxName: 'Nama Faktur Pajak',
	npwp: 'NPWP',
	noKtp: 'No. KTP',
	umurFaktur: 'Top Faktur',
	toleransiUmurFaktur: 'Toleransi Top Faktur',
	totalKreditLimit: 'Total Kredit Limit',
	tipePembayaran: 'Tipe Pembayaran',
	areaSales: 'Area Sales',
	areaKirim: 'Area Kirim',
	custSegment: 'Segment',
	custGroup: 'Group',
	custTipe: 'Tipe',
	tipeHarga: 'Tipe Harga'
};

/** Numbers: decimal(3,0), decimal(10,0), numeric(18,0). */
const NUM: Partial<Record<CustomerField, number>> = { umurFaktur: 999, toleransiUmurFaktur: 9_999_999_999, totalKreditLimit: 999_999_999_999_999 };
const BOOL: CustomerField[] = ['statusBlok', 'kontrolDueDate', 'kontrolKreditLimit'];
const PICK: CustomerField[] = ['areaSales', 'areaKirim', 'custSegment', 'custGroup', 'custTipe', 'tipeHarga'];

function parseForm(form: FormData, lookups: CustomerLookups, creating: boolean, current: Customer | null): CustomerValues | string {
	const values: CustomerValues = {};
	const str = (n: string) => String(form.get(n) ?? '').trim();

	for (const [field, rule] of Object.entries(TEXT) as [CustomerField, TextRule][]) {
		let v = str(field);
		if (rule.case === 'upper') v = v.toUpperCase();
		if (rule.case === 'lower') v = v.toLowerCase();
		if (!v && rule.fallback) v = rule.fallback;
		if (rule.required && !v) return `${LABEL[field] ?? field} wajib diisi.`;
		if (v.length > rule.max) return `${LABEL[field] ?? field} maksimal ${rule.max} karakter.`;
		values[field] = v;
	}
	for (const [field, max] of Object.entries(NUM) as [CustomerField, number][]) {
		const raw = str(field);
		const v = raw === '' ? 0 : Number(raw);
		if (!Number.isInteger(v) || v < 0) return `${LABEL[field]} harus bilangan bulat 0 atau lebih.`;
		if (v > max) return `${LABEL[field]} terlalu besar.`;
		values[field] = v;
	}
	for (const field of BOOL) values[field] = form.get(field) === 'true';
	values.aktif = creating ? true : form.get('aktif') === 'true';

	const tipe = str('tipePembayaran');
	if (!TIPE_PEMBAYARAN.some((o) => o.value === tipe)) return 'Tipe Pembayaran wajib dipilih.';
	values.tipePembayaran = tipe;

	for (const field of PICK) {
		const v = str(field);
		const options = lookups[field as keyof CustomerLookups] as Option[];
		// The old data has one customer whose Area Sales the master no longer has; keep it if unchanged.
		const keep = current ? String(current[field as keyof Customer] ?? '') : '';
		if (!v) return `${LABEL[field]} wajib dipilih.`;
		if (!options.some((o) => o.value === v) && !(keep && v === keep)) return `${LABEL[field]} tidak valid.`;
		values[field] = v;
	}
	return values;
}

async function findCustomer(memberId: number, id: string): Promise<Customer | null> {
	const r = await listCustomers(memberId, { page: 1, pageSize: 1, filters: { id: `eq:${id}` } });
	return r.rows.find((c) => c.id === id) ?? null;
}

export function customerRoute(): { load: (event: ServerLoadEvent) => Promise<CustomerPageData>; actions: Actions } {
	const load = async ({ url, locals }: ServerLoadEvent): Promise<CustomerPageData> => {
		if (!locals.user) error(401);
		const memberId = await getMemberId(locals.user.username);
		const cust = url.searchParams.get('cust');
		const [member, lookups, result, detail] = await Promise.all([
			getMemberInfo(memberId),
			getCustomerLookups(memberId),
			listCustomers(memberId, parseTableParams(url, '', 15)),
			cust ? getCustomerDetail(memberId, cust) : Promise.resolve(null)
		]);
		return { memberId, member, lookups, result, detail };
	};

	const actions: Actions = {
		save: async ({ request, locals }) => {
			if (!locals.user) error(401);
			const form = await request.formData();
			const id = String(form.get('id') ?? '').trim();
			const memberId = await getMemberId(locals.user.username);
			const lookups = await getCustomerLookups(memberId);
			const current = id ? await findCustomer(memberId, id) : null;
			if (id && !current) return fail(404, { error: 'Customer tidak ditemukan.' });

			const values = parseForm(form, lookups, !id, current);
			if (typeof values === 'string') {
				console.warn(`[customer] ${id ? 'edit ' + id : 'tambah'} ditolak: ${values}`);
				return fail(400, { error: values });
			}
			try {
				if (id) {
					await updateCustomer(memberId, id, values, locals.user.username);
					return { success: true, focusId: id };
				}
				// Typed Customer ID, or the old rule's next CUST0… number.
				const typed = String(form.get('customerId') ?? '').trim().toUpperCase();
				if (typed.length > 25) return fail(400, { error: 'Customer ID maksimal 25 karakter.' });
				const newId = typed || (await nextCustomerId());
				if (await customerExists(memberId, newId)) return fail(400, { error: `Customer ID "${newId}" sudah ada.` });
				const joint = (await queryWith<{ j: string }>(`SELECT FORMAT(GETDATE(), 'yyyyMM') AS j`, {}))[0].j;
				await insertCustomer(memberId, newId, values, locals.user.username, { CustomerJoint: joint });
				return { success: true, focusId: newId };
			} catch (err) {
				console.error('[customer]', err);
				return fail(500, { error: 'Gagal menyimpan ke database.' });
			}
		},
		remove: async ({ request, locals }) => {
			if (!locals.user) error(401);
			const id = String((await request.formData()).get('id') ?? '');
			const memberId = await getMemberId(locals.user.username);
			try {
				if (!(await deactivateCustomer(memberId, id, locals.user.username))) return fail(404, { error: 'Customer tidak ditemukan.' });
				return { success: true };
			} catch (err) {
				console.error('[customer]', err);
				return fail(500, { error: 'Gagal menyimpan ke database.' });
			}
		}
	};

	return { load, actions };
}
