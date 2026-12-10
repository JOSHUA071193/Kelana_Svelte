import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { isInlineType, readChatFile } from '$lib/server/chat-files';
import { getChatFile } from '$lib/server/repositories/chat';

/**
 * A file sent in chat. Room files are open to every signed-in user; a private message's file
 * only to its sender and recipient. Images and PDFs open in the browser, the rest download;
 * `?download` forces a download.
 */
export const GET: RequestHandler = async ({ params, locals, url }) => {
	const user = locals.user!;
	const id = Number(params.id);
	if (!Number.isInteger(id) || id <= 0) throw error(404, 'File tidak ditemukan.');

	const record = await getChatFile(id);
	if (!record) throw error(404, 'File tidak ditemukan.');
	if (record.toUserId !== null && user.id !== record.uploaderId && user.id !== record.toUserId) {
		throw error(403, 'Tidak punya akses ke file ini.');
	}

	const bytes = await readChatFile(record.pathFile);
	if (!bytes) throw error(404, 'File tidak ada di server.');

	const inline = isInlineType(record.contentType) && !url.searchParams.has('download');
	const name = record.fileName.replace(/["\\\r\n]/g, '_');
	return new Response(new Uint8Array(bytes), {
		headers: {
			'Content-Type': record.contentType,
			'Content-Length': String(bytes.length),
			'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(record.fileName)}`,
			'Cache-Control': 'private, max-age=31536000, immutable',
			'X-Content-Type-Options': 'nosniff'
		}
	});
};
