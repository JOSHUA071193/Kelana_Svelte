import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '$env/dynamic/private';

/**
 * Scanned documents (Kwitansi › File Dokumen). The database keeps the record — original name,
 * type, size and `PathFile` (`/DocFiles/<kind>/yyyy/MM/<guid>.<ext>`, the old program's layout) —
 * and the bytes live on disk under `DOC_FILES_DIR` (default `./DocFiles`). Files are saved
 * under a random name, so what the user typed never reaches the file system.
 */
export const MAX_DOC_BYTES = 10 * 1024 * 1024;

const TYPES: Record<string, string> = {
	'.pdf': 'application/pdf',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.png': 'image/png',
	'.gif': 'image/gif',
	'.webp': 'image/webp',
	'.xls': 'application/vnd.ms-excel',
	'.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
	'.doc': 'application/msword',
	'.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
};

export const DOC_EXTENSIONS = Object.keys(TYPES);

const root = () => path.resolve(env.DOC_FILES_DIR || 'DocFiles');

/** Absolute path of a stored `PathFile`, or null when it points outside the document folder. */
function resolveStored(pathFile: string): string | null {
	const rel = pathFile
		.split(/[/\\]/)
		.filter(Boolean)
		.join('/')
		.replace(/^DocFiles\//i, '');
	const abs = path.resolve(root(), rel);
	return abs.startsWith(root() + path.sep) ? abs : null;
}

export interface SavedDoc {
	namaFile: string;
	namaFileAsli: string;
	contentType: string;
	extensi: string;
	pathFile: string;
	size: number;
}

/** Validates and writes one uploaded file; returns the record to store, or an error message. */
export async function saveDocFile(kind: string, file: File): Promise<SavedDoc | string> {
	const extensi = path.extname(file.name).toLowerCase();
	if (!TYPES[extensi]) return `Jenis file tidak diizinkan. Gunakan: ${DOC_EXTENSIONS.join(', ')}.`;
	if (file.size === 0) return 'File kosong.';
	if (file.size > MAX_DOC_BYTES) return `Ukuran file maksimal ${MAX_DOC_BYTES / 1024 / 1024} MB.`;
	const now = new Date();
	const sub = `${kind}/${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}`;
	const namaFile = `${randomUUID().replace(/-/g, '')}${extensi}`;
	const pathFile = `/DocFiles/${sub}/${namaFile}`;
	const abs = resolveStored(pathFile);
	if (!abs) return 'Lokasi file tidak valid.';
	await mkdir(path.dirname(abs), { recursive: true });
	await writeFile(abs, Buffer.from(await file.arrayBuffer()));
	return {
		namaFile,
		namaFileAsli: file.name.slice(0, 250),
		contentType: TYPES[extensi],
		extensi,
		pathFile,
		size: file.size
	};
}

/** The stored bytes, or null when the file is not on this server's disk. */
export async function readDocFile(pathFile: string): Promise<Buffer | null> {
	const abs = resolveStored(pathFile);
	if (!abs) return null;
	try {
		return await readFile(abs);
	} catch {
		return null;
	}
}

/** Best effort: the record is what matters, a missing file is not an error. */
export async function removeDocFile(pathFile: string): Promise<void> {
	const abs = resolveStored(pathFile);
	if (abs) await unlink(abs).catch(() => undefined);
}

/** The type and size checks of `saveDocFile`, for a file kept at a path of the caller's choosing. */
export function checkDocFile(file: File): { extensi: string; contentType: string } | string {
	const extensi = path.extname(file.name).toLowerCase();
	if (!TYPES[extensi]) return `Jenis file tidak diizinkan. Gunakan: ${DOC_EXTENSIONS.join(', ')}.`;
	if (file.size === 0) return 'File kosong.';
	if (file.size > MAX_DOC_BYTES) return `Ukuran file maksimal ${MAX_DOC_BYTES / 1024 / 1024} MB.`;
	return { extensi, contentType: TYPES[extensi] };
}

/**
 * For a table that keeps only the original name (no PathFile column): the file sits at
 * `<kind>/<id><ext>` under the document folder, found again from the row's id and name.
 */
export const docPathFor = (kind: string, id: string | number, fileName: string) => `/DocFiles/${kind}/${id}${path.extname(fileName).toLowerCase()}`;

export async function writeDocFile(pathFile: string, file: File): Promise<void> {
	const abs = resolveStored(pathFile);
	if (!abs) throw new Error('doc-files: path outside the document folder');
	await mkdir(path.dirname(abs), { recursive: true });
	await writeFile(abs, Buffer.from(await file.arrayBuffer()));
}
