import {
	FONT_OPTIONS,
	RADIUS_OPTIONS,
	SCALE_OPTIONS,
	type SidebarStyle,
	type ThemeColor,
	type ThemeFont,
	type ThemeMode,
	type ThemePalette,
	type ThemeRadius,
	type ThemeScale
} from './config/theme';

const FONT_LINK_ID = 'kelana-google-font';

/**
 * The resolved font, not just its option key. The inline script in app.html paints before this
 * module (and its font catalog) loads, so without these it can apply every other preference
 * but not the font — and a signed-out page such as /login, which gets nothing from the server,
 * would paint in the default face and then visibly reflow into the chosen one.
 */
const FONT_FAMILY_KEY = 'kelana-theme-font-family';
const FONT_HREF_KEY = 'kelana-theme-font-href';

/**
 * Written out per key rather than derived from the field name: the same strings are
 * hard-coded in the anti-FOUC script in app.html, which has no access to this module,
 * so a rename here has to be a deliberate edit in both places.
 */
const STORAGE_KEYS = {
	mode: 'kelana-theme-mode',
	color: 'kelana-theme-color',
	font: 'kelana-theme-font',
	palette: 'kelana-theme-palette',
	sidebar: 'kelana-theme-sidebar',
	radius: 'kelana-theme-radius',
	scale: 'kelana-theme-scale'
} as const;

export interface ThemePrefs {
	mode: ThemeMode;
	color: ThemeColor;
	font: ThemeFont;
	palette: ThemePalette;
	sidebar: SidebarStyle;
	radius: ThemeRadius;
	scale: ThemeScale;
}

export const theme = $state<ThemePrefs>({
	mode: 'system',
	color: 'default',
	font: 'system',
	palette: 'neutral',
	sidebar: 'default',
	radius: 'normal',
	scale: 'normal'
});

/**
 * Kept out of `theme` because that object is what gets persisted — this one is derived
 * from the OS, not a preference. The picker reads it to show each palette's swatch in
 * the mode the user is actually looking at.
 */
export const themeRuntime = $state({ systemDark: false });

let initialized = false;
let hydratedFromServer = false;

/** Whether the app is currently rendering dark, resolving 'system' against the OS. */
export function isDarkActive(): boolean {
	return theme.mode === 'dark' || (theme.mode === 'system' && themeRuntime.systemDark);
}

/**
 * Writes a stored string into its typed slot. Stored values come from localStorage and the
 * database as plain strings, so one narrow cast lives here rather than at each call site;
 * a value that no longer matches an option simply selects no CSS block and renders as the
 * default, which is why this doesn't need to validate.
 */
function assign<K extends keyof ThemePrefs>(key: K, value: string) {
	theme[key] = value as ThemePrefs[K];
}

function applyToDom() {
	if (typeof document === 'undefined') return;
	const root = document.documentElement;

	const isDark = isDarkActive();
	root.classList.toggle('dark', isDark);

	// Mirrors what hooks.server.ts writes: nothing reads it after load, but leaving a stale
	// value behind would make the DOM lie about which mode is selected.
	root.setAttribute('data-mode', theme.mode);

	// The "no attribute" case is the base :root/.dark block, not a separate CSS block —
	// removing rather than writing a value is what makes those defaults apply.
	toggleAttr(root, 'data-theme', theme.color, 'default');
	toggleAttr(root, 'data-palette', theme.palette, 'neutral');
	toggleAttr(root, 'data-sidebar', theme.sidebar, 'default');

	const radius = RADIUS_OPTIONS.find((r) => r.value === theme.radius) ?? RADIUS_OPTIONS[1];
	root.style.setProperty('--radius', radius.size);

	// The root font size, not a --var: every rem in the app keys off it, which is what makes
	// this scale spacing and control heights along with the text.
	const scale = SCALE_OPTIONS.find((s) => s.value === theme.scale) ?? SCALE_OPTIONS[1];
	root.style.fontSize = scale.size;
}

function toggleAttr(root: HTMLElement, attr: string, value: string, defaultValue: string) {
	if (value === defaultValue) root.removeAttribute(attr);
	else root.setAttribute(attr, value);
}

/** Lazy-loads the selected font's Google Fonts stylesheet (skipped for "system") and points `--font-sans` at it. */
function applyFont() {
	if (typeof document === 'undefined') return;
	const option = FONT_OPTIONS.find((f) => f.value === theme.font) ?? FONT_OPTIONS[0];

	const existingLink = document.getElementById(FONT_LINK_ID) as HTMLLinkElement | null;
	if ('google' in option && option.google) {
		const href = `https://fonts.googleapis.com/css2?family=${option.google}&display=swap`;
		if (existingLink) {
			existingLink.href = href;
		} else {
			const link = document.createElement('link');
			link.id = FONT_LINK_ID;
			link.rel = 'stylesheet';
			link.href = href;
			document.head.appendChild(link);
		}
	} else if (existingLink) {
		existingLink.remove();
	}

	document.documentElement.style.setProperty('--font-sans', option.family);

	try {
		localStorage.setItem(FONT_FAMILY_KEY, option.family);
		if ('google' in option && option.google) {
			localStorage.setItem(FONT_HREF_KEY, `https://fonts.googleapis.com/css2?family=${option.google}&display=swap`);
		} else {
			localStorage.removeItem(FONT_HREF_KEY);
		}
	} catch {
		// storage unavailable — the font still applies, only the next first paint won't have it
	}
}

/** Sync the reactive store to what the anti-FOUC inline script (see app.html) already applied, and wire up live `prefers-color-scheme` changes. Call once on app mount. */
export function initTheme() {
	if (initialized || typeof window === 'undefined') return;
	initialized = true;

	for (const key of Object.keys(STORAGE_KEYS) as (keyof ThemePrefs)[]) {
		const stored = localStorage.getItem(STORAGE_KEYS[key]);
		if (stored) assign(key, stored);
	}

	const mq = window.matchMedia('(prefers-color-scheme: dark)');
	themeRuntime.systemDark = mq.matches;
	mq.addEventListener('change', (e) => {
		themeRuntime.systemDark = e.matches;
		applyToDom();
	});

	// When the server already painted the account's theme onto <html>, writing this browser's
	// stored copy over it would undo it for the moment before `hydrateFromServer` puts the
	// account's version back — pointless work, and wrong if the two disagree.
	if (!document.documentElement.hasAttribute('data-ssr-theme')) applyToDom();
	applyFont();
}

/**
 * Adopts the preferences stored on the user's account, which is what carries a theme
 * across devices — localStorage alone would leave a second machine on the defaults.
 *
 * Runs once per page load and only when the account actually has something saved, so
 * a fresh account keeps whatever this browser was already using (and pushes it up on
 * the next change) rather than being reset to the defaults.
 */
export function hydrateFromServer(prefs: Partial<ThemePrefs> | null | undefined) {
	if (hydratedFromServer || typeof window === 'undefined' || !prefs) return;
	hydratedFromServer = true;

	let changed = false;
	for (const key of Object.keys(STORAGE_KEYS) as (keyof ThemePrefs)[]) {
		const value = prefs[key];
		if (!value || theme[key] === value) continue;
		assign(key, value);
		localStorage.setItem(STORAGE_KEYS[key], value);
		changed = true;
	}
	if (!changed) return;

	applyToDom();
	applyFont();
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Mirrors the current preferences onto the account. Debounced and deliberately
 * fire-and-forget: the theme has already been applied locally, so a failed save is
 * worth nothing more than losing the cross-device copy until the next change.
 */
function persist() {
	if (typeof window === 'undefined') return;
	if (saveTimer) clearTimeout(saveTimer);
	saveTimer = setTimeout(() => {
		void fetch('/api/theme', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				mode: theme.mode,
				color: theme.color,
				font: theme.font,
				palette: theme.palette,
				sidebar: theme.sidebar,
				radius: theme.radius,
				scale: theme.scale
			})
		}).catch(() => {});
	}, 600);
}

function set<K extends keyof ThemePrefs>(key: K, value: ThemePrefs[K]) {
	theme[key] = value;
	localStorage.setItem(STORAGE_KEYS[key], value);
	persist();
}

export function setThemeMode(mode: ThemeMode) {
	set('mode', mode);
	applyToDom();
}

export function setThemeColor(color: ThemeColor) {
	set('color', color);
	applyToDom();
}

export function setThemeFont(font: ThemeFont) {
	set('font', font);
	applyFont();
}

/**
 * Also switches to the accent the palette was designed around — picking "Nord" and
 * still seeing the previous accent's buttons reads as the palette not having worked.
 * The accent picker overrides it afterwards, so nothing is locked.
 */
export function setThemePalette(palette: ThemePalette, accent: ThemeColor) {
	set('palette', palette);
	set('color', accent);
	applyToDom();
}

export function setSidebarStyle(style: SidebarStyle) {
	set('sidebar', style);
	applyToDom();
}

export function setThemeRadius(radius: ThemeRadius) {
	set('radius', radius);
	applyToDom();
}

export function setThemeScale(scale: ThemeScale) {
	set('scale', scale);
	applyToDom();
}
