import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import type { Ekspedisi, SjLine, SjTab, SjTotals, SuratJalan } from '$lib/types/surat-jalan';

/**
 * Surat Jalan — see $lib/types/surat-jalan. Each tab is the old retrieve procedure's query, with
 * the range bound as dates. Joins to mEkspedisi and mGudang carry the member too, where the old
 * queries matched on the code alone.
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');

const SCOPE: Record<SjTab, string> = {
	sj: `LEFT(a.OrderID, 2) = 'SJ' AND CONVERT(date, a.Tgl) BETWEEN @dari AND @sampai`,
	full: `ISNULL(a.StatusKembali, '') = 'F' AND CONVERT(date, a.DateDelete) BETWEEN @dari AND @sampai`,
	batal: `ISNULL(a.StatusKembali, '') = 'B' AND CONVERT(date, a.DateDelete) BETWEEN @dari AND @sampai`,
	sebagian: `ISNULL(a.StatusKembali, '') = 'S' AND CONVERT(date, a.DateDelete) BETWEEN @dari AND @sampai`
};
/** sp_retrieve_sj1 orders by OrderID desc; the status procedures by OrderReff, SJID1. */
const DEFAULT_ORDER: Record<SjTab, string[]> = {
	sj: ['a.OrderID DESC', 'a.SJID1 DESC'],
	full: ['a.OrderReff ASC', 'a.SJID1 ASC'],
	batal: ['a.OrderReff ASC', 'a.SJID1 ASC'],
	sebagian: ['a.OrderReff ASC', 'a.SJID1 ASC']
};

/** The status tabs count a return's quantity negative. */
const SIGN = `(CASE WHEN LEFT(a.OrderID, 2) = 'SJ' THEN 1 ELSE -1 END)`;

const FROM = `FROM dbo.tSJ1 a
	INNER JOIN dbo.mCustomer b ON b.MemberID = a.MemberID AND b.CustomerID = a.CustomerID
	LEFT JOIN dbo.mSalesman c ON c.MemberID = a.MemberID AND c.SalesmanID = a.SalesmanID
	OUTER APPLY (SELECT COUNT(*) AS TotalItem, SUM(ISNULL(x.Qty, 0)) AS TotalQty FROM dbo.tSJ2 x WHERE x.SJID1 = a.SJID1) d
	LEFT JOIN dbo.mEkspedisi e ON e.EkspedisiID = a.EkspedisiID
	WHERE a.MemberID = @memberId`;

const qtyExpr = (tab: SjTab) => (tab === 'sj' ? 'ISNULL(d.TotalQty, 0)' : `ISNULL(d.TotalQty, 0) * ${SIGN}`);

const columnMap = (tab: SjTab): SqlColumnMap => ({
	orderId: 'a.OrderID',
	tgl: 'a.Tgl',
	orderReff: 'a.OrderReff',
	customerName: 'b.CustomerName',
	namaSalesman: 'c.NamaSalesman',
	keterangan: 'a.Keterangan',
	namaEkspedisi: 'e.NamaEkspedisi',
	totalItem: 'ISNULL(d.TotalItem, 0)',
	totalQty: qtyExpr(tab),
	statusDokumen: `(CASE WHEN LEFT(a.OrderID, 2) = 'SJ' THEN 'SJ' ELSE 'RT' END)`,
	statusByPass: 'ISNULL(a.StatusByPass, 0)'
});
const SEARCH = ['a.OrderID', 'a.OrderReff', 'a.CustomerID', 'b.CustomerName', 'c.NamaSalesman', 'a.Keterangan', 'e.NamaEkspedisi'];

const select = (tab: SjTab) => `a.SJID1, a.OrderID, a.Tgl, a.OrderReff, a.CustomerID, b.CustomerName, c.NamaSalesman, a.Keterangan,
	a.EkspedisiID, e.NamaEkspedisi, a.Alamat, a.CP1, a.NoHP, a.StatusByPass,
	(CASE WHEN LEFT(a.OrderID, 2) = 'SJ' THEN 'SJ' ELSE 'RT' END) AS StatusDokumen,
	ISNULL(d.TotalItem, 0) AS TotalItem, ${qtyExpr(tab)} AS TotalQty`;

function mapSj(r: Record<string, unknown>): SuratJalan {
	return {
		id: String(r.SJID1),
		orderId: s(r.OrderID),
		tgl: isoDate(r.Tgl),
		orderReff: s(r.OrderReff),
		customerId: s(r.CustomerID),
		customerName: s(r.CustomerName),
		namaSalesman: s(r.NamaSalesman),
		keterangan: s(r.Keterangan),
		ekspedisiId: r.EkspedisiID == null ? '' : String(r.EkspedisiID),
		namaEkspedisi: s(r.NamaEkspedisi),
		alamat: s(r.Alamat),
		cp1: s(r.CP1),
		noHp: s(r.NoHP),
		statusDokumen: s(r.StatusDokumen),
		totalItem: n(r.TotalItem),
		totalQty: n(r.TotalQty),
		statusByPass: n(r.StatusByPass) !== 0
	};
}

export async function listSuratJalan(
	memberId: number,
	tab: SjTab,
	dari: string,
	sampai: string,
	params: PaginationParams
): Promise<PaginatedResult<SuratJalan> & { totals: SjTotals }> {
	const map = columnMap(tab);
	const filter = buildFilterSql(params.filters, map);
	const clauses = [SCOPE[tab], ...filter.clauses];
	const bound: Record<string, unknown> = { memberId, dari, sampai, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: DEFAULT_ORDER[tab] });
	const sum = (
		await queryWith<Record<string, unknown>>(
			`SELECT COUNT(*) AS n, SUM(ISNULL(d.TotalItem, 0)) AS i, SUM(${qtyExpr(tab)}) AS q ${FROM}${where}`,
			bound
		)
	)[0];
	const total = n(sum?.n);
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 10));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${select(tab)} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapSj), total, page, pageSize, totalPages, totals: { totalItem: n(sum?.i), totalQty: n(sum?.q) } };
}

/** One delivery note of the member, whatever its date or status. */
export async function getSuratJalan(memberId: number, sjId: number): Promise<SuratJalan | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${select('sj')} ${FROM} AND a.SJID1 = @sjId`, { memberId, sjId });
	return rows[0] ? mapSj(rows[0]) : undefined;
}

/** tSJ2 grid1 (old order SJID2 asc). */
export async function listSjLines(memberId: number, sjId: number): Promise<SjLine[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT x.SJID2, x.StokID, p.NamaProduk, r.NamaPrinsipal, g.NamaGudang, x.Qty
		 FROM dbo.tSJ2 x
		 INNER JOIN dbo.tSJ1 a ON a.SJID1 = x.SJID1
		 INNER JOIN dbo.mProduk p ON p.IDProduk = x.IDProduk
		 LEFT JOIN dbo.mPrinsipal r ON r.MemberID = p.MemberID AND r.PrinsipalID = p.PrinsipalID
		 LEFT JOIN dbo.mGudang g ON g.MemberID = a.MemberID AND g.GudangID = x.GudangID
		 WHERE a.MemberID = @memberId AND x.SJID1 = @sjId
		 ORDER BY x.SJID2`,
		{ memberId, sjId }
	);
	return rows.map((r) => ({
		id: String(r.SJID2),
		stokId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		namaPrinsipal: s(r.NamaPrinsipal),
		namaGudang: s(r.NamaGudang),
		qty: n(r.Qty)
	}));
}

/** ddw_mEkspedisi: the member's active couriers. */
export async function listEkspedisi(memberId: number): Promise<Ekspedisi[]> {
	const rows = await queryWith<{ EkspedisiID: number; NamaEkspedisi: string | null }>(
		`SELECT EkspedisiID, NamaEkspedisi FROM dbo.mEkspedisi WHERE StatusAktif = 1 AND MemberID = @memberId ORDER BY NamaEkspedisi`,
		{ memberId }
	);
	return rows.map((r) => ({ id: String(r.EkspedisiID), nama: s(r.NamaEkspedisi) }));
}

export async function ekspedisiExists(memberId: number, ekspedisiId: number): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(
		`SELECT COUNT(*) AS n FROM dbo.mEkspedisi WHERE StatusAktif = 1 AND MemberID = @memberId AND EkspedisiID = @ekspedisiId`,
		{ memberId, ekspedisiId }
	);
	return n(rows[0]?.n) > 0;
}

export interface SjEdit {
	ekspedisiId: number;
	keterangan: string;
	alamat: string;
	cp1: string;
	noHp: string;
}

/** tSJ1 editForm1 "Edit Keterangan": the update rule, limited to the member's SJ rows. */
export async function updateSuratJalan(memberId: number, sjId: number, e: SjEdit, actor: string): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(
		`UPDATE dbo.tSJ1
		 SET Keterangan = @keterangan, EkspedisiID = @ekspedisiId, UserEdit = @actor, DateEdit = GETDATE(),
		     Alamat = @alamat, CP1 = @cp1, NoHP = @noHp
		 WHERE SJID1 = @sjId AND MemberID = @memberId AND LEFT(OrderID, 2) = 'SJ';
		 SELECT @@ROWCOUNT AS n;`,
		{ memberId, sjId, actor, ...e }
	);
	return n(rows[0]?.n) > 0;
}

export interface SjCetak {
	orderId: string;
	customerName: string;
	alamat: string;
	cp1: string;
	noHp: string;
	keterangan: string;
	namaEkspedisi: string;
	lines: { produkId: string; namaProduk: string; qty: number }[];
}

/** sp_rpt_inv_CetakSJ for one delivery note of the member (items in SJID2 order). */
export async function getSjCetak(memberId: number, sjId: number): Promise<SjCetak | undefined> {
	const head = await getSuratJalan(memberId, sjId);
	if (!head) return undefined;
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT f.ProdukID, f.NamaProduk, e.Qty
		 FROM dbo.tSJ2 e LEFT JOIN dbo.mProduk f ON f.IDProduk = e.IDProduk
		 WHERE e.SJID1 = @sjId ORDER BY e.SJID2`,
		{ sjId }
	);
	return {
		orderId: head.orderId,
		customerName: head.customerName,
		alamat: head.alamat,
		cp1: head.cp1,
		noHp: head.noHp,
		keterangan: head.keterangan,
		namaEkspedisi: head.namaEkspedisi,
		lines: rows.map((r) => ({ produkId: s(r.ProdukID), namaProduk: s(r.NamaProduk), qty: n(r.Qty) }))
	};
}
