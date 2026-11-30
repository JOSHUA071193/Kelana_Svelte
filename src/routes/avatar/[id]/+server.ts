import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getAvatarDataUrl } from '$lib/server/repositories/users';

/**
 * Serves a user's profile photo as a real image response instead of shipping the
 * `data:` URL inside every page's load data. The URL carries a `?v=` stamp built from
 * the photo's size and the row's `Updated` time (see `mapUser`), so it can be cached
 * immutably: a new photo means a new URL.
 *
 * `hooks.server.ts` already turns anonymous requests away, and every signed-in user
 * can see these faces anyway (sidebar, chat, admin lists), so no extra check here.
 */
const DATA_URL = /^data:(?<mime>image\/[a-z0-9.+-]+);base64,(?<payload>[A-Za-z0-9+/=]+)$/i;

export const GET: RequestHandler = async ({ params, request, setHeaders }) => {
	const dataUrl = await getAvatarDataUrl(params.id);
	if (!dataUrl) throw error(404, 'Foto profil tidak ditemukan.');

	const match = DATA_URL.exec(dataUrl.trim());
	if (!match?.groups) throw error(404, 'Format foto profil tidak dikenali.');

	const body = Buffer.from(match.groups.payload, 'base64');
	// Content-addressed enough for a strong ETag: same bytes, same length, same photo.
	const etag = `"${params.id}-${body.length}"`;
	if (request.headers.get('if-none-match') === etag) {
		return new Response(null, { status: 304, headers: { etag } });
	}

	setHeaders({ etag });
	return new Response(new Uint8Array(body), {
		headers: {
			'content-type': match.groups.mime,
			'content-length': String(body.length),
			// Private: it is a person's photo, so proxies must not share it.
			'cache-control': 'private, max-age=31536000, immutable'
		}
	});
};
