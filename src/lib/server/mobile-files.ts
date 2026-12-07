import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '$env/dynamic/private';

/**
 * Files uploaded by the mobile app (tAbsen3.FilePath). The app writes absolute Windows paths of
 * its own server, e.g. `X:\Kelana_Doc\Penawaran\CUST0002\a.pdf` or `E:\Kelana_Doc\Visit\...`.
 *
 * With `MOBILE_FILES_DIR` set (the folder that holds that `Kelana_Doc` share, as this server sees
 * it), the part after `Kelana_Doc\` is read from there; a path without that segment is refused.
 * Without it, the stored path is read as-is, which only works on the mobile server itself.
 * The path always comes from the database row, never from the request.
 */
const SHARE = 'kelana_doc';

export function resolveMobileFile(filePath: string): string | null {
	const parts = filePath.split(/[/\\]/).filter(Boolean);
	const root = env.MOBILE_FILES_DIR?.trim();
	if (!root) return path.isAbsolute(filePath) ? path.resolve(filePath) : null;
	const i = parts.findIndex((p) => p.toLowerCase() === SHARE);
	if (i < 0 || i === parts.length - 1) return null;
	const base = path.resolve(root);
	const abs = path.resolve(base, ...parts.slice(i + 1));
	return abs.startsWith(base + path.sep) ? abs : null;
}

/** The file's bytes, or null when it is not reachable from this server. */
export async function readMobileFile(filePath: string): Promise<Buffer | null> {
	const abs = resolveMobileFile(filePath);
	if (!abs) return null;
	try {
		return await readFile(abs);
	} catch {
		return null;
	}
}
