import { error } from '@sveltejs/kit';
import { getMemberId } from '$lib/server/member';
import { readMobileFile } from '$lib/server/mobile-files';
import { getCustomerBerkasFile } from '$lib/server/repositories/customers';
import type { RequestHandler } from './$types';

/** Types the browser may show inline; anything else the mobile app sent is downloaded. */
const INLINE = /^(image\/(jpeg|png|gif|webp)|application\/pdf)$/i;

/** One Berkas - Call file of the member's customer (COT CallBlobHandler). */
export const GET: RequestHandler = async ({ params, url, locals }) => {
	if (!locals.user) error(401);
	const memberId = await getMemberId(locals.user.username);
	const meta = await getCustomerBerkasFile(memberId, params.id);
	if (!meta) error(404, 'Berkas tidak ditemukan.');
	const bytes = await readMobileFile(meta.filePath);
	if (!bytes) error(404, 'File berkas tidak ada di server.');
	const inline = INLINE.test(meta.contentType) && url.searchParams.get('download') !== '1';
	const name = meta.fileName || `berkas-${params.id}`;
	return new Response(new Uint8Array(bytes), {
		headers: {
			'content-type': inline ? meta.contentType : 'application/octet-stream',
			'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
			'x-content-type-options': 'nosniff',
			'cache-control': 'private, max-age=300'
		}
	});
};
