export const THEME_MODES = ['light', 'dark', 'system'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

/**
 * Accent color presets. Each swaps `--primary`/`--ring`/`--sidebar-primary`
 * (see app.css `[data-theme="…"]` blocks) and nothing else — the surfaces
 * around them come from the palette below, so the two axes compose without
 * fighting each other over the same variables.
 */
export const THEME_COLORS = [
	{ value: 'default', label: 'Default', swatch: 'oklch(0.205 0 0)' },
	{ value: 'red', label: 'Red', swatch: 'oklch(0.577 0.245 27)' },
	{ value: 'rose', label: 'Rose', swatch: 'oklch(0.586 0.24 17)' },
	{ value: 'orange', label: 'Orange', swatch: 'oklch(0.646 0.222 41)' },
	{ value: 'amber', label: 'Amber', swatch: 'oklch(0.769 0.188 70)' },
	{ value: 'green', label: 'Green', swatch: 'oklch(0.6 0.15 145)' },
	{ value: 'teal', label: 'Teal', swatch: 'oklch(0.6 0.14 175)' },
	{ value: 'blue', label: 'Blue', swatch: 'oklch(0.585 0.2 260)' },
	{ value: 'indigo', label: 'Indigo', swatch: 'oklch(0.585 0.21 275)' },
	{ value: 'violet', label: 'Violet', swatch: 'oklch(0.58 0.22 293)' },
	{ value: 'pink', label: 'Pink', swatch: 'oklch(0.62 0.21 350)' }
] as const;
export type ThemeColor = (typeof THEME_COLORS)[number]['value'];

/**
 * Surface palettes — the axis the accent picker deliberately does not touch.
 *
 * A palette re-tints every surface (background, card, popover, muted, border, sidebar),
 * which is what actually makes the app look like a different app; swapping only the accent
 * leaves the same grey dashboard with a new button colour. The colours themselves live in
 * app.css, where each palette is a handful of seed values — hue, tint strength, the odd
 * lightness — that a shared block turns into the full set.
 *
 * `accent` is the accent this palette was designed around: picking a palette switches to it
 * so one click gives a finished look. The accent picker still overrides it afterwards, so
 * the two stay independent.
 *
 * No preview colours here on purpose. The picker's swatch is an element carrying
 * `data-palette`, so it reads the real `--sidebar`/`--background` of the palette it is
 * offering — a copy kept here would be one more thing to keep in step with the CSS.
 */
export const THEME_PALETTES = [
	{ value: 'neutral', label: 'Netral', accent: 'default', group: 'Dasar' },
	{ value: 'slate', label: 'Slate', accent: 'blue', group: 'Dasar' },
	{ value: 'stone', label: 'Stone', accent: 'amber', group: 'Dasar' },
	{ value: 'forest', label: 'Forest', accent: 'green', group: 'Dasar' },
	{ value: 'ocean', label: 'Ocean', accent: 'teal', group: 'Dasar' },
	{ value: 'wine', label: 'Wine', accent: 'rose', group: 'Dasar' },
	{ value: 'sky', label: 'Sky', accent: 'blue', group: 'Dasar' },
	{ value: 'mint', label: 'Mint', accent: 'teal', group: 'Dasar' },
	{ value: 'sand', label: 'Sand', accent: 'amber', group: 'Dasar' },
	{ value: 'blush', label: 'Blush', accent: 'pink', group: 'Dasar' },
	{ value: 'olive', label: 'Olive', accent: 'green', group: 'Dasar' },
	{ value: 'graphite', label: 'Graphite', accent: 'indigo', group: 'Dasar' },

	{ value: 'nord', label: 'Nord', accent: 'teal', group: 'Editor' },
	{ value: 'dracula', label: 'Dracula', accent: 'violet', group: 'Editor' },
	{ value: 'solarized', label: 'Solarized', accent: 'teal', group: 'Editor' },
	{ value: 'tokyo', label: 'Tokyo Night', accent: 'indigo', group: 'Editor' },
	{ value: 'catppuccin', label: 'Catppuccin', accent: 'pink', group: 'Editor' },
	{ value: 'gruvbox', label: 'Gruvbox', accent: 'orange', group: 'Editor' },
	{ value: 'onedark', label: 'One Dark', accent: 'blue', group: 'Editor' },
	{ value: 'midnight', label: 'Midnight', accent: 'indigo', group: 'Editor' },
	{ value: 'monokai', label: 'Monokai', accent: 'green', group: 'Editor' },
	{ value: 'everforest', label: 'Everforest', accent: 'green', group: 'Editor' },
	{ value: 'kanagawa', label: 'Kanagawa', accent: 'indigo', group: 'Editor' },
	{ value: 'rosepine', label: 'Rosé Pine', accent: 'rose', group: 'Editor' },
	{ value: 'github', label: 'GitHub', accent: 'blue', group: 'Editor' },
	{ value: 'ayu', label: 'Ayu', accent: 'orange', group: 'Editor' },

	{ value: 'navy', label: 'Navy', accent: 'blue', group: 'Korporat' },
	{ value: 'steel', label: 'Steel', accent: 'indigo', group: 'Korporat' },
	{ value: 'bankgreen', label: 'Hijau Bank', accent: 'green', group: 'Korporat' },
	{ value: 'brick', label: 'Bata', accent: 'red', group: 'Korporat' },
	{ value: 'teal', label: 'Teal', accent: 'teal', group: 'Korporat' },
	{ value: 'plum', label: 'Plum', accent: 'violet', group: 'Korporat' }
] as const;

/** Section headings in the picker, in the order they should appear. */
export const PALETTE_GROUPS = ['Dasar', 'Editor', 'Korporat'] as const;

export type ThemePalette = (typeof THEME_PALETTES)[number]['value'];

/**
 * Sidebar treatment, applied on top of whatever palette is active. 'accent'
 * resolves to `var(--primary)` in CSS rather than a fixed colour, so it tracks
 * the accent picker automatically instead of needing a variant per colour.
 */
export const SIDEBAR_STYLES = [
	{ value: 'default', label: 'Netral' },
	{ value: 'dark', label: 'Gelap' },
	{ value: 'accent', label: 'Berwarna' }
] as const;
export type SidebarStyle = (typeof SIDEBAR_STYLES)[number]['value'];

/** Corner roundness — one `--radius`, inherited by every button, card, input and dialog. */
export const RADIUS_OPTIONS = [
	{ value: 'sharp', label: 'Tajam', size: '0rem' },
	{ value: 'normal', label: 'Normal', size: '0.5rem' },
	{ value: 'round', label: 'Bulat', size: '0.875rem' }
] as const;
export type ThemeRadius = (typeof RADIUS_OPTIONS)[number]['value'];

/**
 * Interface scale, applied as the root font size. Everything in the app is sized in `rem`,
 * so this moves text, padding, control heights and corner radius together — it is closer to
 * a density control than a font-size one, which is the point on a dense ERP screen.
 *
 * 16px is the browser default and stays "Normal"; the others are deliberately mild, because
 * the layout is built around the middle value.
 */
export const SCALE_OPTIONS = [
	{ value: 'compact', label: 'Kecil', size: '15px' },
	{ value: 'normal', label: 'Normal', size: '16px' },
	{ value: 'large', label: 'Besar', size: '17.5px' }
] as const;
export type ThemeScale = (typeof SCALE_OPTIONS)[number]['value'];
/**
 * Font choices. `google` is the Google Fonts `family=` query value (weights included) used to
 * load only the selected face; `system` skips the network entirely and uses the OS UI font.
 *
 * `group` drives the headings in the picker. A flat list of thirty-odd names is a wall of
 * text, and the distinction that matters when picking one — is this for the interface, for
 * reading, or for figures — is exactly the grouping.
 *
 * Weights are 400/500/600/700 wherever a family offers them, because the UI uses all four;
 * the few that ship fewer list only what exists rather than silently getting a synthesised
 * bold.
 */
export const FONT_OPTIONS = [
	// --- Interface ---------------------------------------------------------------------
	{ value: 'system', label: 'Sistem (Default)', group: 'Sans', family: 'ui-sans-serif, system-ui, -apple-system, sans-serif' },
	{ value: 'inter', label: 'Inter', group: 'Sans', family: "'Inter', ui-sans-serif, sans-serif", google: 'Inter:wght@400;500;600;700' },
	{ value: 'roboto', label: 'Roboto', group: 'Sans', family: "'Roboto', ui-sans-serif, sans-serif", google: 'Roboto:wght@400;500;700' },
	{ value: 'open-sans', label: 'Open Sans', group: 'Sans', family: "'Open Sans', ui-sans-serif, sans-serif", google: 'Open+Sans:wght@400;500;600;700' },
	{ value: 'lato', label: 'Lato', group: 'Sans', family: "'Lato', ui-sans-serif, sans-serif", google: 'Lato:wght@400;700' },
	{ value: 'poppins', label: 'Poppins', group: 'Sans', family: "'Poppins', ui-sans-serif, sans-serif", google: 'Poppins:wght@400;500;600;700' },
	{ value: 'montserrat', label: 'Montserrat', group: 'Sans', family: "'Montserrat', ui-sans-serif, sans-serif", google: 'Montserrat:wght@400;500;600;700' },
	{ value: 'nunito', label: 'Nunito', group: 'Sans', family: "'Nunito', ui-sans-serif, sans-serif", google: 'Nunito:wght@400;600;700' },
	{ value: 'raleway', label: 'Raleway', group: 'Sans', family: "'Raleway', ui-sans-serif, sans-serif", google: 'Raleway:wght@400;500;600;700' },
	{ value: 'work-sans', label: 'Work Sans', group: 'Sans', family: "'Work Sans', ui-sans-serif, sans-serif", google: 'Work+Sans:wght@400;500;600;700' },
	{ value: 'rubik', label: 'Rubik', group: 'Sans', family: "'Rubik', ui-sans-serif, sans-serif", google: 'Rubik:wght@400;500;600;700' },
	{ value: 'manrope', label: 'Manrope', group: 'Sans', family: "'Manrope', ui-sans-serif, sans-serif", google: 'Manrope:wght@400;500;600;700' },
	{ value: 'dm-sans', label: 'DM Sans', group: 'Sans', family: "'DM Sans', ui-sans-serif, sans-serif", google: 'DM+Sans:wght@400;500;600;700' },
	{ value: 'plus-jakarta-sans', label: 'Plus Jakarta Sans', group: 'Sans', family: "'Plus Jakarta Sans', ui-sans-serif, sans-serif", google: 'Plus+Jakarta+Sans:wght@400;500;600;700' },
	{ value: 'source-sans-3', label: 'Source Sans 3', group: 'Sans', family: "'Source Sans 3', ui-sans-serif, sans-serif", google: 'Source+Sans+3:wght@400;500;600;700' },
	{ value: 'figtree', label: 'Figtree', group: 'Sans', family: "'Figtree', ui-sans-serif, sans-serif", google: 'Figtree:wght@400;500;600;700' },
	{ value: 'outfit', label: 'Outfit', group: 'Sans', family: "'Outfit', ui-sans-serif, sans-serif", google: 'Outfit:wght@400;500;600;700' },
	{ value: 'public-sans', label: 'Public Sans', group: 'Sans', family: "'Public Sans', ui-sans-serif, sans-serif", google: 'Public+Sans:wght@400;500;600;700' },
	{ value: 'ibm-plex-sans', label: 'IBM Plex Sans', group: 'Sans', family: "'IBM Plex Sans', ui-sans-serif, sans-serif", google: 'IBM+Plex+Sans:wght@400;500;600;700' },
	{ value: 'noto-sans', label: 'Noto Sans', group: 'Sans', family: "'Noto Sans', ui-sans-serif, sans-serif", google: 'Noto+Sans:wght@400;500;600;700' },
	// Slightly narrow, which buys a little room in a dense table.
	{ value: 'barlow', label: 'Barlow', group: 'Sans', family: "'Barlow', ui-sans-serif, sans-serif", google: 'Barlow:wght@400;500;600;700' },
	{ value: 'karla', label: 'Karla', group: 'Sans', family: "'Karla', ui-sans-serif, sans-serif", google: 'Karla:wght@400;500;600;700' },
	{ value: 'mulish', label: 'Mulish', group: 'Sans', family: "'Mulish', ui-sans-serif, sans-serif", google: 'Mulish:wght@400;500;600;700' },
	{ value: 'sora', label: 'Sora', group: 'Sans', family: "'Sora', ui-sans-serif, sans-serif", google: 'Sora:wght@400;500;600;700' },
	{ value: 'space-grotesk', label: 'Space Grotesk', group: 'Sans', family: "'Space Grotesk', ui-sans-serif, sans-serif", google: 'Space+Grotesk:wght@400;500;600;700' },

	// --- Reading -----------------------------------------------------------------------
	{ value: 'merriweather', label: 'Merriweather', group: 'Serif', family: "'Merriweather', ui-serif, Georgia, serif", google: 'Merriweather:wght@400;700' },
	{ value: 'lora', label: 'Lora', group: 'Serif', family: "'Lora', ui-serif, Georgia, serif", google: 'Lora:wght@400;500;600;700' },
	{ value: 'source-serif-4', label: 'Source Serif 4', group: 'Serif', family: "'Source Serif 4', ui-serif, Georgia, serif", google: 'Source+Serif+4:wght@400;600;700' },
	{ value: 'ibm-plex-serif', label: 'IBM Plex Serif', group: 'Serif', family: "'IBM Plex Serif', ui-serif, Georgia, serif", google: 'IBM+Plex+Serif:wght@400;500;600;700' },

	// --- Figures -----------------------------------------------------------------------
	// Every digit the same width, so columns of numbers line up down the page.
	{ value: 'jetbrains-mono', label: 'JetBrains Mono', group: 'Mono', family: "'JetBrains Mono', ui-monospace, monospace", google: 'JetBrains+Mono:wght@400;500;600' },
	{ value: 'ibm-plex-mono', label: 'IBM Plex Mono', group: 'Mono', family: "'IBM Plex Mono', ui-monospace, monospace", google: 'IBM+Plex+Mono:wght@400;500;600' },
	{ value: 'roboto-mono', label: 'Roboto Mono', group: 'Mono', family: "'Roboto Mono', ui-monospace, monospace", google: 'Roboto+Mono:wght@400;500;600;700' },
	{ value: 'fira-code', label: 'Fira Code', group: 'Mono', family: "'Fira Code', ui-monospace, monospace", google: 'Fira+Code:wght@400;500;600;700' },
	{ value: 'space-mono', label: 'Space Mono', group: 'Mono', family: "'Space Mono', ui-monospace, monospace", google: 'Space+Mono:wght@400;700' }
] as const;

/** Section headings in the picker, in the order they should appear. */
export const FONT_GROUPS = ['Sans', 'Serif', 'Mono'] as const;

export type ThemeFont = (typeof FONT_OPTIONS)[number]['value'];
