import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import type { Faktur, FakturLine } from '$lib/types/faktur-penjualan';

/**
 * Faktur Penjualan — see $lib/types/faktur-penjualan. The list is sp_retrieve_fakturpenjualan:
 * the member's TipeTrans '02' rows of tAR_TRANS dated in the range, joined to their Sales Order
 * (inner, as the procedure does — an invoice without one is not listed), customer, salesman and
 * the Surat Jalan's StatusKembali. The range the old page kept in aspnet_Users_Parameters
 * (TglStart / TglEnd, set by "Get Data") is read and saved there too, so both apps agree.
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');

/** The user's saved range, or undefined when it was never set. */
export async function getSavedRange(user: string): Promise<{ dari: string; sampai: string } | undefined> {
	const rows = await queryWith<{ TglStart: Date | null; TglEnd: Date | null }>(
		`SELECT TglStart, TglEnd FROM dbo.aspnet_Users_Parameters WHERE UserName = @user`,
		{ user }
	);
	const r = rows[0];
	if (!r?.TglStart || !r?.TglEnd) return undefined;
	return { dari: isoDate(r.TglStart), sampai: isoDate(r.TglEnd) };
}

/** "Get Data": keep the range for the user, as the old action did. */
export async function saveRange(user: string, dari: string, sampai: string): Promise<void> {
	await queryWith(`UPDATE dbo.aspnet_Users_Parameters SET TglStart = @dari, TglEnd = @sampai WHERE UserName = @user`, { user, dari, sampai });
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const isIsoDate = (v: string | null): v is string => !!v && ISO.test(v) && !Number.isNaN(Date.parse(v));

/**
 * `?dari=&sampai=` the range (else the one the user last saved with Get Data, else this month);
 * `?ar=` the invoice whose lines show below the grid.
 */
export async function resolveRange(url: URL, user: string) {
	const dari = url.searchParams.get('dari');
	const sampai = url.searchParams.get('sampai');
	if (isIsoDate(dari) && isIsoDate(sampai)) return dari <= sampai ? { dari, sampai } : { dari: sampai, sampai: dari };
	const saved = await getSavedRange(user);
	if (saved) return saved;
	const now = new Date();
	const y = now.getFullYear();
	const m = now.getMonth();
	const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
	return { dari: iso(new Date(y, m, 1)), sampai: iso(new Date(y, m + 1, 0)) };
}

const FROM = `FROM dbo.tAR_TRANS a
	INNER JOIN dbo.tSalesOrder1 b ON b.SalesOrderID1 = a.Link_SalesOrderID1
	LEFT JOIN dbo.mCustomer c ON c.MemberID = a.MemberID AND c.CustomerID = a.CustomerID
	LEFT JOIN dbo.mSalesman d ON d.MemberID = a.MemberID AND d.SalesmanID = b.SalesmanID
	LEFT JOIN dbo.tSJ1 e ON e.SJID1 = a.Link_SuratJalanID1
	WHERE a.MemberID = @memberId AND a.TipeTrans = '02' AND a.Tgl BETWEEN @dari AND @sampai`;

const COLUMN_MAP: SqlColumnMap = {
	buktiId: 'a.BuktiID',
	tgl: 'a.Tgl',
	buktiReff: 'a.BuktiReff',
	orderReff: 'a.OrderReff',
	tglJthTempo: 'a.TglJthTempo',
	customerId: 'a.CustomerID',
	customerName: 'c.CustomerName',
	namaSalesman: 'd.NamaSalesman',
	ppn: 'a.PPN',
	currId: 'a.CurrID',
	totalKotor: 'a.TotalKotor',
	totalPotongan: 'a.TotalPotongan',
	totalPPN: 'a.TotalPPN',
	totalNetto: 'a.TotalNetto',
	statusKembali: 'e.StatusKembali'
};
const SEARCH = ['a.BuktiID', 'a.BuktiReff', 'a.OrderReff', 'a.CustomerID', 'c.CustomerName', 'd.NamaSalesman'];

const SELECT = `a.ARID, a.BuktiID, a.OrderReff, a.BuktiReff, a.Tgl, a.TglJthTempo, a.CustomerID, c.CustomerName,
	b.SalesmanID, d.NamaSalesman, a.PPN, a.CurrID, a.TotalKotor, a.TotalPotongan, a.TotalPPN, a.TotalNetto, e.StatusKembali`;

function mapFaktur(r: Record<string, unknown>): Faktur {
	return {
		id: String(r.ARID),
		buktiId: s(r.BuktiID),
		tgl: isoDate(r.Tgl),
		buktiReff: s(r.BuktiReff),
		orderReff: s(r.OrderReff),
		tglJthTempo: isoDate(r.TglJthTempo),
		customerId: s(r.CustomerID),
		customerName: s(r.CustomerName),
		salesmanId: s(r.SalesmanID),
		namaSalesman: s(r.NamaSalesman),
		ppn: n(r.PPN),
		currId: s(r.CurrID),
		totalKotor: n(r.TotalKotor),
		totalPotongan: n(r.TotalPotongan),
		totalPPN: n(r.TotalPPN),
		totalNetto: n(r.TotalNetto),
		statusKembali: s(r.StatusKembali)
	};
}

export type FakturTotals = { totalKotor: number; totalPotongan: number; totalPPN: number; totalNetto: number };

/** tFakturSales1 grid1 (old order ARID desc), with the column sums the old grid showed over every row. */
export async function listFaktur(
	memberId: number,
	dari: string,
	sampai: string,
	params: PaginationParams
): Promise<PaginatedResult<Faktur> & { totals: FakturTotals }> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, dari, sampai, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.ARID DESC'] });

	const sum = (
		await queryWith<Record<string, unknown>>(
			`SELECT COUNT(*) AS n, SUM(ISNULL(a.TotalKotor, 0)) AS k, SUM(ISNULL(a.TotalPotongan, 0)) AS p,
			        SUM(ISNULL(a.TotalPPN, 0)) AS v, SUM(ISNULL(a.TotalNetto, 0)) AS t ${FROM}${where}`,
			bound
		)
	)[0];
	const total = n(sum?.n);
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 20));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map(mapFaktur),
		total,
		page,
		pageSize,
		totalPages,
		totals: { totalKotor: n(sum?.k), totalPotongan: n(sum?.p), totalPPN: n(sum?.v), totalNetto: n(sum?.t) }
	};
}

/** One invoice of the member (any date), or undefined. */
export async function getFaktur(memberId: number, arId: number): Promise<Faktur | undefined> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM.replace(' AND a.Tgl BETWEEN @dari AND @sampai', '')} AND a.ARID = @arId`,
		{ memberId, arId }
	);
	return rows[0] ? mapFaktur(rows[0]) : undefined;
}

/**
 * tFakturSales2 grid1 (old order ARID2 asc). The old query joined mProduk on the code alone
 * (`b.MemberID = b.MemberID`); here on the invoice's member too.
 */
export async function listFakturLines(memberId: number, arId: number): Promise<FakturLine[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT x.ARID2, x.StokID, p.NamaProduk, x.SatKecil, x.Qty, x.Hrg, x.Kotor, x.Pot, x.Netto, x.GudangID, r.NamaPrinsipal
		 FROM dbo.tAR_TRANS_Detail x
		 INNER JOIN dbo.tAR_TRANS a ON a.ARID = x.ARID
		 LEFT JOIN dbo.mProduk p ON p.MemberID = a.MemberID AND p.ProdukID = x.StokID
		 LEFT JOIN dbo.mPrinsipal r ON r.MemberID = p.MemberID AND r.PrinsipalID = p.PrinsipalID
		 WHERE a.MemberID = @memberId AND x.ARID = @arId
		 ORDER BY x.ARID2`,
		{ memberId, arId }
	);
	return rows.map((r) => ({
		id: String(r.ARID2),
		stokId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		satKecil: s(r.SatKecil),
		qty: n(r.Qty),
		hrg: n(r.Hrg),
		kotor: n(r.Kotor),
		pot: n(r.Pot),
		netto: n(r.Netto),
		gudangId: s(r.GudangID),
		namaPrinsipal: s(r.NamaPrinsipal)
	}));
}
