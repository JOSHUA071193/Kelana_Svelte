import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { computeUm } from '$lib/types/uang-muka';
import type { UangMukaPembelian, UmbPo, UmbSupplier, UmbTab } from '$lib/types/uang-muka-pembelian';

/**
 * Generate Uang Muka Pembelian — see $lib/types/uang-muka-pembelian. Every statement is scoped to
 * the member; the drafts also to the user who made them, as the old grid's
 * `UserCreate = @BusinessRules_UserName` filter (History shows every one of the member).
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const num = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });

/* ---- Lookups -------------------------------------------------------------------------------- */

/** ddw_mSupplier: the member's suppliers with their prinsipal. */
export async function listUmbSuppliers(memberId: number): Promise<UmbSupplier[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.SupplierID, a.NamaSupplier, a.CurrID, b.NamaPrinsipal
		 FROM dbo.mSupplier a LEFT JOIN dbo.mPrinsipal b ON b.MemberID = a.MemberID AND b.PrinsipalID = a.PrinsipalID
		 WHERE a.MemberID = @memberId ORDER BY a.SupplierID`,
		{ memberId }
	);
	return rows.map((r) => ({ supplierId: s(r.SupplierID), namaSupplier: s(r.NamaSupplier), currId: s(r.CurrID), namaPrinsipal: s(r.NamaPrinsipal) }));
}

export async function supplierExists(memberId: number, supplierId: string): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.mSupplier WHERE MemberID = @memberId AND SupplierID = @supplierId`, { memberId, supplierId });
	return n(rows[0]?.n) > 0;
}

const PO_QUERY = `SELECT a.PurchaseOrderID1, a.OrderID, a.Tgl, a.OrderReff, a.PPN, a.CurrID,
	ISNULL((SELECT SUM(ISNULL(x.Netto, 0)) FROM dbo.tPurchaseOrder2 x WHERE x.PurchaseOrderID1 = a.PurchaseOrderID1), 0) + ISNULL(a.BiayaImpor, 0) AS TotalKontrak
	FROM dbo.tPurchaseOrder1 a
	WHERE a.MemberID = @memberId AND a.SupplierID = @supplierId AND a.StatusProses = 1 AND ISNULL(a.StatusSelesai, 0) = 0`;

const mapPo = (r: Record<string, unknown>): UmbPo => ({
	purchaseOrderId1: String(r.PurchaseOrderID1),
	orderId: s(r.OrderID),
	tgl: isoDate(r.Tgl),
	orderReff: s(r.OrderReff),
	ppn: String(n(r.PPN)),
	currId: s(r.CurrID) || 'RP',
	total: num(n(r.TotalKontrak)),
	totalKontrak: String(n(r.TotalKontrak))
});

/** dropdown_PurchaseOrder_UangMuka: the supplier's processed P.O's that are not finished. */
export async function listUmbPo(memberId: number, supplierId: string): Promise<UmbPo[]> {
	const rows = await queryWith<Record<string, unknown>>(`${PO_QUERY} ORDER BY a.Tgl DESC, a.PurchaseOrderID1 DESC`, { memberId, supplierId });
	return rows.map(mapPo);
}

export async function getUmbPo(memberId: number, supplierId: string, poId: number): Promise<UmbPo | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`${PO_QUERY} AND a.PurchaseOrderID1 = @poId`, { memberId, supplierId, poId });
	return rows[0] ? mapPo(rows[0]) : undefined;
}

/* ---- List ----------------------------------------------------------------------------------- */

const SCOPE: Record<UmbTab, string> = {
	'uang-muka': `a.TipeTrans = '01' AND a.StatusDP = '1' AND a.StatusProses = 0 AND a.UserCreate = @user`,
	history: `a.TipeTrans = '01' AND a.StatusDP = '1' AND a.StatusProses = 1`
};

const FROM = `FROM dbo.tAP_TRANS a
	LEFT JOIN dbo.mSupplier b ON b.MemberID = a.MemberID AND b.SupplierID = a.SupplierID
	WHERE a.MemberID = @memberId`;

const COLUMN_MAP: SqlColumnMap = {
	buktiId: 'a.BuktiID',
	tgl: 'a.Tgl',
	supplierId: 'a.SupplierID',
	namaSupplier: 'b.NamaSupplier',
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
const SEARCH = ['a.BuktiID', 'a.SupplierID', 'b.NamaSupplier', 'a.OrderReff', 'a.BuktiReff', 'a.Keterangan'];

const SELECT = `a.APID, a.BuktiID, a.Tgl, a.TglJthTempo, a.SupplierID, b.NamaSupplier, a.Link_PurchaseOrderID1, a.OrderReff, a.BuktiReff,
	a.CurrID, a.PPN, a.TotalKotor, a.TotalPotongan, a.TotalPPN, a.TotalNetto, a.Keterangan`;

function mapUmb(r: Record<string, unknown>): UangMukaPembelian {
	return {
		id: String(r.APID),
		buktiId: s(r.BuktiID),
		tgl: isoDate(r.Tgl),
		tglJthTempo: isoDate(r.TglJthTempo),
		supplierId: s(r.SupplierID),
		namaSupplier: s(r.NamaSupplier),
		purchaseOrderId1: n(r.Link_PurchaseOrderID1) > 0 ? String(r.Link_PurchaseOrderID1) : '',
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

export type UmbTotals = { totalKotor: number; totalPPN: number; totalNetto: number };

/** tAP_UM1 / tAP_UM1_History grid1 (old order APID desc). */
export async function listUmb(
	memberId: number,
	user: string,
	tab: UmbTab,
	params: PaginationParams
): Promise<PaginatedResult<UangMukaPembelian> & { totals: UmbTotals }> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [SCOPE[tab], ...filter.clauses];
	const bound: Record<string, unknown> = { memberId, user, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.APID DESC'] });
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
	return { rows: rows.map(mapUmb), total, page, pageSize, totalPages, totals: { totalKotor: n(head?.k), totalPPN: n(head?.p), totalNetto: n(head?.t) } };
}

/* ---- Draft ---------------------------------------------------------------------------------- */

export interface UmbValues {
	tgl: string;
	tglJthTempo: string;
	totalKotor: number;
	keterangan: string;
}

/** New — the old `New` defaults: BuktiID '-', ReffDokumen UM, StatusDP 1, rate 1; PPN, Curr and references from the P.O. */
export async function insertUmb(memberId: number, user: string, supplierId: string, po: UmbPo, v: UmbValues): Promise<string> {
	const ppn = Number(po.ppn);
	const t = computeUm(v.totalKotor, ppn);
	const rows = await queryWith<{ id: number }>(
		`DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.tAP_TRANS (MemberID, BuktiID, TipeTrans, Tgl, OrderReff, BuktiReff, TotalKotor, TotalPotongan, TotalPPN, TotalNetto, Keterangan, PPN,
		                            TglJthTempo, SupplierID, Berat, Volume, Ongkos, StatusDokumen, ReffDokumen, StatusDP, StatusProses, NoFakturPajak,
		                            CurrID, CurrRate, CurrRateNew, UserCreate, DateCreate, Link_PurchaseOrderID1)
		 OUTPUT INSERTED.APID INTO @out
		 VALUES (@memberId, '-', '01', @tgl, @orderReff, @buktiReff, @kotor, 0, @totalPPN, @totalNetto, @keterangan, @ppn,
		         @tglJthTempo, @supplierId, 0, 0, 0, '', 'UM', '1', 0, '', @currId, 1, 1, @user, GETDATE(), @poId);
		 SELECT id FROM @out;`,
		{
			memberId,
			user,
			supplierId,
			poId: Number(po.purchaseOrderId1),
			orderReff: po.orderId.slice(0, 25),
			buktiReff: po.orderReff.slice(0, 25),
			currId: po.currId,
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

/** Edit — supplier and P.O stay (static on the old edit form); totals recomputed at the stored PPN. */
export async function updateUmb(memberId: number, user: string, apId: number, v: UmbValues): Promise<boolean> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('apId', sql.BigInt, apId).input('user', sql.VarChar(50), user);
		const cur = (await req().query(`SELECT a.PPN FROM dbo.tAP_TRANS a WITH (UPDLOCK) WHERE a.MemberID = @memberId AND a.APID = @apId AND ${SCOPE['uang-muka']}`))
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
			.query(
				`UPDATE dbo.tAP_TRANS SET Tgl = @tgl, TglJthTempo = @tglJthTempo, TotalKotor = @kotor, TotalPPN = @totalPPN, TotalNetto = @totalNetto,
				        Keterangan = @keterangan, UserEdit = @user, DateEdit = GETDATE()
				 WHERE MemberID = @memberId AND APID = @apId AND StatusProses = 0 AND UserCreate = @user`
			);
		return (r.rowsAffected[0] ?? 0) > 0;
	});
}

export async function deleteUmb(memberId: number, user: string, apId: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`DELETE a FROM dbo.tAP_TRANS a WHERE a.MemberID = @memberId AND a.APID = @apId AND ${SCOPE['uang-muka']};
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, user, apId }
	);
	return n(rows[0]?.affected) > 0;
}

/**
 * "Approved Dokumen" — sp_Approved_APUM: numbers the draft <Initial>/yyMM/UMB/nnnn (the month of its
 * date, counting on from the highest so far, under a lock), sets StatusProses 1, and books the
 * TipeTrans '53' row with the same number (Kotor, Potongan, PPN 0, Netto = Kotor − Potongan,
 * Keterangan 'UMB - <number>').
 */
export async function approveUmb(memberId: number, user: string, apId: number): Promise<{ ok: true; buktiId: string } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('apId', sql.BigInt, apId).input('user', sql.VarChar(50), user);
		const head = (
			await req().query(
				`SELECT a.BuktiID, a.Tgl, a.TotalKotor, m.InitialMember FROM dbo.tAP_TRANS a WITH (UPDLOCK)
				 LEFT JOIN dbo.mMember m ON m.MemberID = a.MemberID
				 WHERE a.MemberID = @memberId AND a.APID = @apId AND ${SCOPE['uang-muka']}`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!head) return { ok: false, error: 'Gagal Proses disebabkan dokumen belum ada, periksa kembali.' };
		if (n(head.TotalKotor) <= 0) return { ok: false, error: 'Total Kotor uang muka masih 0.' };
		let buktiId = s(head.BuktiID) || '-';
		if (buktiId === '-') {
			const initial = s(head.InitialMember);
			if (!initial) return { ok: false, error: 'Initial Member belum diisi, nomor uang muka tidak bisa dibuat.' };
			const tgl = head.Tgl instanceof Date ? head.Tgl : new Date();
			const key = `${initial}/${String(tgl.getUTCFullYear()).slice(2)}${String(tgl.getUTCMonth() + 1).padStart(2, '0')}/UMB/`;
			const last = (
				await req()
					.input('key', sql.VarChar(25), key)
					.query(`SELECT MAX(BuktiID) AS last FROM dbo.tAP_TRANS WITH (UPDLOCK, HOLDLOCK) WHERE MemberID = @memberId AND LEFT(BuktiID, LEN(@key)) = @key`)
			).recordset[0]?.last as string | null;
			buktiId = key + String(((last ? Number(String(last).slice(-4)) || 0 : 0) + 1) % 10000).padStart(4, '0');
		}
		const r = await req()
			.input('buktiId', sql.VarChar(25), buktiId)
			.query(
				`UPDATE dbo.tAP_TRANS SET BuktiID = @buktiId, StatusProses = 1, UserDelete = @user, DateDelete = GETDATE()
				 WHERE MemberID = @memberId AND APID = @apId AND StatusProses = 0;
				 SELECT @@ROWCOUNT AS affected;`
			);
		if (n(r.recordset[0]?.affected) !== 1) return { ok: false, error: 'Gagal Proses Approved Dokumen, periksa kembali.' };
		await req()
			.input('buktiId', sql.VarChar(25), buktiId)
			.query(
				`INSERT INTO dbo.tAP_TRANS (MemberID, BuktiID, TipeTrans, Tgl, OrderReff, BuktiReff, PPN, SupplierID, TotalKotor, TotalPotongan, TotalPPN, TotalNetto,
				                            CurrID, CurrRate, CurrRateNew, UserCreate, DateCreate, Keterangan, Link_PurchaseOrderID1, StatusDP, StatusProses,
				                            UserDelete, DateDelete)
				 SELECT MemberID, @buktiId, '53', Tgl, OrderReff, BuktiReff, PPN, SupplierID, ISNULL(TotalKotor, 0), ISNULL(TotalPotongan, 0), 0,
				        ISNULL(TotalKotor, 0) - ISNULL(TotalPotongan, 0), CurrID, 1, 1, @user, GETDATE(), 'UMB - ' + @buktiId, Link_PurchaseOrderID1, '1', 1,
				        @user, GETDATE()
				 FROM dbo.tAP_TRANS WHERE MemberID = @memberId AND APID = @apId`
			);
		return { ok: true, buktiId };
	});
}
