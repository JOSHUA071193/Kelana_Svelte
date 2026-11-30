/**
 * "Install aplikasi" for the top bar. Chrome/Edge (desktop and Android) fire
 * `beforeinstallprompt` when the app can be installed; the inline script in app.html keeps
 * that event on `window.__kelanaInstallPrompt` in case it fires before this module loads, and
 * calling its `prompt()` opens the browser's own install dialog. iOS has no such event — the
 * only way there is Safari's Share → Add to Home Screen — so on iOS the button explains that
 * instead. Already running as the installed app (standalone): nothing to offer.
 */

interface InstallPromptEvent extends Event {
	prompt(): Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

declare global {
	interface Window {
		__kelanaInstallPrompt?: InstallPromptEvent;
	}
}

let deferred = $state<InstallPromptEvent | null>(null);
let standalone = $state(false);
let ios = $state(false);
let started = false;

/** Call once on the client; later calls do nothing. */
export function initPwaInstall(): void {
	if (started || typeof window === 'undefined') return;
	started = true;

	standalone =
		window.matchMedia('(display-mode: standalone)').matches ||
		(navigator as Navigator & { standalone?: boolean }).standalone === true;
	// iPadOS reports itself as a Mac; touch points tell them apart.
	ios =
		/iphone|ipad|ipod/i.test(navigator.userAgent) ||
		(navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

	deferred = window.__kelanaInstallPrompt ?? null;
	window.addEventListener('beforeinstallprompt', (e) => {
		e.preventDefault();
		deferred = e as InstallPromptEvent;
	});
	window.addEventListener('appinstalled', () => {
		deferred = null;
		window.__kelanaInstallPrompt = undefined;
	});
}

export const pwaInstall = {
	/** The browser can show its install dialog right now. */
	get canPrompt() {
		return !standalone && deferred !== null;
	},
	/** iPhone/iPad in the browser: installing is a manual Share → Add to Home Screen. */
	get showIosSteps() {
		return !standalone && ios && deferred === null;
	}
};

/** Opens the browser's install dialog; true when the user accepted. */
export async function promptInstall(): Promise<boolean> {
	const event = deferred;
	if (!event) return false;
	// An event's prompt() works once; the browser fires a fresh one if it's still installable.
	deferred = null;
	window.__kelanaInstallPrompt = undefined;
	await event.prompt();
	return (await event.userChoice).outcome === 'accepted';
}
