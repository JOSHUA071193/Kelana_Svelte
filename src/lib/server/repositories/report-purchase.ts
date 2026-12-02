import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import type { DaftarPoItem, DaftarPoPrint, DaftarPoQty, DaftarPoRow } from '$lib/types/report-purchase';

/**
 * Daftar Purchase Order — see $lib/types/report-purchase. The list is sp_retrieve_daftar_po: the
 * member's tPurchaseOrder1 rows with StatusProses 1 dated in the saved month, with the prinsipal,
 * the Pra PO's JenisTransaksi and its customer. Every join is also matched on MemberID (the
 * procedure left that to the Cabang filter).
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => Number(v ?? 0) || 0;
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);

/* ---- Periode (aspnet_Users_Parameters.Periode, dialog_periode) ------------------------------ */

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isMonth = (v: string | null): v is string => !!v && MONTH.test(v);

/** `?periode=yyyy-mm`, else the month the user last picked, else this month. */
export async function resolvePeriode(url: URL, user: string): Promise<string> {
	const asked = url.searchParams.get('periode');
	if (isMonth(asked)) return asked;
	const rows = await queryWith<{ Periode: Date | null }>(`SELECT Periode FROM dbo.aspnet_Users_Parameters WHERE UserName = @user`, { user });
	const saved = isoDate(rows[0]?.Periode).slice(0, 7);
	if (saved) return saved;
	const now = new Date();
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** "Pilih Periode": keep the month for the user, as the old action did (first of the month). */
export async function savePeriode(user: string, periode: string): Promise<void> {
	await queryWith(`UPDATE dbo.aspnet_Users_Parameters SET Periode = @periode WHERE UserName = @user`, { user, periode: `${periode}-01` });
}

/* ---- Daftar P.O (ReportPUR2) ---------------------------------------------------------------- */

const STATUS_PO = `CASE WHEN a.StatusSelesai = 1 AND a.UserDelete IS NULL THEN 'Full Closing'
	WHEN a.StatusSelesai = 1 AND a.UserDelete IS NOT NULL THEN 'Force Closing' ELSE 'Open' END`;

const FROM = `FROM dbo.tPurchaseOrder1 a
	LEFT JOIN dbo.mPrinsipal b WITH (NOLOCK) ON b.MemberID = a.MemberID AND b.PrinsipalID = a.PrinsipalID
	LEFT JOIN dbo.tPraPurchaseOrder1 c WITH (NOLOCK) ON c.MemberID = a.MemberID AND c.PraPOID1 = a.Link_PraPOID1
	LEFT JOIN dbo.mCustomer d WITH (NOLOCK) ON d.MemberID = c.MemberID AND d.CustomerID = c.CustomerID
	WHERE a.MemberID = @memberId AND a.StatusProses = 1 AND a.Tgl >= @awal AND a.Tgl < DATEADD(month, 1, @awal)`;

const SELECT = `a.PurchaseOrderID1, a.Tgl, a.OrderID, c.JenisTransaksi, b.NamaPrinsipal, d.CustomerName, a.StatusSelesai, ${STATUS_PO} AS StatusPO`;

const COLUMN_MAP: SqlColumnMap = {
	tgl: 'a.Tgl',
	orderId: 'a.OrderID',
	jenisTransaksi: 'c.JenisTransaksi',
	namaPrinsipal: 'b.NamaPrinsipal',
	customerName: 'd.CustomerName',
	statusSelesai: 'a.StatusSelesai',
	statusPo: STATUS_PO
};
const SEARCH = ['a.OrderID', 'c.JenisTransaksi', 'b.NamaPrinsipal', 'd.CustomerName'];

function mapRow(r: Record<string, unknown>): DaftarPoRow {
	return {
		id: String(r.PurchaseOrderID1),
		tgl: isoDate(r.Tgl),
		orderId: s(r.OrderID),
		jenisTransaksi: s(r.JenisTransaksi),
		namaPrinsipal: s(r.NamaPrinsipal),
		customerName: s(r.CustomerName),
		statusSelesai: r.StatusSelesai === true || r.StatusSelesai === 1,
		statusPo: s(r.StatusPO)
	};
}

/** The grid: the month's POs under search, filters and sort; newest first, as the procedure. */
export async function listDaftarPo(memberId: number, periode: string, params: PaginationParams): Promise<PaginatedResult<DaftarPoRow>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, awal: `${periode}-01`, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = params.sortBy
		? buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.PurchaseOrderID1'] })
		: 'a.Tgl DESC, a.PurchaseOrderID1 DESC';

	const total = n((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n);
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 10));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapRow), total, page, pageSize, totalPages };
}

/** One PO of the member (any month), for the item list under the grid. */
export async function getDaftarPo(memberId: number, id: number): Promise<DaftarPoRow | null> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM.replace(/WHERE[\s\S]*$/, 'WHERE a.MemberID = @memberId AND a.PurchaseOrderID1 = @id')}`,
		{ memberId, id }
	);
	return rows[0] ? mapRow(rows[0]) : null;
}

/* ---- Barang (ReportPUR3) -------------------------------------------------------------------- */

/** A PO's lines with the quantity received on Penerimaan (tStok2 linked to the line). */
const ITEMS = `SELECT a.PurchaseOrderID1, a.PurchaseOrderID2, a.StokID, c.NamaProduk,
		ISNULL(a.Qty, 0) AS xQtyPO, ISNULL(r.q, 0) AS xQtyTerima, ISNULL(a.Qty, 0) - ISNULL(r.q, 0) AS xQtySisa
	FROM dbo.tPurchaseOrder2 a
	INNER JOIN dbo.mProduk c WITH (NOLOCK) ON c.IDProduk = a.IDProduk
	OUTER APPLY (
		SELECT SUM(b1.Qty) AS q FROM dbo.tStok2 b1 INNER JOIN dbo.tStok1 b2 ON b1.StokID1 = b2.StokID1
		WHERE b1.Link_PurchaseOrderID2 = a.PurchaseOrderID2
	) r`;

function mapItem(r: Record<string, unknown>): DaftarPoItem {
	return {
		id: String(r.PurchaseOrderID2),
		stokId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		qtyPo: n(r.xQtyPO),
		qtyTerima: n(r.xQtyTerima),
		qtySisa: n(r.xQtySisa)
	};
}

export const sumQty = (items: DaftarPoItem[]): DaftarPoQty =>
	items.reduce((t, i) => ({ qtyPo: t.qtyPo + i.qtyPo, qtyTerima: t.qtyTerima + i.qtyTerima, qtySisa: t.qtySisa + i.qtySisa }), {
		qtyPo: 0,
		qtyTerima: 0,
		qtySisa: 0
	});

export async function listDaftarPoItems(memberId: number, id: number): Promise<DaftarPoItem[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`${ITEMS} WHERE a.MemberID = @memberId AND a.PurchaseOrderID1 = @id ORDER BY a.PurchaseOrderID2`,
		{ memberId, id }
	);
	return rows.map(mapItem);
}

/* ---- Print Laporan (rpt_pur_cetak_PO2.mrt / sp_rpt_pur_cetak_PO2) --------------------------- */

/** Every PO of the month with its lines, in the grid's order. */
export async function getDaftarPoReport(memberId: number, periode: string): Promise<DaftarPoPrint[]> {
	const bound = { memberId, awal: `${periode}-01` };
	const [heads, lines] = await Promise.all([
		queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} ORDER BY a.Tgl DESC, a.PurchaseOrderID1 DESC`, bound),
		queryWith<Record<string, unknown>>(
			`${ITEMS} WHERE a.MemberID = @memberId AND a.PurchaseOrderID1 IN (SELECT a.PurchaseOrderID1 ${FROM}) ORDER BY a.PurchaseOrderID2`,
			bound
		)
	]);
	const byPo = new Map<string, DaftarPoItem[]>();
	for (const r of lines) {
		const key = String(r.PurchaseOrderID1);
		const list = byPo.get(key) ?? [];
		list.push(mapItem(r));
		byPo.set(key, list);
	}
	return heads.map((h) => {
		const po = mapRow(h);
		const items = byPo.get(po.id) ?? [];
		return { ...po, items, totals: sumQty(items) };
	});
}
