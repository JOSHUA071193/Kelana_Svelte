import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { readDocFile, removeDocFile, writeDocFile } from './doc-files';

/**
 * Files and photos sent in chat. Kept on disk under DOC_FILES_DIR like the other uploads
 * (`/DocFiles/Chat/yyyy/MM/<guid>.<ext>`), under a random name, so what the user named the
 * file never reaches the file system; the original name stays in App_ChatFile.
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

export interface SavedChatFile {
	fileName: string;
	contentType: string;
	size: number;
	pathFile: string;
}

/** Validates and writes one file; returns what to record, or an error message for the sender. */
export async function saveChatFile(file: File): Promise<SavedChatFile | string> {
	const ext = path.extname(file.name).toLowerCase();
	const contentType = TYPES[ext];
	if (!contentType) return `Jenis file ${ext || 'ini'} tidak bisa dikirim. Gunakan: ${CHAT_FILE_EXTENSIONS.join(', ')}.`;
	if (file.size === 0) return 'File kosong.';
	if (file.size > MAX_CHAT_FILE_BYTES) return `Ukuran file maksimal ${MAX_CHAT_FILE_BYTES / 1024 / 1024} MB.`;
	const now = new Date();
	const pathFile = `/DocFiles/Chat/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${randomUUID().replace(/-/g, '')}${ext}`;
	await writeDocFile(pathFile, file);
	return { fileName: file.name.slice(0, 250), contentType, size: file.size, pathFile };
}

export const readChatFile = readDocFile;
export const removeChatFile = removeDocFile;
