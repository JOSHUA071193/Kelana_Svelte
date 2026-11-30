/**
 * Sizes a scroll container to exactly the space left below it, so the grid scrolls on its
 * own and the page around it stays put.
 *
 * A fixed `max-height` guess cannot do this: on a short screen it ends up taller than the
 * viewport and the whole page scrolls just to reach the pagination bar underneath. The
 * element that follows the container (its pager) is measured and left room for.
 */

const MIN_HEIGHT = 240;
/** Gap between the container and whatever sits under it. */
const GAP = 16;

export function measureFillHeight(el: HTMLElement): number {
	const top = el.getBoundingClientRect().top;
	const below = el.nextElementSibling as HTMLElement | null;
	const belowHeight = below ? below.getBoundingClientRect().height + GAP : 0;
	const main = el.closest('main');
	const mainPaddingBottom = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 24;
	return Math.max(MIN_HEIGHT, Math.round(window.innerHeight - top - belowHeight - mainPaddingBottom));
}

/**
 * `use:fillHeight` — keeps the height current as the element moves, the window resizes, or
 * the rows change. Pair it with `overflow-y-auto` on the same element.
 */
export function fillHeight(node: HTMLElement) {
	const apply = () => {
		node.style.height = `${measureFillHeight(node)}px`;
	};
	const schedule = () => requestAnimationFrame(apply);

	schedule();

	// The element's own box changing (rows added, filters shown) moves what is below it.
	const observer = new ResizeObserver(schedule);
	observer.observe(node);
	if (node.nextElementSibling) observer.observe(node.nextElementSibling);

	// A pure window-height change never touches those boxes, so it needs its own listener.
	window.addEventListener('resize', schedule);

	return {
		destroy() {
			observer.disconnect();
			window.removeEventListener('resize', schedule);
		}
	};
}
