/**
 * Print pages (routes under (print)) open inside the print-preview popup, in an iframe. There they
 * must not print themselves on load or show their own toolbar: the popup has the Print button.
 */
export const isEmbedded = () => typeof window !== 'undefined' && window.self !== window.top;

/** Auto-print on load when the page has its own tab; does nothing inside the preview popup. */
export function autoPrint() {
	if (isEmbedded()) return;
	const t = setTimeout(() => window.print(), 300);
	return () => clearTimeout(t);
}
