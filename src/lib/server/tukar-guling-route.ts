import { error, fail, json, type RequestHandler } from "@sveltejs/kit";
import {
  parseExportParams,
  parseTableParams,
} from "$lib/server/services/paginate";
import { getMemberId, getMemberInfo } from "$lib/server/member";
import {
  addTukarGulingLine,
  deleteTukarGuling,
  deleteTukarGulingLine,
  getTgCustomer,
  getTgLookups,
  getTukarGuling,
  getTukarGulingCetak,
  insertTukarGuling,
  listTgCustomers,
  listTgProduk,
  listTukarGuling,
  listTukarGulingLines,
  prosesTukarGuling,
  updateTukarGuling,
  type TgEdit,
} from "$lib/server/repositories/tukar-guling";
import { TG_KIND, type TgKind, type TgTab } from "$lib/types/tukar-guling";

/**
 * The server side of /inventory/tukar-guling-keluar, /inventory/tukar-guling-masuk (Inventory28 /
 * Inventory29), /inventory/koreksi-minus and /inventory/koreksi-plus (Inventory22 / Inventory23).
 * The four routes are the same page over four kinds of record, so they share this module and
 * differ only in the `kind` they pass.
 */

const tabOf = (url: URL): TgTab =>
  url.searchParams.get("tab") === "history" ? "history" : "draft";

/** `?tab=draft|history`; `?tg=` the record open in its form / view. */
export async function loadTukarGuling(
  kind: TgKind,
  url: URL,
  locals: App.Locals,
) {
  if (!locals.user) error(401);
  const memberId = await getMemberId(locals.user.username);
  const tab = tabOf(url);
  const [member, lookups, result] = await Promise.all([
    getMemberInfo(memberId),
    getTgLookups(memberId),
    listTukarGuling(memberId, kind, tab, parseTableParams(url, "", 10)),
  ]);
  const idParam = Number(url.searchParams.get("tg"));
  const selected =
    Number.isSafeInteger(idParam) && idParam > 0
      ? await getTukarGuling(memberId, kind, tab, idParam)
      : undefined;
  const lines = selected
    ? await listTukarGulingLines(memberId, kind, idParam)
    : [];
  return {
    kind,
    memberId,
    member,
    tab,
    lookups,
    result,
    tgId: selected?.id ?? null,
    selected: selected ?? null,
    lines,
  };
}

async function context(request: Request, locals: App.Locals) {
  if (!locals.user) error(401);
  const form = await request.formData();
  const str = (k: string) => String(form.get(k) ?? "").trim();
  const id = (k: string) => {
    const v = Number(str(k));
    return Number.isSafeInteger(v) && v > 0 ? v : null;
  };
  return {
    user: locals.user.username,
    memberId: await getMemberId(locals.user.username),
    str,
    id,
  };
}

const gone = (kind: TgKind) =>
  `${TG_KIND[kind].noun} tidak ditemukan atau sudah diproses.`;

type ActionArgs = { request: Request; locals: App.Locals };

export function tukarGulingActions(kind: TgKind) {
  const run = async <T>(label: string, work: () => Promise<T>) => {
    try {
      return await work();
    } catch (err) {
      console.error(`[tukar-guling-${kind} ${label}]`, err);
      return fail(500, { error: "Gagal menyimpan ke database." });
    }
  };
  return {
    /** createForm1 / editForm1. Reff and Keterangan upper case, as the old converters did. */
    save: async ({ request, locals }: ActionArgs) => {
      const c = await context(request, locals);
      const meta = TG_KIND[kind];
      const orderReff = c.str("orderReff").toUpperCase();
      if (!orderReff)
        return fail(400, { error: `${meta.reffLabel} wajib diisi.` });
      if (orderReff.length > 25)
        return fail(400, { error: `${meta.reffLabel} maksimal 25 karakter.` });
      const keterangan = (c.str("keterangan") || "-").toUpperCase();
      if (keterangan.length > 100)
        return fail(400, { error: "Keterangan maksimal 100 karakter." });
      const customerId = meta.customer ? c.str("customerId") : "";
      if (
        meta.customer &&
        (!customerId || !(await getTgCustomer(c.memberId, customerId)))
      )
        return fail(400, { error: "Customer wajib dipilih." });
      const lookups = await getTgLookups(c.memberId);
      const e: TgEdit = {
        orderReff,
        customerId,
        alamat: "",
        cp1: "",
        noHp: "",
        ekspedisiId: null,
        keterangan,
      };
      if (kind === "keluar") {
        const ekspedisiId = c.id("ekspedisiId");
        if (
          !ekspedisiId ||
          !lookups.ekspedisi.some((o) => o.value === String(ekspedisiId))
        )
          return fail(400, { error: "Ekspedisi wajib dipilih." });
        e.ekspedisiId = ekspedisiId;
        e.alamat = c.str("alamat").slice(0, 250);
        e.cp1 = c.str("cp1").slice(0, 75);
        e.noHp = c.str("noHp").slice(0, 25);
      }

      const id = c.id("id");
      if (id)
        return run("update", async () =>
          (await updateTukarGuling(c.memberId, kind, id, e, c.user))
            ? { success: true, id: String(id) }
            : fail(404, { error: gone(kind) }),
        );

      const tgl = c.str("tgl");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl) || Number.isNaN(Date.parse(tgl)))
        return fail(400, { error: "Tanggal wajib diisi." });
      const divisiId = c.str("divisiId");
      if (!lookups.divisi.some((o) => o.value === divisiId))
        return fail(400, { error: "Divisi wajib dipilih." });
      const gudangId = c.str("gudangId");
      if (!lookups.gudang.some((o) => o.value === gudangId))
        return fail(400, { error: `${meta.gudangLabel} wajib dipilih.` });
      return run("insert", async () => ({
        success: true,
        id: await insertTukarGuling(
          c.memberId,
          kind,
          { ...e, tgl, divisiId, gudangId },
          c.user,
        ),
      }));
    },
    delete: async ({ request, locals }: ActionArgs) => {
      const c = await context(request, locals);
      const id = c.id("id");
      if (!id) return fail(400, { error: "Data tidak valid." });
      return run("delete", async () =>
        (await deleteTukarGuling(c.memberId, kind, id))
          ? { success: true }
          : fail(404, { error: gone(kind) }),
      );
    },
    /** "Approved Dokumen Tukar Guling Keluar / Masuk" / "Approved Dokumen Koreksi Stok Barang". */
    proses: async ({ request, locals }: ActionArgs) => {
      const c = await context(request, locals);
      const id = c.id("id");
      if (!id) return fail(400, { error: "Data tidak valid." });
      return run("proses", async () => {
        const r = await prosesTukarGuling(c.memberId, kind, id, c.user);
        return r.ok
          ? { success: true, orderId: r.orderId }
          : fail(400, { error: r.error });
      });
    },
    /** tKSM2 / tKSP2 New: Qty (Kecil), more than 0. */
    lineAdd: async ({ request, locals }: ActionArgs) => {
      const c = await context(request, locals);
      const id = c.id("id");
      const idProduk = c.id("idProduk");
      if (!id) return fail(400, { error: "Data tidak valid." });
      if (!idProduk) return fail(400, { error: "Stok ID# wajib dipilih." });
      const qty = Number(c.str("qty3"));
      if (!Number.isFinite(qty) || qty <= 0)
        return fail(400, { error: "Qty (Kecil) tidak boleh 0 atau kurang." });
      if (!Number.isInteger(qty) || qty > 999_999_999_999)
        return fail(400, { error: "Qty (Kecil) tidak valid." });
      return run("line", async () => {
        const r = await addTukarGulingLine(
          c.memberId,
          kind,
          id,
          idProduk,
          qty,
          c.user,
        );
        return r.ok ? { success: true } : fail(400, { error: r.error });
      });
    },
    lineDelete: async ({ request, locals }: ActionArgs) => {
      const c = await context(request, locals);
      const id = c.id("id");
      const lineId = c.id("lineId");
      if (!id || !lineId) return fail(400, { error: "Data tidak valid." });
      return run("line delete", async () =>
        (await deleteTukarGulingLine(c.memberId, kind, id, lineId))
          ? { success: true }
          : fail(404, { error: "Item tidak ditemukan." }),
      );
    },
  };
}

/**
 * The form's lookup windows:
 *   ?kind=customer        the member's customers (ddw_mCustomer)
 *   ?kind=produk&tg=      products for a draft, with the stock left in its warehouse (ddw_mProduk_by_Divisi)
 */
export const tukarGulingLookup =
  (kind: TgKind): RequestHandler =>
  async ({ url, locals }) => {
    if (!locals.user) error(401);
    const memberId = await getMemberId(locals.user.username);
    const what = url.searchParams.get("kind");
    if (what === "customer" && TG_KIND[kind].customer)
      return json(await listTgCustomers(memberId));
    if (what === "produk") {
      const id = Number(url.searchParams.get("tg"));
      if (
        !Number.isSafeInteger(id) ||
        id <= 0 ||
        !(await getTukarGuling(memberId, kind, "draft", id))
      )
        error(400, `${TG_KIND[kind].noun} tidak valid.`);
      return json(await listTgProduk(memberId, kind, id));
    }
    error(400, "Lookup tidak dikenal.");
  };

/** Every record of the tab under the grid's search, filters and sort, for Export. */
export const tukarGulingExport =
  (kind: TgKind): RequestHandler =>
  async ({ url, locals }) => {
    if (!locals.user) error(401);
    const memberId = await getMemberId(locals.user.username);
    return json(
      (
        await listTukarGuling(
          memberId,
          kind,
          tabOf(url),
          parseExportParams(url),
        )
      ).rows,
    );
  };

/** The print page's data: an approved record of the kind, or 404. */
export async function loadTukarGulingCetak(
  kind: TgKind,
  idParam: string,
  locals: App.Locals,
) {
  if (!locals.user) error(401);
  const id = Number(idParam);
  if (!TG_KIND[kind].sj || !Number.isSafeInteger(id) || id <= 0)
    error(404, "Tukar guling tidak ditemukan.");
  const memberId = await getMemberId(locals.user.username);
  const tg = await getTukarGulingCetak(memberId, kind, id);
  if (!tg) error(404, "Tukar guling tidak ditemukan atau belum diproses.");
  return { tg };
}
