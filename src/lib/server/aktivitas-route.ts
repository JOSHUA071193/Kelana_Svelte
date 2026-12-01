import { error, fail, type Actions, type RequestHandler, type ServerLoadEvent } from '@sveltejs/kit';
import { parseExportParams, parseTableParams } from '$lib/server/services/paginate';
import { getMemberId, getMemberInfo } from '$lib/server/member';
import { checkDocFile, docPathFor, readDocFile, removeDocFile, writeDocFile } from '$lib/server/doc-files';
import {
	customerExists,
	deleteAktivitas,
	getAktivitas,
	getBerkas,
	getLinkedSalesman,
	insertAktivitas,
	listAktivitas,
	listCustomers,
	listSalesmen,
	prosesAktivitas,
	salesmanExists,
	setBerkas,
	updateAktivitas,
	type AktivitasValues
} from '$lib/server/repositories/aktivitas-harian';
import type { AktivitasMode, AktivitasPageData } from '$lib/types/aktivitas-harian';

/**
 * The two Aktivitas Harian pages share everything but the salesman: on Aktivitas Harian it is
 * picked; on Aktivitas Harian Salesman it is the login's own (and the page refuses to save
 * without one, like the old SalesmanID_Validator). Files are kept under DOC_FILES_DIR at
 * AktivitasHarian/<LineID><ext>.
 */
const KIND = 'AktivitasHarian';
const MAX_DESKRIPSI = 8000;

export function aktivitasRoute(mode: AktivitasMode): { load: (event: ServerLoadEvent) => Promise<AktivitasPageData>; actions: Actions } {
	const load = async ({ url, locals }: ServerLoadEvent): Promise<AktivitasPageData> => {
		if (!locals.user) error(401);
		const user = locals.user.username;
		const memberId = await getMemberId(user);
		const [member, result, salesmen, customers, linked] = await Promise.all([
			getMemberInfo(memberId),
			listAktivitas(memberId, user, parseTableParams(url, '', 20)),
			mode === 'harian' ? listSalesmen(memberId) : Promise.resolve([]),
			listCustomers(memberId),
			mode === 'salesman' ? getLinkedSalesman(memberId, user) : Promise.resolve(null)
		]);
		return { mode, memberId, member, result, salesmen, customers, linked };
	};

	async function parse(form: FormData, memberId: number, user: string): Promise<AktivitasValues | string> {
		const str = (k: string) => String(form.get(k) ?? '').trim();
		const tgl = str('tgl');
		if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl) || Number.isNaN(Date.parse(tgl))) return 'Tgl Aktivitas wajib diisi.';
		let salesmanId = str('salesmanId');
		if (mode === 'salesman') {
			const linked = await getLinkedSalesman(memberId, user);
			if (!linked) return 'User anda belum terhubung dengan Daftar Salesman. Harap hubungi pihak admin.';
			salesmanId = linked.value;
		} else if (!salesmanId || !(await salesmanExists(memberId, salesmanId))) return 'Salesman wajib dipilih.';
		const customerId = str('customerId');
		if (!customerId || !(await customerExists(memberId, customerId))) return 'Customer wajib dipilih.';
		const judul = str('judul').toUpperCase();
		if (!judul) return 'Judul wajib diisi.';
		if (judul.length > 100) return 'Judul maksimal 100 karakter.';
		const deskripsi = str('deskripsi');
		if (!deskripsi) return 'Deskripsi wajib diisi.';
		if (deskripsi.length > MAX_DESKRIPSI) return `Deskripsi maksimal ${MAX_DESKRIPSI} karakter.`;
		return { tgl, salesmanId, customerId, judul, deskripsi };
	}

	const run = async <T>(label: string, work: () => Promise<T>) => {
		try {
			return await work();
		} catch (err) {
			console.error(`[aktivitas ${label}]`, err);
			return fail(500, { error: 'Gagal menyimpan ke database.' });
		}
	};
	const GONE = 'Aktivitas tidak ditemukan atau sudah diproses.';

	const actions: Actions = {
		save: async ({ request, locals }) => {
			if (!locals.user) error(401);
			const user = locals.user.username;
			const memberId = await getMemberId(user);
			const form = await request.formData();
			const v = await parse(form, memberId, user);
			if (typeof v === 'string') return fail(400, { error: v });
			const file = form.get('berkas');
			const upload = file instanceof File && file.size > 0 ? file : null;
			const checked = upload ? checkDocFile(upload) : null;
			if (typeof checked === 'string') return fail(400, { error: checked });
			const removeFile = form.get('hapusBerkas') === '1';

			const idRaw = Number(form.get('id'));
			const id = Number.isSafeInteger(idRaw) && idRaw > 0 ? idRaw : null;
			const current = id ? await getAktivitas(memberId, user, id) : undefined;
			if (id && !current) return fail(404, { error: GONE });
			return run('save', async () => {
				const lineId = id ?? Number(await insertAktivitas(memberId, user, v));
				if (id && !(await updateAktivitas(memberId, user, id, v))) return fail(404, { error: GONE });
				if (upload && checked) {
					if (current?.fileName) await removeDocFile(docPathFor(KIND, lineId, current.fileName));
					await writeDocFile(docPathFor(KIND, lineId, upload.name), upload);
					await setBerkas(memberId, lineId, { fileName: upload.name.slice(0, 300), contentType: checked.contentType, length: upload.size });
				} else if (removeFile && current?.fileName) {
					await removeDocFile(docPathFor(KIND, lineId, current.fileName));
					await setBerkas(memberId, lineId, null);
				}
				return { success: true, id: String(lineId) };
			});
		},
		remove: async ({ request, locals }) => {
			if (!locals.user) error(401);
			const user = locals.user.username;
			const memberId = await getMemberId(user);
			const id = Number((await request.formData()).get('id'));
			if (!Number.isSafeInteger(id) || id <= 0) return fail(400, { error: 'Data tidak valid.' });
			const current = await getAktivitas(memberId, user, id);
			if (!current) return fail(404, { error: GONE });
			return run('delete', async () => {
				if (!(await deleteAktivitas(memberId, user, id))) return fail(404, { error: GONE });
				if (current.fileName) await removeDocFile(docPathFor(KIND, id, current.fileName));
				return { success: true };
			});
		},
		proses: async ({ request, locals }) => {
			if (!locals.user) error(401);
			const user = locals.user.username;
			const memberId = await getMemberId(user);
			const id = Number((await request.formData()).get('id'));
			if (!Number.isSafeInteger(id) || id <= 0) return fail(400, { error: 'Data tidak valid.' });
			return run('proses', async () => ((await prosesAktivitas(memberId, user, id)) ? { success: true } : fail(404, { error: GONE })));
		}
	};

	return { load, actions };
}

/** GET …/berkas/<id>: the attachment, inline (images show as thumbnails), `?download=1` to save it. */
export const berkasHandler: RequestHandler = async ({ params, url, locals }) => {
	if (!locals.user) error(401);
	const id = Number(params.id);
	if (!Number.isSafeInteger(id) || id <= 0) error(404);
	const memberId = await getMemberId(locals.user.username);
	const meta = await getBerkas(memberId, id);
	if (!meta) error(404, 'Berkas tidak ditemukan.');
	const bytes = await readDocFile(docPathFor(KIND, id, meta.fileName));
	if (!bytes) error(404, 'File berkas tidak ada di server.');
	const disposition = url.searchParams.get('download') === '1' ? 'attachment' : 'inline';
	return new Response(new Uint8Array(bytes), {
		headers: {
			'content-type': meta.contentType || 'application/octet-stream',
			'content-disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(meta.fileName)}`,
			'x-content-type-options': 'nosniff',
			'cache-control': 'private, max-age=300'
		}
	});
};

/** Every open entry under the grid's search, filters and sort, for Export. */
export const exportHandler: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	return Response.json((await listAktivitas(memberId, locals.user.username, parseExportParams(url))).rows);
};
