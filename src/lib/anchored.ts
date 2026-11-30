/**
 * Places a popover (calendar, clock, lookup list) against a field so it floats above everything else.
 *
 * Inside a form dialog or sheet a panel cannot just be `position: fixed` where it is written: the
 * dialog is centred with `translate` (which makes it the containing block instead of the viewport) and
 * scrolls (`overflow-auto`), so the panel was cut off at the dialog's edge or hidden below it. Table
 * cells with `overflow-x-auto` clip it the same way. So the panel is moved to `<body>` with `floatPanel`
 * and placed with plain viewport coordinates, opening up or down by the room left in the window.
 */

export type AnchorBox = {
	/** Viewport coordinates of the panel's top-left corner (its bottom-left when `above`). */
	top: number;
	left: number;
	width: number;
	/** True when the panel had to open upwards because there was no room below. */
	above: boolean;
};

export function anchorTo(el: HTMLElement, minWidth: number, maxHeight: number): AnchorBox {
	const r = el.getBoundingClientRect();
	const spaceBelow = window.innerHeight - r.bottom;
	const spaceAbove = r.top;
	const above = spaceBelow < maxHeight && spaceAbove > spaceBelow;
	const width = Math.max(r.width, Math.min(minWidth, window.innerWidth - 16));
	return {
		top: above ? r.top - 4 : r.bottom + 4,
		left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
		width,
		above
	};
}

export function anchorStyle(box: AnchorBox, maxHeight: number): string {
	// Opening upwards hangs the panel from its own bottom edge, which the translate does without knowing its height.
	return (
		`position:fixed;pointer-events:auto;left:${box.left}px;top:${box.top}px;width:${box.width}px;max-height:${maxHeight}px;` +
		(box.above ? 'transform:translateY(-100%);' : '')
	);
}

/**
 * Svelte action: moves the panel to `<body>` so no ancestor can clip or re-anchor it. It is marked
 * `data-float-panel` — the dialog and sheet treat a click on it as inside. An open modal switches
 * pointer events off for the rest of the page, so the panel's own style (`anchorStyle`, the lookup's
 * `listStyle`) must say `pointer-events:auto`; it cannot be set here, Svelte rewrites `style`.
 */
export function floatPanel(node: HTMLElement) {
	node.setAttribute('data-float-panel', '');
	document.body.appendChild(node);
	return { destroy: () => node.remove() };
}

/** For a dialog or sheet's `onInteractOutside`: a click on a floating panel is not "outside". */
export function ignoreFloatPanel(event: Event) {
	if (event.target instanceof Element && event.target.closest('[data-float-panel]')) event.preventDefault();
}

/**
 * Keeps a panel glued to its field while anything scrolls or the window resizes.
 * `true` on the scroll listener catches ancestors scrolling, not just the window.
 */
export function trackAnchor(update: () => void): () => void {
	window.addEventListener('scroll', update, true);
	window.addEventListener('resize', update);
	return () => {
		window.removeEventListener('scroll', update, true);
		window.removeEventListener('resize', update);
	};
}
