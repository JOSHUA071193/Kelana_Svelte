import { error } from '@sveltejs/kit';
import type { ChatAttachment } from '$lib/types';
import { removeChatFile, saveChatFile } from './chat-files';
import { insertChatFile } from './repositories/chat';

const MAX_TEXT = 1000;

/**
 * What a send request carries: JSON `{ message, toUserId }` for text, or a form with `file`
 * (plus an optional `message` caption and `toUserId`) for a file or photo.
 */
export async function readSendBody(request: Request): Promise<{ text: string; toUserId: string; file: File | null }> {
	const isForm = (request.headers.get('content-type') ?? '').includes('multipart/form-data');
	let text = '';
	let toUserId = '';
	let file: File | null = null;
	if (isForm) {
		const form = await request.formData().catch(() => null);
		if (!form) throw error(400, 'File gagal diterima. Ukurannya mungkin terlalu besar.');
		text = String(form.get('message') ?? '').trim();
		toUserId = String(form.get('toUserId') ?? '');
		const f = form.get('file');
		file = f instanceof File && f.size > 0 ? f : null;
	} else {
		const body = await request.json().catch(() => null);
		text = typeof body?.message === 'string' ? body.message.trim() : '';
		toUserId = typeof body?.toUserId === 'string' ? body.toUserId : '';
	}
	if (!text && !file) throw error(400, 'Pesan tidak boleh kosong.');
	if (text.length > MAX_TEXT) throw error(400, `Pesan maksimal ${MAX_TEXT} karakter.`);
	return { text, toUserId, file };
}

/**
 * Writes the file and records it; `send` then stores the message pointing at it. If anything
 * after the write fails, the file is removed again so no orphan is left on disk.
 */
export async function sendWithFile<T>(
	uploader: { id: string; username: string },
	toUserId: string | null,
	file: File | null,
	send: (attachment?: ChatAttachment) => Promise<T>
): Promise<T> {
	if (!file) return send();
	const saved = await saveChatFile(file, uploader.username);
	if (typeof saved === 'string') throw error(400, saved);
	try {
		return await send(await insertChatFile(uploader.id, toUserId, saved));
	} catch (e) {
		await removeChatFile(saved.pathFile);
		throw e;
	}
}
