import {
  loadTukarGuling,
  tukarGulingActions,
} from "$lib/server/tukar-guling-route";
import type { Actions, PageServerLoad } from "./$types";

/** Koreksi Stok (-) (Inventory22) — see $lib/server/tukar-guling-route. */
export const load: PageServerLoad = ({ url, locals }) =>
  loadTukarGuling("minus", url, locals);

export const actions: Actions = tukarGulingActions("minus");
