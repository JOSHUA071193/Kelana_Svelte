/**
 * Turns a raw `User-Agent` header into something a user actually reads, e.g. "Chrome di
 * Windows" — for the login history list, not for any decision the app makes, so a rough
 * heuristic is fine; no need for a full parsing library.
 */
export function describeUserAgent(ua: string | null | undefined): string {
	if (!ua) return 'Tidak diketahui';

	const browser = /Edg\//.test(ua)
		? 'Edge'
		: /OPR\/|Opera/.test(ua)
			? 'Opera'
			: /Chrome\//.test(ua)
				? 'Chrome'
				: /Firefox\//.test(ua)
					? 'Firefox'
					: /Safari\//.test(ua)
						? 'Safari'
						: 'Browser lain';

	const os = /Windows/.test(ua)
		? 'Windows'
		: /Mac OS X/.test(ua)
			? 'macOS'
			: /Android/.test(ua)
				? 'Android'
				: /iPhone|iPad|iPod/.test(ua)
					? 'iOS'
					: /Linux/.test(ua)
						? 'Linux'
						: 'perangkat lain';

	return `${browser} di ${os}`;
}
