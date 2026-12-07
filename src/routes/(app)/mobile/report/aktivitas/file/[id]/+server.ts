import { error } from '@sveltejs/kit';
import { readMobileFile } from '$lib/server/mobile-files';
import { getMobileAktivitasFile } from '$lib/server/repositories/mobile-aktivitas';
import type { RequestHandler } from './$types';

/** Types the browser may show inline; anything else the mobile app sent is downloaded. */
const INLINE = /^(image\/(jpeg|png|gif|webp)|application\/pdf)$/i;

/** A Visit photo or Call berkas (COT AbsenBlobHandler / CallBlobHandler), by AbsenID3. */
export const GET: RequestHandler = async ({ params, url, locals }) => {
	if (!locals.user) error(401);
	const id = Number(params.id);
	if (!Number.isSafeInteger(id) || id <= 0) error(404, 'File tidak ditemukan.');
	const meta = await getMobileAktivitasFile(id);
	if (!meta) error(404, 'File tidak ditemukan.');
	const bytes = await readMobileFile(meta.filePath);
	if (!bytes) error(404, 'File tidak ada di server.');
	const inline = INLINE.test(meta.contentType) && url.searchParams.get('download') !== '1';
	const name = meta.fileName || `file-${id}`;
	return new Response(new Uint8Array(bytes), {
		headers: {
			'content-type': inline ? meta.contentType : 'application/octet-stream',
			'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
			'x-content-type-options': 'nosniff',
			'cache-control': 'private, max-age=300'
		}
	});
};
