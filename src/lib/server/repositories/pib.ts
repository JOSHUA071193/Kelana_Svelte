import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { PUNGUTAN, totalPabean, type Pib, type PibItem, type PibPo, type PibTab, type PungutanKey } from '$lib/types/pib';

/**
 * PIB Import — see $lib/types/pib. tPIB_Import has no MemberID: every statement reaches the member
 * through the P.O (the old screens listed and generated every member's documents).
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const num = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });

/** Column stems of each levy in tPIB_Import: <stem>, StatusBayar<stem>, <stem>_RP. */
const STEM: Record<PungutanKey, string> = { bm: 'BM', bmKite: 'BM_KITE', bmt: 'BMT', cukai: 'CUKAI', pph: 'PPH', ppn: 'PPN', ppnBm: 'PPN_BM' };

/* ---- Purchase Order lookup (sp_retrieve_po_belum_pib) ---------------------------------------- */

const PO_QUERY = `SELECT a.PurchaseOrderID1, a.OrderID, a.Tgl, a.SupplierID, a.CurrID, c.NamaSupplier,
	ISNULL((SELECT SUM(ISNULL(x.Netto, 0)) FROM dbo.tPurchaseOrder2 x WHERE x.PurchaseOrderID1 = a.PurchaseOrderID1), 0) AS TotalNetto
	FROM dbo.tPurchaseOrder1 a
	INNER JOIN dbo.mSupplier c ON c.MemberID = a.MemberID AND c.SupplierID = a.SupplierID
	WHERE a.MemberID = @memberId AND ISNULL(a.CurrID, 'RP') <> 'RP'
	  AND EXISTS (SELECT 1 FROM dbo.tPurchaseOrder2 x WHERE x.PurchaseOrderID1 = a.PurchaseOrderID1)
	  AND EXISTS (SELECT 1 FROM dbo.tStok1 d WHERE d.MemberID = a.MemberID AND d.Link_PurchaseOrderID1 = a.PurchaseOrderID1 AND d.JenisDokumen = '01-BELI')
	  AND NOT EXISTS (SELECT 1 FROM dbo.tPIB_Import p WHERE p.PurchaseOrderID1 = a.PurchaseOrderID1)`;

const mapPo = (r: Record<string, unknown>): PibPo => ({
	purchaseOrderId1: String(r.PurchaseOrderID1),
	orderId: s(r.OrderID),
	tgl: isoDate(r.Tgl),
	supplierId: s(r.SupplierID),
	namaSupplier: s(r.NamaSupplier),
	currId: s(r.CurrID),
	totalNetto: String(n(r.TotalNetto)),
	nettoText: num(n(r.TotalNetto))
});

export async function listPibPo(memberId: number): Promise<PibPo[]> {
	const rows = await queryWith<Record<string, unknown>>(`${PO_QUERY} ORDER BY c.NamaSupplier, a.OrderID`, { memberId });
	return rows.map(mapPo);
}

/* ---- List ----------------------------------------------------------------------------------- */

const SCOPE: Record<PibTab, string> = {
	draft: `ISNULL(a.StatusApproved, 0) = 0`,
	history: `ISNULL(a.StatusApproved, 0) = 1`
};

const FROM = `FROM dbo.tPIB_Import a
	INNER JOIN dbo.tPurchaseOrder1 b ON b.PurchaseOrderID1 = a.PurchaseOrderID1
	LEFT JOIN dbo.mSupplier c ON c.MemberID = b.MemberID AND c.SupplierID = b.SupplierID
	WHERE b.MemberID = @memberId`;

const PUNGUTAN_RP = `(ISNULL(a.BM_RP, 0) + ISNULL(a.BM_KITE_RP, 0) + ISNULL(a.BMT_RP, 0) + ISNULL(a.CUKAI_RP, 0) + ISNULL(a.PPH_RP, 0) + ISNULL(a.PPN_RP, 0) + ISNULL(a.PPN_BM_RP, 0))`;

const COLUMN_MAP: SqlColumnMap = {
	pibNo: 'a.PIBNO',
	tglPib: 'a.TglPIB',
	orderId: 'b.OrderID',
	supplierId: 'b.SupplierID',
	namaSupplier: 'c.NamaSupplier',
	currId: 'a.CurrID',
	rateRp: 'a.RateRp',
	totalOrder: 'a.TotalOrder',
	totalAssuransi: 'a.TotalAssuransi',
	totalFreight: 'a.TotalFreight',
	totalPabean: 'a.TotalPabean',
	totalPabeanRp: 'a.TotalPabean_RP',
	totalPungutan: PUNGUTAN_RP,
	...Object.fromEntries(PUNGUTAN.map((p) => [p.key, `a.${STEM[p.key]}`]))
};
const SEARCH = ['a.PIBNO', 'b.OrderID', 'b.SupplierID', 'c.NamaSupplier', 'a.CurrID'];

const SELECT = `a.*, b.OrderID, b.SupplierID, c.NamaSupplier, ${PUNGUTAN_RP} AS TotalPungutan`;

function mapPib(r: Record<string, unknown>): Pib {
	const levies = Object.fromEntries(
		PUNGUTAN.map((p) => [p.key, { persen: n(r[STEM[p.key]]), bayar: n(r[`StatusBayar${STEM[p.key]}`]), rp: n(r[`${STEM[p.key]}_RP`]) }])
	) as Pib['levies'];
	return {
		id: String(r.PIB),
		purchaseOrderId1: String(r.PurchaseOrderID1),
		orderId: s(r.OrderID),
		supplierId: s(r.SupplierID),
		namaSupplier: s(r.NamaSupplier),
		pibNo: s(r.PIBNO),
		tglPib: isoDate(r.TglPIB),
		currId: s(r.CurrID),
		rateRp: n(r.RateRp),
		totalOrder: n(r.TotalOrder),
		totalAssuransi: n(r.TotalAssuransi),
		totalFreight: n(r.TotalFreight),
		totalPabean: n(r.TotalPabean),
		levies,
		totalOrderRp: n(r.TotalOrder_RP),
		totalAssuransiRp: n(r.TotalAssuransi_RP),
		totalFreightRp: n(r.TotalFreight_RP),
		totalPabeanRp: n(r.TotalPabean_RP),
		totalPungutan: n(r.TotalPungutan)
	};
}

/** tAP_PIB1 / tAP_PIB1_History grid1 (old order PIB asc; newest first here). */
export async function listPib(memberId: number, tab: PibTab, params: PaginationParams): Promise<PaginatedResult<Pib>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [SCOPE[tab], ...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.PIB DESC'] });
	const pageSize = Math.min(500, Math.max(1, params.pageSize || 10));
	const total = n((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n);
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapPib), total, page, pageSize, totalPages };
}

export async function getPib(memberId: number, tab: PibTab, pibId: number): Promise<Pib | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} AND ${SCOPE[tab]} AND a.PIB = @pibId`, { memberId, pibId });
	return rows[0] ? mapPib(rows[0]) : undefined;
}

/** tAP_PIB2 grid1: the LBM lines the PIB covers (old order StokID asc). */
export async function listPibItems(memberId: number, pibId: number): Promise<PibItem[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.StokID2, a.StokID, p.NamaProduk, a.Qty, a.Hrg, a.Netto
		 FROM dbo.tPIB_Import_Detail d
		 INNER JOIN dbo.tStok1 h ON h.StokID1 = d.StokID1 AND h.MemberID = @memberId
		 INNER JOIN dbo.tStok2 a ON a.StokID1 = d.StokID1
		 LEFT JOIN dbo.mProduk p ON p.IDProduk = a.IDProduk
		 WHERE d.PIB = @pibId
		 ORDER BY a.StokID, a.StokID2`,
		{ memberId, pibId }
	);
	return rows.map((r) => ({
		id: String(r.StokID2),
		stokId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		qty: n(r.Qty),
		hrg: n(r.Hrg),
		netto: n(r.Netto)
	}));
}

/* ---- Header --------------------------------------------------------------------------------- */

export interface PibValues {
	pibNo: string;
	tglPib: string;
	rateRp: number;
	totalOrder: number;
	totalAssuransi: number;
	totalFreight: number;
	levies: Record<PungutanKey, { persen: number; bayar: number }>;
}

const bindValues = (r: sql.Request, v: PibValues) => {
	r.input('pibNo', sql.VarChar(50), v.pibNo)
		.input('tglPib', sql.Date, v.tglPib)
		.input('rateRp', sql.Decimal(18, 2), v.rateRp)
		.input('totalOrder', sql.Decimal(18, 2), v.totalOrder)
		.input('totalAssuransi', sql.Decimal(18, 2), v.totalAssuransi)
		.input('totalFreight', sql.Decimal(18, 2), v.totalFreight)
		.input('totalPabean', sql.Decimal(18, 2), totalPabean(v.totalOrder, v.totalAssuransi, v.totalFreight));
	for (const p of PUNGUTAN) {
		r.input(`p_${p.key}`, sql.Decimal(8, 2), v.levies[p.key].persen).input(`b_${p.key}`, sql.Decimal(8, 2), v.levies[p.key].bayar);
	}
	return r;
};

/**
 * Rule r103 — sp_generate_tPIB_Import_detail: when the PIB has no detail yet, it covers every LBM
 * (tStok1 01-BELI) of its P.O.
 */
const GENERATE = `IF NOT EXISTS (SELECT 1 FROM dbo.tPIB_Import_Detail WHERE PIB = @pibId)
	INSERT INTO dbo.tPIB_Import_Detail (PIB, StokID1)
	SELECT @pibId, s.StokID1 FROM dbo.tStok1 s
	WHERE s.MemberID = @memberId AND s.Link_PurchaseOrderID1 = @poId AND s.JenisDokumen = '01-BELI'
	ORDER BY s.StokID1;`;

/** Create — the P.O lookup's copy (currency, Total Order = the P.O netto as default) and r103. */
export async function insertPib(memberId: number, poId: number, v: PibValues): Promise<{ ok: true; pibId: string } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('poId', sql.BigInt, poId);
		// Lock the PIB table's range for this P.O so two saves cannot both create its PIB.
		await req().query(`SELECT PIB FROM dbo.tPIB_Import WITH (UPDLOCK, HOLDLOCK) WHERE PurchaseOrderID1 = @poId`);
		const po = (await req().query(`${PO_QUERY} AND a.PurchaseOrderID1 = @poId`)).recordset[0] as Record<string, unknown> | undefined;
		if (!po) return { ok: false, error: 'Purchase Order tidak tersedia (bukan valuta asing, belum ada LBM, atau sudah punya PIB).' };
		const cols = PUNGUTAN.map((p) => `${STEM[p.key]}, StatusBayar${STEM[p.key]}`).join(', ');
		const vals = PUNGUTAN.map((p) => `@p_${p.key}, @b_${p.key}`).join(', ');
		const r = await bindValues(req(), v)
			.input('currId', sql.VarChar(25), s(po.CurrID))
			.query(
				`DECLARE @out TABLE (id bigint);
				 INSERT INTO dbo.tPIB_Import (PurchaseOrderID1, PIBNO, TglPIB, CurrID, RateRp, TotalOrder, TotalAssuransi, TotalFreight, TotalPabean, ${cols}, StatusApproved)
				 OUTPUT INSERTED.PIB INTO @out
				 VALUES (@poId, @pibNo, @tglPib, @currId, @rateRp, @totalOrder, @totalAssuransi, @totalFreight, @totalPabean, ${vals}, 0);
				 SELECT id FROM @out;`
			);
		const pibId = Number(r.recordset[0].id);
		await req().input('pibId', sql.BigInt, pibId).query(GENERATE);
		return { ok: true, pibId: String(pibId) };
	});
}

/** Draft PIB of the member, locked. */
const draftHead = async (tx: sql.Transaction, memberId: number, pibId: number) =>
	(
		await new sql.Request(tx)
			.input('memberId', sql.Int, memberId)
			.input('pibId', sql.BigInt, pibId)
			.query(
				`SELECT a.PIB, a.PurchaseOrderID1 FROM dbo.tPIB_Import a WITH (UPDLOCK)
				 INNER JOIN dbo.tPurchaseOrder1 b ON b.PurchaseOrderID1 = a.PurchaseOrderID1
				 WHERE b.MemberID = @memberId AND a.PIB = @pibId AND ${SCOPE.draft}`
			)
	).recordset[0] as { PIB: number; PurchaseOrderID1: number } | undefined;

/** Edit — the P.O and its currency stay; r102 and r103 run again. */
export async function updatePib(memberId: number, pibId: number, v: PibValues): Promise<boolean> {
	return runTx(async (tx) => {
		const head = await draftHead(tx, memberId, pibId);
		if (!head) return false;
		const req = () =>
			new sql.Request(tx).input('memberId', sql.Int, memberId).input('pibId', sql.BigInt, pibId).input('poId', sql.BigInt, head.PurchaseOrderID1);
		const sets = PUNGUTAN.map((p) => `${STEM[p.key]} = @p_${p.key}, StatusBayar${STEM[p.key]} = @b_${p.key}`).join(', ');
		await bindValues(req(), v).query(
			`UPDATE dbo.tPIB_Import SET PIBNO = @pibNo, TglPIB = @tglPib, RateRp = @rateRp, TotalOrder = @totalOrder, TotalAssuransi = @totalAssuransi,
			        TotalFreight = @totalFreight, TotalPabean = @totalPabean, ${sets}
			 WHERE PIB = @pibId AND ISNULL(StatusApproved, 0) = 0`
		);
		await req().query(GENERATE);
		return true;
	});
}

/** Delete a draft PIB and its detail (rule r104). */
export async function deletePib(memberId: number, pibId: number): Promise<boolean> {
	return runTx(async (tx) => {
		const head = await draftHead(tx, memberId, pibId);
		if (!head) return false;
		const req = () => new sql.Request(tx).input('pibId', sql.BigInt, pibId);
		await req().query(`DELETE FROM dbo.tPIB_Import_Detail WHERE PIB = @pibId`);
		const r = await req().query(`DELETE FROM dbo.tPIB_Import WHERE PIB = @pibId AND ISNULL(StatusApproved, 0) = 0`);
		return (r.rowsAffected[0] ?? 0) > 0;
	});
}

/**
 * "Approved Dokumen" — sp_approved_tPIB_Import_detail: needs a detail, a % PPH and % PPN, and a rate
 * above 1. Then every value goes to rupiah (rounded), Total Pabean Rp = round(Pabean × rate),
 * BM / BM KITE / BMT / Cukai = round(Pabean Rp × %), PPH / PPN / PPN BM = round((Pabean Rp + BM Rp) × %),
 * and the PIB is approved.
 */
export async function approvePib(memberId: number, pibId: number): Promise<{ ok: true } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const head = await draftHead(tx, memberId, pibId);
		if (!head) return { ok: false, error: 'PIB tidak ditemukan atau sudah di-approve.' };
		const req = () => new sql.Request(tx).input('pibId', sql.BigInt, pibId);
		const t = (
			await req().query(
				`SELECT ISNULL(a.PPH, 0) AS pph, ISNULL(a.PPN, 0) AS ppn, ISNULL(a.RateRp, 0) AS rate,
				        (SELECT COUNT(*) FROM dbo.tPIB_Import_Detail d WHERE d.PIB = a.PIB) AS items
				 FROM dbo.tPIB_Import a WHERE a.PIB = @pibId`
			)
		).recordset[0] as Record<string, unknown>;
		if (n(t.items) <= 0) return { ok: false, error: 'Tidak ada detail BPB, Periksa kembali.' };
		if (n(t.pph) === 0 || n(t.ppn) === 0) return { ok: false, error: '% Pungutan masih ada yg belum ada, Periksa kembali.' };
		if (n(t.rate) <= 1) return { ok: false, error: 'Rate Rp untuk mata valuta ini belum diisi, Periksa kembali.' };
		await req().query(
			`DECLARE @pabean decimal(18, 2), @pabeanRp decimal(18, 2), @rate decimal(18, 2);
			 SELECT @rate = ISNULL(RateRp, 0), @pabean = ISNULL(TotalOrder, 0) + ISNULL(TotalAssuransi, 0) + ISNULL(TotalFreight, 0) FROM dbo.tPIB_Import WHERE PIB = @pibId;
			 SET @pabeanRp = ROUND(@pabean * @rate, 0);
			 UPDATE dbo.tPIB_Import
			    SET TotalOrder_RP = ROUND(ISNULL(TotalOrder, 0) * @rate, 0),
			        TotalAssuransi_RP = ROUND(ISNULL(TotalAssuransi, 0) * @rate, 0),
			        TotalFreight_RP = ROUND(ISNULL(TotalFreight, 0) * @rate, 0),
			        TotalPabean = @pabean, TotalPabean_RP = @pabeanRp,
			        BM_RP = ROUND(@pabeanRp * ISNULL(BM, 0) * 0.01, 0),
			        BM_KITE_RP = ROUND(@pabeanRp * ISNULL(BM_KITE, 0) * 0.01, 0),
			        BMT_RP = ROUND(@pabeanRp * ISNULL(BMT, 0) * 0.01, 0),
			        CUKAI_RP = ROUND(@pabeanRp * ISNULL(CUKAI, 0) * 0.01, 0)
			  WHERE PIB = @pibId;
			 UPDATE dbo.tPIB_Import
			    SET PPH_RP = ROUND((TotalPabean_RP + BM_RP) * ISNULL(PPH, 0) * 0.01, 0),
			        PPN_RP = ROUND((TotalPabean_RP + BM_RP) * ISNULL(PPN, 0) * 0.01, 0),
			        PPN_BM_RP = ROUND((TotalPabean_RP + BM_RP) * ISNULL(PPN_BM, 0) * 0.01, 0),
			        StatusApproved = 1
			  WHERE PIB = @pibId;`
		);
		return { ok: true };
	});
}
