import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { computeUm, type UangMuka, type UmSo, type UmTab } from '$lib/types/uang-muka';

/** Generate Uang Muka Penjualan — see $lib/types/uang-muka. Every statement is scoped to the member. */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const num = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });

const SO_QUERY = `SELECT a.SalesOrderID1, a.OrderID, a.Tgl, a.OrderReff, a.PPN, a.CurrID,
	(SELECT SUM(ISNULL(x.Netto, 0)) FROM dbo.tSalesOrder2 x WHERE x.SalesOrderID1 = a.SalesOrderID1) AS TotalKontrak
	FROM dbo.tSalesOrder1 a
	WHERE a.MemberID = @memberId AND a.CustomerID = @customerId AND a.StatusProses >= 1 AND ISNULL(a.StatusSelesai, 0) = 0 AND a.StatusOrder = 'KONTRAK'`;

const mapSo = (r: Record<string, unknown>): UmSo => ({
	salesOrderId1: String(r.SalesOrderID1),
	orderId: s(r.OrderID),
	tgl: isoDate(r.Tgl),
	orderReff: s(r.OrderReff),
	ppn: String(n(r.PPN)),
	currId: s(r.CurrID) || 'RP',
	total: num(n(r.TotalKontrak))
});

/** dropdown_SalesOrder_UangMuka: the customer's KONTRAK orders that are processed and not finished. */
export async function listUmSo(memberId: number, customerId: string): Promise<UmSo[]> {
	const rows = await queryWith<Record<string, unknown>>(`${SO_QUERY} ORDER BY a.Tgl DESC, a.SalesOrderID1 DESC`, { memberId, customerId });
	return rows.map(mapSo);
}

export async function getUmSo(memberId: number, customerId: string, soId: number): Promise<UmSo | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`${SO_QUERY} AND a.SalesOrderID1 = @soId`, { memberId, customerId, soId });
	return rows[0] ? mapSo(rows[0]) : undefined;
}

export async function getMemberPpn(memberId: number): Promise<number> {
	const rows = await queryWith<{ PPN: number | null }>(`SELECT PPN FROM dbo.mMember WHERE MemberID = @memberId`, { memberId });
	return rows[0]?.PPN == null ? 11 : n(rows[0].PPN);
}

const SCOPE: Record<UmTab, string> = {
	'uang-muka': `a.TipeTrans = '01' AND a.StatusDP = 1 AND a.StatusProses = 0`,
	history: `a.TipeTrans = '01' AND a.StatusDP = 1 AND a.StatusProses = 1`
};

const FROM = `FROM dbo.tAR_TRANS a
	LEFT JOIN dbo.mCustomer b ON b.MemberID = a.MemberID AND b.CustomerID = a.CustomerID
	WHERE a.MemberID = @memberId`;

const COLUMN_MAP: SqlColumnMap = {
	buktiId: 'a.BuktiID',
	tgl: 'a.Tgl',
	customerId: 'a.CustomerID',
	customerName: 'b.CustomerName',
	orderReff: 'a.OrderReff',
	buktiReff: 'a.BuktiReff',
	tglJthTempo: 'a.TglJthTempo',
	ppn: 'a.PPN',
	currId: 'a.CurrID',
	totalKotor: 'a.TotalKotor',
	totalPotongan: 'a.TotalPotongan',
	totalPPN: 'a.TotalPPN',
	totalNetto: 'a.TotalNetto',
	keterangan: 'a.Keterangan'
};
const SEARCH = ['a.BuktiID', 'a.CustomerID', 'b.CustomerName', 'a.OrderReff', 'a.BuktiReff', 'a.Keterangan'];

const SELECT = `a.ARID, a.BuktiID, a.Tgl, a.TglJthTempo, a.CustomerID, b.CustomerName, a.Link_SalesOrderID1, a.OrderReff, a.BuktiReff,
	a.CurrID, a.PPN, a.TotalKotor, a.TotalPotongan, a.TotalPPN, a.TotalNetto, a.Keterangan`;

function mapUm(r: Record<string, unknown>): UangMuka {
	return {
		id: String(r.ARID),
		buktiId: s(r.BuktiID),
		tgl: isoDate(r.Tgl),
		tglJthTempo: isoDate(r.TglJthTempo),
		customerId: s(r.CustomerID),
		customerName: s(r.CustomerName),
		salesOrderId1: n(r.Link_SalesOrderID1) > 0 ? String(r.Link_SalesOrderID1) : '',
		orderReff: s(r.OrderReff),
		buktiReff: s(r.BuktiReff),
		currId: s(r.CurrID),
		ppn: n(r.PPN),
		totalKotor: n(r.TotalKotor),
		totalPotongan: n(r.TotalPotongan),
		totalPPN: n(r.TotalPPN),
		totalNetto: n(r.TotalNetto),
		keterangan: s(r.Keterangan)
	};
}

export type UmTotals = { totalKotor: number; totalPPN: number; totalNetto: number };

/** tAR_UM1 / tAR_UM1_History grid1 (old order ARID desc). */
export async function listUm(memberId: number, tab: UmTab, params: PaginationParams): Promise<PaginatedResult<UangMuka> & { totals: UmTotals }> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [SCOPE[tab], ...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.ARID DESC'] });
	const head = (
		await queryWith<Record<string, unknown>>(
			`SELECT COUNT(*) AS n, SUM(ISNULL(a.TotalKotor, 0)) AS k, SUM(ISNULL(a.TotalPPN, 0)) AS p, SUM(ISNULL(a.TotalNetto, 0)) AS t ${FROM}${where}`,
			bound
		)
	)[0];
	const total = n(head?.n);
	const pageSize = Math.min(500, Math.max(1, params.pageSize || 10));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapUm), total, page, pageSize, totalPages, totals: { totalKotor: n(head?.k), totalPPN: n(head?.p), totalNetto: n(head?.t) } };
}

export async function getUm(memberId: number, tab: UmTab, arId: number): Promise<UangMuka | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} AND ${SCOPE[tab]} AND a.ARID = @arId`, { memberId, arId });
	return rows[0] ? mapUm(rows[0]) : undefined;
}

export interface UmValues {
	tgl: string;
	tglJthTempo: string;
	totalKotor: number;
	keterangan: string;
}

/** New — the old `New` defaults: BuktiID '-', ReffDokumen UM, StatusDP 1, rate 1; PPN, Curr and references from the order. */
export async function insertUm(memberId: number, customerId: string, so: UmSo, v: UmValues, actor: string): Promise<string> {
	const ppn = Number(so.ppn);
	const t = computeUm(v.totalKotor, ppn);
	const rows = await queryWith<{ id: number }>(
		`DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.tAR_TRANS (MemberID, BuktiID, TipeTrans, Tgl, OrderReff, BuktiReff, TotalKotor, TotalPotongan, TotalPPN, TotalNetto, Keterangan, PPN,
		                            TglJthTempo, CustomerID, StatusDokumen, ReffDokumen, StatusDP, StatusProses, NoFakturPajak, CurrID, CurrRate, CurrRateNew,
		                            UserCreate, DateCreate, Link_SalesOrderID1)
		 OUTPUT INSERTED.ARID INTO @out
		 VALUES (@memberId, '-', '01', @tgl, @orderReff, @buktiReff, @kotor, 0, @totalPPN, @totalNetto, @keterangan, @ppn,
		         @tglJthTempo, @customerId, '', 'UM', 1, 0, '', @currId, 1, 1, @actor, GETDATE(), @soId);
		 SELECT id FROM @out;`,
		{
			memberId,
			actor,
			customerId,
			soId: Number(so.salesOrderId1),
			orderReff: so.orderId.slice(0, 25),
			buktiReff: so.orderReff.slice(0, 25),
			currId: so.currId,
			ppn,
			tgl: v.tgl,
			tglJthTempo: v.tglJthTempo,
			kotor: v.totalKotor,
			totalPPN: t.totalPPN,
			totalNetto: t.totalNetto,
			keterangan: v.keterangan
		}
	);
	return String(rows[0].id);
}

/** Edit — customer and order stay (static on the old edit form); totals recomputed at the stored PPN. */
export async function updateUm(memberId: number, arId: number, v: UmValues, actor: string): Promise<boolean> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('arId', sql.BigInt, arId);
		const cur = (await req().query(`SELECT a.PPN FROM dbo.tAR_TRANS a WITH (UPDLOCK) WHERE a.MemberID = @memberId AND a.ARID = @arId AND ${SCOPE['uang-muka']}`))
			.recordset[0] as { PPN: number | null } | undefined;
		if (!cur) return false;
		const t = computeUm(v.totalKotor, n(cur.PPN));
		const r = await req()
			.input('tgl', sql.Date, v.tgl)
			.input('tglJthTempo', sql.Date, v.tglJthTempo)
			.input('kotor', sql.Decimal(18, 2), v.totalKotor)
			.input('totalPPN', sql.Decimal(18, 2), t.totalPPN)
			.input('totalNetto', sql.Decimal(18, 2), t.totalNetto)
			.input('keterangan', sql.VarChar(100), v.keterangan)
			.input('actor', sql.VarChar(50), actor)
			.query(
				`UPDATE dbo.tAR_TRANS SET Tgl = @tgl, TglJthTempo = @tglJthTempo, TotalKotor = @kotor, TotalPPN = @totalPPN, TotalNetto = @totalNetto,
				        Keterangan = @keterangan, UserEdit = @actor, DateEdit = GETDATE()
				 WHERE MemberID = @memberId AND ARID = @arId AND StatusProses = 0`
			);
		return (r.rowsAffected[0] ?? 0) > 0;
	});
}

export async function deleteUm(memberId: number, arId: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`DELETE a FROM dbo.tAR_TRANS a WHERE a.MemberID = @memberId AND a.ARID = @arId AND ${SCOPE['uang-muka']};
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, arId }
	);
	return n(rows[0]?.affected) > 0;
}

/**
 * "Approved Dokumen" — sp_Approved_ARUM: numbers the draft <Initial>/yyMM/UMP/nnnn (the month of its
 * date, counting on from the highest so far, under a lock) and sets StatusProses 1.
 */
export async function approveUm(memberId: number, arId: number, actor: string): Promise<{ ok: true; buktiId: string } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('arId', sql.BigInt, arId).input('actor', sql.VarChar(50), actor);
		const head = (
			await req().query(
				`SELECT a.BuktiID, a.Tgl, a.TotalKotor, m.InitialMember FROM dbo.tAR_TRANS a WITH (UPDLOCK)
				 LEFT JOIN dbo.mMember m ON m.MemberID = a.MemberID
				 WHERE a.MemberID = @memberId AND a.ARID = @arId AND ${SCOPE['uang-muka']}`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!head) return { ok: false, error: 'Gagal Proses disebabkan dokumen belum ada, periksa kembali.' };
		if (n(head.TotalKotor) <= 0) return { ok: false, error: 'Total Kotor uang muka masih 0.' };
		let buktiId = s(head.BuktiID) || '-';
		if (buktiId === '-') {
			const initial = s(head.InitialMember);
			if (!initial) return { ok: false, error: 'Initial Member belum diisi, nomor uang muka tidak bisa dibuat.' };
			const tgl = head.Tgl instanceof Date ? head.Tgl : new Date();
			const key = `${initial}/${String(tgl.getUTCFullYear()).slice(2)}${String(tgl.getUTCMonth() + 1).padStart(2, '0')}/UMP/`;
			const last = (
				await req()
					.input('key', sql.VarChar(25), key)
					.query(`SELECT MAX(BuktiID) AS last FROM dbo.tAR_TRANS WITH (UPDLOCK, HOLDLOCK) WHERE MemberID = @memberId AND LEFT(BuktiID, LEN(@key)) = @key`)
			).recordset[0]?.last as string | null;
			buktiId = key + String(((last ? Number(String(last).slice(-4)) || 0 : 0) + 1) % 10000).padStart(4, '0');
		}
		const r = await req()
			.input('buktiId', sql.VarChar(25), buktiId)
			.query(`UPDATE dbo.tAR_TRANS SET BuktiID = @buktiId, StatusProses = 1, UserDelete = @actor, DateDelete = GETDATE() WHERE MemberID = @memberId AND ARID = @arId AND StatusProses = 0`);
		if ((r.rowsAffected[0] ?? 0) !== 1) return { ok: false, error: 'Gagal Proses Approved Dokumen, periksa kembali.' };
		return { ok: true, buktiId };
	});
}
