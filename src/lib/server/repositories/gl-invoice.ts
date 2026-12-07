import { queryWith } from '$lib/server/db';
import { MAX_EXPORT_ROWS } from '$lib/server/services/paginate';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import type { GlInvoice, GlInvoiceCetak, GlInvoiceLine, GlInvoiceTab, GlInvoiceTotals } from '$lib/types/gl-invoice';

/**
 * Invoice — see $lib/types/gl-invoice. tInvoice1 (waiting: Total Netto and Total PPN both 0) and
 * tInvoice1_Cetak (both set) over the user's member's tAR_TRANS; the customer is the member's own
 * (COT joined mCustomer on CustomerID alone, so a code shared by two members listed the invoice
 * twice).
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');

const STATE: Record<GlInvoiceTab, string> = {
	proses: `ISNULL(a.TotalNetto, 0.00) = 0.00 AND ISNULL(a.TotalPPN, 0.00) = 0.00`,
	cetak: `ISNULL(a.TotalNetto, 0.00) <> 0.00 AND ISNULL(a.TotalPPN, 0.00) <> 0.00`
};

const from = (tab: GlInvoiceTab, join = '') => `FROM dbo.tAR_TRANS a
	LEFT JOIN dbo.mCustomer e ON e.MemberID = a.MemberID AND e.CustomerID = a.CustomerID${join}
	WHERE a.MemberID = @memberId AND ${STATE[tab]}`;

const COLUMN_MAP: SqlColumnMap = {
	tgl: 'a.Tgl',
	buktiId: 'a.BuktiID',
	buktiReff: 'a.BuktiReff',
	customerName: 'e.CustomerName',
	totalKotor: 'ISNULL(a.TotalKotor, 0)',
	totalPotongan: 'ISNULL(a.TotalPotongan, 0)',
	totalOngkir: 'ISNULL(a.TotalOngkir, 0)',
	ppn: 'ISNULL(a.PPN, 0)',
	totalDpp: 'ISNULL(a.TotalDPP, 0)',
	totalPpn: 'ISNULL(a.TotalPPN, 0)',
	totalNetto: 'ISNULL(a.TotalNetto, 0)'
};
const SEARCH = ['a.BuktiID', 'a.BuktiReff', 'a.CustomerID', 'e.CustomerName'];
const SUMS = ['totalKotor', 'totalPotongan', 'totalOngkir', 'totalDpp', 'totalPpn', 'totalNetto'] as const;

const SELECT = `a.ARID, a.BuktiID, a.BuktiReff, a.Tgl, e.CustomerName, a.TotalKotor, a.TotalPotongan, a.TotalOngkir, a.PPN,
	a.TotalDPP, a.TotalPPN, a.TotalNetto`;

function mapRow(r: Record<string, unknown>): GlInvoice {
	return {
		id: String(r.ARID),
		buktiId: s(r.BuktiID),
		buktiReff: s(r.BuktiReff),
		tgl: isoDate(r.Tgl),
		customerName: s(r.CustomerName),
		totalKotor: n(r.TotalKotor),
		totalPotongan: n(r.TotalPotongan),
		totalOngkir: n(r.TotalOngkir),
		ppn: n(r.PPN),
		totalDpp: n(r.TotalDPP),
		totalPpn: n(r.TotalPPN),
		totalNetto: n(r.TotalNetto)
	};
}

/** tInvoice1 / tInvoice1_Cetak grid1 (Tgl desc). */
export async function listGlInvoice(
	memberId: number,
	tab: GlInvoiceTab,
	params: PaginationParams
): Promise<PaginatedResult<GlInvoice> & { totals: GlInvoiceTotals }> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.Tgl DESC', 'a.ARID DESC'] });
	const sum = (
		await queryWith<Record<string, unknown>>(`SELECT COUNT(*) AS n, ${SUMS.map((k) => `SUM(${COLUMN_MAP[k]}) AS ${k}`).join(', ')} ${from(tab)}${where}`, bound)
	)[0];
	const total = n(sum?.n);
	const pageSize = Math.min(MAX_EXPORT_ROWS, Math.max(1, params.pageSize || 10));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${from(tab)}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	const totals = Object.fromEntries(SUMS.map((k) => [k, n(sum?.[k])])) as GlInvoiceTotals;
	return { rows: rows.map(mapRow), total, page, pageSize, totalPages, totals };
}

/** One of the member's invoices on that tab, or undefined. */
export async function getGlInvoice(memberId: number, tab: GlInvoiceTab, arId: number): Promise<GlInvoice | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${from(tab)} AND a.ARID = @arId`, { memberId, arId });
	return rows[0] ? mapRow(rows[0]) : undefined;
}

/** tInvoice2 grid1: the invoice's items. */
export async function listGlInvoiceLines(memberId: number, arId: number): Promise<GlInvoiceLine[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT d.ARID2, d.StokID, p.NamaProduk, d.Qty, d.HrgKecil, d.Pot, d.Netto
		 FROM dbo.tAR_TRANS_Detail d
		 INNER JOIN dbo.tAR_TRANS a ON a.ARID = d.ARID
		 LEFT JOIN dbo.mProduk p ON p.IDProduk = d.IDProduk
		 WHERE a.MemberID = @memberId AND d.ARID = @arId
		 ORDER BY d.ARID2`,
		{ memberId, arId }
	);
	return rows.map((r) => ({
		id: String(r.ARID2),
		stokId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		qty: n(r.Qty),
		hrgKecil: n(r.HrgKecil),
		pot: n(r.Pot),
		netto: n(r.Netto)
	}));
}

/**
 * "Proses Invoice" (dialog_Invoice): stores Total Ongkir and the Total DPP / PPN / Netto worked out
 * from it, with dialog_Invoice's own expressions. Only while the invoice is still waiting, so a
 * second submit cannot recompute a processed one; false when it no longer is.
 */
export async function prosesGlInvoice(memberId: number, arId: number, totalOngkir: number, actor: string): Promise<boolean> {
	const rows = await queryWith<{ ARID: number }>(
		`DECLARE @o decimal(18,2) = @ongkir, @netto decimal(18,2), @dpp decimal(18,2);
		 SELECT @netto = ISNULL(a.TotalKotor, 0.00) - ISNULL(a.TotalPotongan, 0.00) + @o,
		        @dpp = ROUND((ISNULL(a.TotalKotor, 0.00) - ISNULL(a.TotalPotongan, 0.00) + @o) / (1.00 + (ISNULL(a.PPN, 0.00) / 100)), 0)
		 FROM dbo.tAR_TRANS a WHERE a.ARID = @arId;
		 UPDATE a SET TotalOngkir = @o, TotalDPP = @dpp, TotalPPN = @netto - @dpp, TotalNetto = @netto, UserEdit = @actor, DateEdit = GETDATE()
		 OUTPUT INSERTED.ARID
		 FROM dbo.tAR_TRANS a
		 WHERE a.ARID = @arId AND a.MemberID = @memberId AND ${STATE.proses}`,
		{ memberId, arId, ongkir: totalOngkir, actor }
	);
	return rows.length > 0;
}

/**
 * sp_rpt_fin_CetakInvoice for a processed invoice of the member: the header, the member's bank
 * account and each item, prices taken back to before PPN (rounded to the rupiah as the procedure
 * did).
 */
export async function getGlInvoiceCetak(memberId: number, arId: number): Promise<GlInvoiceCetak | undefined> {
	const head = (
		await queryWith<Record<string, unknown>>(
			`SELECT a.BuktiID, a.Tgl, ISNULL(a.PPN, 0) AS PPN, e.CustomerName, e.CustomerAddress,
			        ROUND(ISNULL(a.TotalKotor, 0) / (1.00 + (ISNULL(a.PPN, 0) / 100)), 0) AS TotalKotor,
			        ROUND(ISNULL(a.TotalPotongan, 0) / (1.00 + (ISNULL(a.PPN, 0) / 100)), 0) AS TotalPotongan,
			        ROUND(ISNULL(a.TotalOngkir, 0) / (1.00 + (ISNULL(a.PPN, 0) / 100)), 0) AS OngkirBlmPajak,
			        a.TotalDPP, a.TotalPPN, a.TotalNetto, dbo.uf_terbilang(a.TotalNetto) AS Terbilang,
			        m.RekeningNama, m.RekeningNo, m.Bank
			 ${from('cetak', '\n\tLEFT JOIN dbo.mMember m ON m.MemberID = a.MemberID')} AND a.ARID = @arId`,
			{ memberId, arId }
		)
	)[0];
	if (!head) return undefined;
	const lines = await queryWith<Record<string, unknown>>(
		`SELECT p.ProdukID, p.NamaProduk, d.Qty, ROUND(ISNULL(d.Hrg, 0) / (1.00 + (ISNULL(a.PPN, 0) / 100)), 0) AS Hrg
		 FROM dbo.tAR_TRANS_Detail d
		 INNER JOIN dbo.tAR_TRANS a ON a.ARID = d.ARID
		 LEFT JOIN dbo.mProduk p ON p.IDProduk = d.IDProduk
		 WHERE a.MemberID = @memberId AND d.ARID = @arId
		 ORDER BY d.ARID2`,
		{ memberId, arId }
	);
	return {
		buktiId: s(head.BuktiID),
		tgl: isoDate(head.Tgl),
		customerName: s(head.CustomerName),
		customerAddress: s(head.CustomerAddress),
		ppn: n(head.PPN),
		totalKotor: Math.round(n(head.TotalKotor)),
		totalPotongan: Math.round(n(head.TotalPotongan)),
		ongkir: Math.round(n(head.OngkirBlmPajak)),
		totalDpp: n(head.TotalDPP),
		totalPpn: n(head.TotalPPN),
		totalNetto: n(head.TotalNetto),
		terbilang: s(head.Terbilang),
		rekeningNama: s(head.RekeningNama),
		rekeningNo: s(head.RekeningNo),
		bank: s(head.Bank),
		lines: lines.map((r) => ({ produkId: s(r.ProdukID), namaProduk: s(r.NamaProduk), qty: n(r.Qty), hrg: Math.round(n(r.Hrg)) }))
	};
}
