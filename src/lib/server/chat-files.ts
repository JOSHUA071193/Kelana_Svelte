import { existsSync } from 'node:fs';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '$env/dynamic/private';
import { MONTHS_SHORT } from '$lib/field-format';
import { readDocFile, removeDocFile } from './doc-files';

/**
 * Files and photos sent in chat, kept on disk as
 * `<CHAT_FILES_DIR>\<login user id>\<MMM-yyyy>\<original name>` — e.g.
 * `X:\Kelana_Doc\Chat\dio\Des-2026\laporan.pdf`. The folder, first that applies:
 * 1. CHAT_FILES_DIR, when set;
 * 2. `<MOBILE_FILES_DIR>\Chat`, when that is set;
 * 3. `X:\Kelana_Doc\Chat`, when this machine has X:\Kelana_Doc — the company's document folder on
 *    the IIS server, so the server needs no setting for it;
 * 4. `<DOC_FILES_DIR>\Chat` — a developer's PC without X:.
 * A name already taken in that folder gets " (2)", " (3)", … rather than overwriting.
 *
 * App_ChatFile.PathFile holds `chat:<user>/<MMM-yyyy>/<name>`, relative to that folder, so the
 * folder can be moved by changing the setting. Files sent before this layout have
 * `/DocFiles/Chat/...` and are still read from DOC_FILES_DIR.
 */
export const MAX_CHAT_FILE_BYTES = 10 * 1024 * 1024;

const TYPES: Record<string, string> = {
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.png': 'image/png',
	'.gif': 'image/gif',
	'.webp': 'image/webp',
	'.bmp': 'image/bmp',
	'.pdf': 'application/pdf',
	'.txt': 'text/plain',
	'.csv': 'text/csv',
	'.xls': 'application/vnd.ms-excel',
	'.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
	'.doc': 'application/msword',
	'.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
	'.ppt': 'application/vnd.ms-powerpoint',
	'.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
	'.zip': 'application/zip',
	'.rar': 'application/vnd.rar',
	'.7z': 'application/x-7z-compressed'
};

export const CHAT_FILE_EXTENSIONS = Object.keys(TYPES);

/** Shown in the browser rather than downloaded: images and PDFs. Everything else is an attachment. */
export const isInlineType = (contentType: string) => contentType.startsWith('image/') || contentType === 'application/pdf';

const PREFIX = 'chat:';
const KELANA_DOC = 'X:\\Kelana_Doc';
let kelanaDocExists: boolean | undefined;

const root = () => {
	const chat = env.CHAT_FILES_DIR?.trim();
	if (chat) return path.resolve(chat);
	const mobile = env.MOBILE_FILES_DIR?.trim();
	if (mobile) return path.resolve(mobile, 'Chat');
	kelanaDocExists ??= process.platform === 'win32' && existsSync(KELANA_DOC);
	if (kelanaDocExists) return path.join(KELANA_DOC, 'Chat');
	return path.resolve(env.DOC_FILES_DIR || 'DocFiles', 'Chat');
};

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** One path segment Windows accepts: no \ / : * ? " < > |, no control characters, no trailing dot or space. */
function safeSegment(value: string, fallback: string): string {
	let s = value
		.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
		.replace(/[. ]+$/, '')
		.trim();
	if (!s || s === '.' || s === '..') s = fallback;
	if (RESERVED.test(s.split('.')[0])) s = `_${s}`;
	return s;
}

/** Absolute path of a stored `chat:` PathFile, or null when it points outside the chat folder. */
function resolveChat(pathFile: string): string | null {
	const rel = pathFile.slice(PREFIX.length).split(/[/\\]/).filter(Boolean);
	const abs = path.resolve(root(), ...rel);
	return abs.startsWith(root() + path.sep) ? abs : null;
}

export interface SavedChatFile {
	fileName: string;
	contentType: string;
	size: number;
	pathFile: string;
}

/** Validates and writes one file; returns what to record, or an error message for the sender. */
export async function saveChatFile(file: File, loginId: string): Promise<SavedChatFile | string> {
	const ext = path.extname(file.name).toLowerCase();
	const contentType = TYPES[ext];
	if (!contentType) return `Jenis file ${ext || 'ini'} tidak bisa dikirim. Gunakan: ${CHAT_FILE_EXTENSIONS.join(', ')}.`;
	if (file.size === 0) return 'File kosong.';
	if (file.size > MAX_CHAT_FILE_BYTES) return `Ukuran file maksimal ${MAX_CHAT_FILE_BYTES / 1024 / 1024} MB.`;

	const now = new Date();
	const user = safeSegment(loginId, 'user');
	const month = `${MONTHS_SHORT[now.getMonth()]}-${now.getFullYear()}`;
	const name = safeSegment(file.name, `file${ext}`).slice(0, 180);
	const stem = name.slice(0, name.length - path.extname(name).length);
	const dir = path.join(root(), user, month);
	try {
		await mkdir(dir, { recursive: true });
	} catch {
		return 'Folder penyimpanan file chat tidak bisa diakses. Hubungi admin.';
	}

	const bytes = Buffer.from(await file.arrayBuffer());
	for (let n = 1; n < 1000; n++) {
		const candidate = n === 1 ? name : `${stem} (${n})${path.extname(name)}`;
		try {
			// 'wx': fails if the name is taken, so two uploads of the same name never overwrite each other.
			await writeFile(path.join(dir, candidate), bytes, { flag: 'wx' });
			return { fileName: file.name.slice(0, 250), contentType, size: file.size, pathFile: `${PREFIX}${user}/${month}/${candidate}` };
		} catch (e) {
			if ((e as { code?: string }).code !== 'EEXIST') return 'File gagal disimpan di server.';
		}
	}
	return 'File gagal disimpan di server.';
}

/** The stored bytes, or null when the file is not on this server's disk. */
export async function readChatFile(pathFile: string): Promise<Buffer | null> {
	if (!pathFile.startsWith(PREFIX)) return readDocFile(pathFile);
	const abs = resolveChat(pathFile);
	if (!abs) return null;
	try {
		return await readFile(abs);
	} catch {
		return null;
	}
}

export async function removeChatFile(pathFile: string): Promise<void> {
	if (!pathFile.startsWith(PREFIX)) return removeDocFile(pathFile);
	const abs = resolveChat(pathFile);
	if (abs) await unlink(abs).catch(() => undefined);
}
