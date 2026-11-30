/**
 * The page every printed form shares: an A4 sheet (0.39" margins, as in the old Stimulsoft
 * templates) on a grey background, with a Cetak / Tutup bar above it — left out when the form is
 * shown inside the app's own dialog (`embed`), which has its own. The form-specific layout is
 * passed in as `css` and `body`.
 */

export const escapeHtml = (v: string) =>
	v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** `31-Oct-2026` → `31 / Oct / 2026` style: the day-month-year parts joined by `separator`. */
export const spacedDate = (d: string, separator: string) => d.replaceAll('-', separator);

/** `margin` is the template's page margin in inches (0.39 by default); the body is the sheet less both margins. */
export function reportDocument(opts: {
	title: string;
	css: string;
	body: string;
	embed: boolean;
	margin?: number;
}): string {
	const { title, css, body, embed } = opts;
	const m = opts.margin ?? 0.39;
	const bodyWidth = (8.27 - 2 * m).toFixed(2);
	return `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
	* { box-sizing: border-box; }
	@page { size: A4; margin: ${m}in; }
	body { margin: 0; background: #e8e8e8; font-family: Arial, Helvetica, sans-serif; color: #000; }
	.bar { display: flex; gap: 8px; padding: 10px ${m}in; background: #fff; border-bottom: 1px solid #ccc; }
	.bar button { padding: 6px 14px; border: 1px solid #888; border-radius: 4px; background: #fff; font: 13px Arial, sans-serif; cursor: pointer; }
	.bar button:hover { background: #f1f1f1; }

	/* The paper: A4 wide with the template's 0.39" margins, so a 7.49" wide body. */
	.sheet { width: 8.27in; min-height: 11.69in; margin: 12px auto; padding: ${m}in; background: #fff; box-shadow: 0 1px 6px rgb(0 0 0 / 25%); }
	.body { width: ${bodyWidth}in; }

	@media print {
		body { background: #fff; }
		.bar { display: none; }
		.sheet { width: auto; min-height: 0; margin: 0; padding: 0; box-shadow: none; }
	}

${css}
</style>
</head>
<body>
${
	embed
		? ''
		: `<div class="bar">
	<button type="button" onclick="window.print()">Cetak</button>
	<button type="button" onclick="window.close()">Tutup</button>
</div>`
}
<div class="sheet"><div class="body">
${body}
</div></div>
</body>
</html>`;
}
