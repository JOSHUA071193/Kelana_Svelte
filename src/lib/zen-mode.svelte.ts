/**
 * "Maximize content" toggle — hides sidebar/topbar/tab-bar so the current page gets full screen
 * space, without leaving the browser's own chrome (not the native Fullscreen API). Deliberately
 * ephemeral (not persisted to localStorage): it resets to off on every fresh load, like a
 * temporary focus mode rather than a standing preference.
 */
export const zenModeState = $state<{ active: boolean }>({ active: false });

export function toggleZenMode() {
	zenModeState.active = !zenModeState.active;
}

export function exitZenMode() {
	zenModeState.active = false;
}
