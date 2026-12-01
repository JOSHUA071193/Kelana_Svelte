import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { TIPE, type KwCetak, type KwCustomer, type KwLine, type KwPiutang, type KwTab, type Kwitansi } from '$lib/types/kwitansi';

/**
 * Kwitansi Penjualan — see $lib/types/kwitansi. The old page wrote MemberID 1 into every row and
 * joined mCustomer on the code alone; here every statement is scoped to the user's member.
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const num = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });

/* --------------------------------------------------------------------------------------------- */
/* Lookups                                                                                       */
/* --------------------------------------------------------------------------------------------- */

/** ddw_mCustomer: the member's active customers. */
export async function listKwCustomers(memberId: number): Promise<KwCustomer[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT CustomerID, CustomerName, CustomerAddress FROM dbo.mCustomer
		 WHERE MemberID = @memberId AND StatusAktif = 1 ORDER BY CustomerName, CustomerID`,
		{ memberId }
	);
	return rows.map((r) => ({ customerId: s(r.CustomerID), customerName: s(r.CustomerName), customerAddress: s(r.CustomerAddress) }));
}

const mapPiutang = (r: Record<string, unknown>): KwPiutang => ({
	arId: String(r.ARID),
	buktiId: s(r.BuktiID),
	tgl: isoDate(r.Tgl),
	orderReff: s(r.OrderReff),
	buktiReff: s(r.BuktiReff),
	salesOrderId1: r.Link_SalesOrderID1 == null ? '' : String(r.Link_SalesOrderID1),
	total: num(n(r.TotalNetto)),
	nilai: String(n(r.TotalNetto))
});

/** dropdown_kwitansi_uangmuka: the customer's down payments (tAR_TRANS TipeTrans 01), newest first. */
export async function listUangMuka(memberId: number, customerId: string): Promise<KwPiutang[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ARID, BuktiID, Tgl, OrderReff, BuktiReff, TotalNetto, Link_SalesOrderID1 FROM dbo.tAR_TRANS
		 WHERE MemberID = @memberId AND TipeTrans = '01' AND CustomerID = @customerId ORDER BY Tgl DESC, ARID DESC`,
		{ memberId, customerId }
	);
	return rows.map(mapPiutang);
}

/** sp_kwitansi_daftar: the customer's invoices (TipeTrans 02) not on any receipt yet. */
export async function listTagihan(memberId: number, customerId: string): Promise<KwPiutang[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.ARID, a.BuktiID, a.Tgl, a.OrderReff, a.BuktiReff, a.TotalNetto, a.Link_SalesOrderID1 FROM dbo.tAR_TRANS a
		 WHERE a.MemberID = @memberId AND a.TipeTrans = '02' AND a.CustomerID = @customerId
		   AND NOT EXISTS (SELECT 1 FROM dbo.tKwitansi2 b WHERE b.ARID = a.ARID)
		 ORDER BY a.Tgl, a.ARID`,
		{ memberId, customerId }
	);
	return rows.map(mapPiutang);
}

/* --------------------------------------------------------------------------------------------- */
/* Receipts                                                                                      */
/* --------------------------------------------------------------------------------------------- */

const SCOPE: Record<KwTab, string> = {
	'uang-muka': `a.StatusProses = 0 AND a.TipeKwitansi = '${TIPE['uang-muka']}'`,
	tagihan: `a.StatusProses = 0 AND a.TipeKwitansi = '${TIPE.tagihan}'`,
	cetak: `a.StatusProses = 1`
};

/** The Tagihan tab shows the sum of its invoices; the stored TotalNetto is only set by Proses. */
const FROM = `FROM dbo.tKwitansi1 a
	LEFT JOIN dbo.mCustomer b ON b.MemberID = a.MemberID AND b.CustomerID = a.CustomerID
	LEFT JOIN dbo.tAR_TRANS c ON c.ARID = a.ARID AND a.ARID <> 0
	OUTER APPLY (SELECT SUM(ISNULL(x.TotalNetto, 0)) AS Total FROM dbo.tKwitansi2 x WHERE x.KWID = a.KWID) d
	WHERE a.MemberID = @memberId`;

const TOTAL = `CASE WHEN a.StatusProses = 0 AND a.TipeKwitansi = '${TIPE.tagihan}' THEN ISNULL(d.Total, 0) ELSE ISNULL(a.TotalNetto, 0) END`;

const COLUMN_MAP: SqlColumnMap = {
	buktiId: 'a.BuktiID',
	tgl: 'a.Tgl',
	tipeKwitansi: 'a.TipeKwitansi',
	customerId: 'a.CustomerID',
	customerName: 'b.CustomerName',
	namaPenerima: 'a.NamaPenerima',
	fakturId: 'c.BuktiID',
	totalNetto: TOTAL,
	keterangan: 'a.Keterangan'
};
const SEARCH = ['a.BuktiID', 'a.CustomerID', 'b.CustomerName', 'a.NamaPenerima', 'c.BuktiID', 'a.Keterangan'];

const SELECT = `a.KWID, a.BuktiID, a.Tgl, a.TipeKwitansi, a.CustomerID, b.CustomerName, a.NamaPenerima, a.Keterangan,
	a.ARID, c.BuktiID AS FakturID, a.SalesOrderID1, ${TOTAL} AS TotalNetto`;

function mapKw(r: Record<string, unknown>): Kwitansi {
	return {
		id: String(r.KWID),
		buktiId: s(r.BuktiID),
		tgl: isoDate(r.Tgl),
		tipeKwitansi: s(r.TipeKwitansi),
		customerId: s(r.CustomerID),
		customerName: s(r.CustomerName),
		namaPenerima: s(r.NamaPenerima),
		keterangan: s(r.Keterangan),
		arId: n(r.ARID) > 0 ? String(r.ARID) : '',
		fakturId: s(r.FakturID),
		salesOrderId1: n(r.SalesOrderID1) > 0 ? String(r.SalesOrderID1) : '',
		totalNetto: n(r.TotalNetto)
	};
}

/** tKwitansi1 / tKwitansi1_Tagihan / tKwitansi1_History grid1 (Cetak: old order BuktiID desc). */
export async function listKwitansi(memberId: number, tab: KwTab, params: PaginationParams): Promise<PaginatedResult<Kwitansi> & { sum: number }> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [SCOPE[tab], ...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({
		map: COLUMN_MAP,
		sortBy: params.sortBy,
		sortDir: params.sortDir,
		tieBreakers: tab === 'cetak' ? ['a.BuktiID DESC', 'a.KWID DESC'] : ['a.KWID DESC']
	});
	const head = (await queryWith<Record<string, unknown>>(`SELECT COUNT(*) AS n, SUM(${TOTAL}) AS t ${FROM}${where}`, bound))[0];
	const total = n(head?.n);
	const pageSize = Math.min(500, Math.max(1, params.pageSize || 10));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapKw), total, page, pageSize, totalPages, sum: n(head?.t) };
}

/** One receipt as the tab shows it, or undefined when it is not on that tab. */
export async function getKwitansi(memberId: number, tab: KwTab, kwId: number): Promise<Kwitansi | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} AND ${SCOPE[tab]} AND a.KWID = @kwId`, { memberId, kwId });
	return rows[0] ? mapKw(rows[0]) : undefined;
}

/** tKwitansi2 / tKwitansi2_History grid1. */
export async function listKwLines(memberId: number, kwId: number): Promise<KwLine[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT x.KWID2, x.ARID, c.BuktiID, c.Tgl, x.TotalNetto
		 FROM dbo.tKwitansi2 x
		 INNER JOIN dbo.tKwitansi1 a ON a.KWID = x.KWID
		 LEFT JOIN dbo.tAR_TRANS c ON c.ARID = x.ARID
		 WHERE a.MemberID = @memberId AND x.KWID = @kwId
		 ORDER BY x.KWID2`,
		{ memberId, kwId }
	);
	return rows.map((r) => ({ id: String(r.KWID2), arId: String(r.ARID), buktiId: s(r.BuktiID), tgl: isoDate(r.Tgl), totalNetto: n(r.TotalNetto) }));
}

export interface KwHeader {
	customerId: string;
	namaPenerima: string;
	tgl: string;
	keterangan: string;
	/** Uang Muka only: the down payment, already checked to be the customer's. */
	uangMuka?: { arId: number; salesOrderId1: number; totalNetto: number };
}

/** The down payment of the customer, or undefined. */
export async function getUangMuka(memberId: number, customerId: string, arId: number): Promise<KwPiutang | undefined> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ARID, BuktiID, Tgl, OrderReff, BuktiReff, TotalNetto, Link_SalesOrderID1 FROM dbo.tAR_TRANS
		 WHERE MemberID = @memberId AND TipeTrans = '01' AND CustomerID = @customerId AND ARID = @arId`,
		{ memberId, customerId, arId }
	);
	return rows[0] ? mapPiutang(rows[0]) : undefined;
}

export async function customerOfMember(memberId: number, customerId: string): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.mCustomer WHERE MemberID = @memberId AND CustomerID = @customerId`, {
		memberId,
		customerId
	});
	return n(rows[0]?.n) > 0;
}

/** New — the old `New` defaults: BuktiID empty until Proses, StatusProses 0. */
export async function insertKwitansi(memberId: number, tab: Exclude<KwTab, 'cetak'>, h: KwHeader, actor: string): Promise<string> {
	const rows = await queryWith<{ id: number }>(
		`DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.tKwitansi1 (MemberID, BuktiID, CustomerID, NamaPenerima, Tgl, TotalNetto, Keterangan, TipeKwitansi, ARID, SalesOrderID1,
		                             UserCreate, DateCreate, StatusProses)
		 OUTPUT INSERTED.KWID INTO @out
		 VALUES (@memberId, NULL, @customerId, @namaPenerima, @tgl, @totalNetto, @keterangan, @tipe, @arId, @soId, @actor, GETDATE(), 0);
		 SELECT id FROM @out;`,
		{
			memberId,
			actor,
			tipe: TIPE[tab],
			customerId: h.customerId,
			namaPenerima: h.namaPenerima,
			tgl: h.tgl,
			keterangan: h.keterangan,
			arId: h.uangMuka?.arId ?? 0,
			soId: h.uangMuka?.salesOrderId1 ?? 0,
			totalNetto: h.uangMuka?.totalNetto ?? 0
		}
	);
	return String(rows[0].id);
}

/**
 * Edit a draft. The old edit forms kept the customer (static); a Tagihan whose customer changed
 * would cover invoices of someone else, so the customer stays as it is on both tabs.
 */
export async function updateKwitansi(memberId: number, tab: Exclude<KwTab, 'cetak'>, kwId: number, h: Omit<KwHeader, 'customerId'>, actor: string): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`UPDATE a SET NamaPenerima = @namaPenerima, Tgl = @tgl, Keterangan = @keterangan, UserCreate = @actor, DateCreate = GETDATE()
		 ${h.uangMuka ? ', ARID = @arId, SalesOrderID1 = @soId, TotalNetto = @totalNetto' : ''}
		 FROM dbo.tKwitansi1 a WHERE a.MemberID = @memberId AND a.KWID = @kwId AND ${SCOPE[tab]};
		 SELECT @@ROWCOUNT AS affected;`,
		{
			memberId,
			kwId,
			actor,
			namaPenerima: h.namaPenerima,
			tgl: h.tgl,
			keterangan: h.keterangan,
			arId: h.uangMuka?.arId ?? 0,
			soId: h.uangMuka?.salesOrderId1 ?? 0,
			totalNetto: h.uangMuka?.totalNetto ?? 0
		}
	);
	return n(rows[0]?.affected) > 0;
}

/** Delete a draft with its invoices (the foreign key has no cascade). */
export async function deleteKwitansi(memberId: number, tab: Exclude<KwTab, 'cetak'>, kwId: number): Promise<boolean> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('kwId', sql.BigInt, kwId);
		const own = await req().query(`SELECT 1 AS ok FROM dbo.tKwitansi1 a WITH (UPDLOCK) WHERE a.MemberID = @memberId AND a.KWID = @kwId AND ${SCOPE[tab]}`);
		if (own.recordset.length === 0) return false;
		await req().query(`DELETE FROM dbo.tKwitansi2 WHERE KWID = @kwId`);
		const r = await req().query(`DELETE FROM dbo.tKwitansi1 WHERE MemberID = @memberId AND KWID = @kwId`);
		return (r.rowsAffected[0] ?? 0) > 0;
	});
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/**
 * "Proses" — sp_kwitansi_proses: a Tagihan needs invoices worth more than 0 and takes their sum
 * as its total; an Uang Muka gets its down payment as its one line. Numbered
 * nnn/<InitialMember>/KWT/<roman month>/<yyyy> of its date, counting on from the highest number
 * with that ending (under a lock, so two receipts never share one); then StatusProses 1.
 */
export async function prosesKwitansi(
	memberId: number,
	tab: Exclude<KwTab, 'cetak'>,
	kwId: number,
	actor: string
): Promise<{ ok: true; buktiId: string } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('kwId', sql.BigInt, kwId).input('actor', sql.VarChar(50), actor);
		const head = (
			await req().query(
				`SELECT a.Tgl, a.TipeKwitansi, a.ARID, a.TotalNetto, m.InitialMember,
				        (SELECT SUM(ISNULL(x.TotalNetto, 0)) FROM dbo.tKwitansi2 x WHERE x.KWID = a.KWID) AS Lines
				 FROM dbo.tKwitansi1 a WITH (UPDLOCK)
				 LEFT JOIN dbo.mMember m ON m.MemberID = a.MemberID
				 WHERE a.MemberID = @memberId AND a.KWID = @kwId AND ${SCOPE[tab]}`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!head) return { ok: false, error: 'Kwitansi tidak ditemukan atau sudah diproses.' };
		const tagihan = tab === 'tagihan';
		const total = tagihan ? n(head.Lines) : n(head.TotalNetto);
		if (tagihan && total <= 0) return { ok: false, error: 'Tidak ada data yang di proses! Harap periksa kembali.' };
		if (!tagihan && n(head.ARID) <= 0) return { ok: false, error: 'Uang Muka belum dipilih.' };
		const initial = s(head.InitialMember);
		if (!initial) return { ok: false, error: 'Initial Member belum diisi, nomor kwitansi tidak bisa dibuat.' };
		const tgl = head.Tgl instanceof Date ? head.Tgl : new Date();
		const key = `/${initial}/KWT/${ROMAN[tgl.getUTCMonth()]}/${tgl.getUTCFullYear()}`;
		const last = (
			await req()
				.input('key', sql.VarChar(30), key)
				.query(
					`SELECT MAX(TRY_CAST(LEFT(BuktiID, 3) AS int)) AS last FROM dbo.tKwitansi1 WITH (UPDLOCK, HOLDLOCK)
					 WHERE RIGHT(BuktiID, LEN(@key)) = @key`
				)
		).recordset[0]?.last as number | null;
		const buktiId = String((last ?? 0) + 1).padStart(3, '0') + key;
		const r = await req()
			.input('buktiId', sql.VarChar(50), buktiId)
			.input('total', sql.Decimal(18, 2), total)
			.query(
				`UPDATE dbo.tKwitansi1 SET BuktiID = @buktiId, StatusProses = 1, ${tagihan ? 'TotalNetto = @total,' : ''} UserProses = @actor, DateProses = GETDATE()
				 WHERE MemberID = @memberId AND KWID = @kwId AND StatusProses = 0`
			);
		if ((r.rowsAffected[0] ?? 0) !== 1) throw new Error('kwitansi proses: header not updated');
		if (!tagihan) {
			await req()
				.input('arId', sql.BigInt, n(head.ARID))
				.input('total', sql.Decimal(18, 2), total)
				.query(`INSERT INTO dbo.tKwitansi2 (KWID, MemberID, ARID, TotalNetto, UserCreate, DateCreate) VALUES (@kwId, @memberId, @arId, @total, @actor, GETDATE())`);
		}
		return { ok: true, buktiId };
	});
}

/* --------------------------------------------------------------------------------------------- */
/* Tagihan lines                                                                                 */
/* --------------------------------------------------------------------------------------------- */

/**
 * Add an invoice to a Tagihan draft (tKwitansi2 createForm1): one of the customer's invoices not
 * on a receipt yet; the amount defaults to the invoice's netto and may be lowered (a part payment).
 */
export async function addKwLine(
	memberId: number,
	kwId: number,
	arId: number,
	totalNetto: number | null,
	actor: string
): Promise<{ ok: true } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () =>
			new sql.Request(tx).input('memberId', sql.Int, memberId).input('kwId', sql.BigInt, kwId).input('arId', sql.BigInt, arId).input('actor', sql.VarChar(50), actor);
		const inv = (
			await req().query(
				`SELECT t.TotalNetto FROM dbo.tKwitansi1 a WITH (UPDLOCK)
				 INNER JOIN dbo.tAR_TRANS t ON t.MemberID = a.MemberID AND t.CustomerID = a.CustomerID AND t.TipeTrans = '02' AND t.ARID = @arId
				 WHERE a.MemberID = @memberId AND a.KWID = @kwId AND ${SCOPE.tagihan}
				   AND NOT EXISTS (SELECT 1 FROM dbo.tKwitansi2 x WITH (UPDLOCK, HOLDLOCK) WHERE x.ARID = @arId)`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!inv) return { ok: false, error: 'Invoice tidak ditemukan atau sudah ada di kwitansi lain.' };
		const amount = totalNetto ?? n(inv.TotalNetto);
		if (amount <= 0) return { ok: false, error: 'Total Netto harus lebih dari 0.' };
		await req()
			.input('total', sql.Decimal(18, 2), amount)
			.query(`INSERT INTO dbo.tKwitansi2 (KWID, MemberID, ARID, TotalNetto, UserCreate, DateCreate) VALUES (@kwId, @memberId, @arId, @total, @actor, GETDATE())`);
		return { ok: true };
	});
}

export async function updateKwLine(memberId: number, kwId: number, lineId: number, totalNetto: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`UPDATE x SET TotalNetto = @totalNetto FROM dbo.tKwitansi2 x INNER JOIN dbo.tKwitansi1 a ON a.KWID = x.KWID
		 WHERE a.MemberID = @memberId AND a.KWID = @kwId AND ${SCOPE.tagihan} AND x.KWID2 = @lineId;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, kwId, lineId, totalNetto }
	);
	return n(rows[0]?.affected) > 0;
}

export async function deleteKwLine(memberId: number, kwId: number, lineId: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`DELETE x FROM dbo.tKwitansi2 x INNER JOIN dbo.tKwitansi1 a ON a.KWID = x.KWID
		 WHERE a.MemberID = @memberId AND a.KWID = @kwId AND ${SCOPE.tagihan} AND x.KWID2 = @lineId;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, kwId, lineId }
	);
	return n(rows[0]?.affected) > 0;
}

/* --------------------------------------------------------------------------------------------- */
/* Print                                                                                         */
/* --------------------------------------------------------------------------------------------- */

/** sp_rpt_kwi_cetak for one processed receipt (its date and amount in words from the same functions). */
export async function getKwCetak(memberId: number, kwId: number): Promise<KwCetak | undefined> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.BuktiID, a.NamaPenerima, a.Keterangan, dbo.uf_tanggal_indo(a.Tgl) AS Tgl, a.TotalNetto, dbo.uf_terbilang(a.TotalNetto) AS Terbilang,
		        b.NPWP, b.Bank, b.RekeningNo, b.RekeningNama, b.MemberName
		 FROM dbo.tKwitansi1 a LEFT JOIN dbo.mMember b ON b.MemberID = a.MemberID
		 WHERE a.MemberID = @memberId AND a.KWID = @kwId AND a.StatusProses = 1`,
		{ memberId, kwId }
	);
	const r = rows[0];
	if (!r) return undefined;
	return {
		buktiId: s(r.BuktiID),
		namaPenerima: s(r.NamaPenerima),
		keterangan: s(r.Keterangan),
		tgl: s(r.Tgl),
		totalNetto: n(r.TotalNetto),
		terbilang: s(r.Terbilang),
		npwp: s(r.NPWP),
		bank: s(r.Bank),
		rekeningNo: s(r.RekeningNo),
		rekeningNama: s(r.RekeningNama),
		memberName: s(r.MemberName),
		// The old procedure printed this name under "Direktur".
		ttd: 'Vonny Mercy'
	};
}
