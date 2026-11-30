// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
import type { SessionUser } from '$lib/types';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			user: SessionUser | null;
			/**
			 * The signed-in user's appearance preferences, read once in `hooks.server.ts` so the
			 * theme can be written straight into the `<html>` tag it sends. Only populated for
			 * document requests — the layout hands it to the client, which needs it just once.
			 */
			themePrefs: Record<string, string> | null;
		}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}
}

export {};
