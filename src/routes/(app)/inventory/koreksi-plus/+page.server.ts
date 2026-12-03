import {
  loadTukarGuling,
  tukarGulingActions,
} from "$lib/server/tukar-guling-route";
import type { Actions, PageServerLoad } from "./$types";

/** Koreksi Stok (+) (Inventory23) — see $lib/server/tukar-guling-route. */
export const load: PageServerLoad = ({ url, locals }) =>
  loadTukarGuling("plus", url, locals);

export const actions: Actions = tukarGulingActions("plus");
