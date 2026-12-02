import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { computePoLine } from '$lib/types/purchase-order';
import type { LbmPo, LbmPoItem, LbmTab, Option, Penerimaan, PenerimaanLine } from '$lib/types/penerimaan';

/**
 * Penerimaan Pembelian Barang — see $lib/types/penerimaan. Every statement is scoped to the member
 * (the old lookups joined products, prinsipal warehouses and the BAIK-BJ list without it, the last
 * even fixed to member 1). Received quantities are counted over every tStok2 line linked to the P.O
 * line, drafts included, as the old procedures did — so two receipts cannot both take the rest.
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const num = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });

/** Quantity received so far on a P.O line (`pl` is the tPurchaseOrder2 alias). */
const RECEIVED = (pl: string) =>
	`ISNULL((SELECT SUM(ISNULL(b1.Qty, 0)) FROM dbo.tStok2 b1 INNER JOIN dbo.tStok1 b2 ON b2.StokID1 = b1.StokID1
	         WHERE b1.Link_PurchaseOrderID2 = ${pl}.PurchaseOrderID2), 0)`;

/* ---- Lookups -------------------------------------------------------------------------------- */

/** ddw_mPrinsipal and ddw_gudang_bj_baik (active BAIK-BJ warehouses). */
export async function getLbmLookups(memberId: number): Promise<{ prinsipal: Option[]; gudang: Option[] }> {
	const [prinsipal, gudang] = await Promise.all([
		queryWith<Record<string, unknown>>(`SELECT PrinsipalID, NamaPrinsipal FROM dbo.mPrinsipal WHERE MemberID = @memberId ORDER BY PrinsipalID`, { memberId }),
		queryWith<Record<string, unknown>>(
			`SELECT GudangID, NamaGudang FROM dbo.mGudang WHERE MemberID = @memberId AND StatusAktif = 1 AND TipeGudang = 'BAIK-BJ' ORDER BY GudangID`,
			{ memberId }
		)
	]);
	return {
		prinsipal: prinsipal.map((r) => ({ value: s(r.PrinsipalID), label: s(r.NamaPrinsipal) })),
		gudang: gudang.map((r) => ({ value: s(r.GudangID), label: s(r.NamaGudang) }))
	};
}

/**
 * sp_retrieve_PurchaseOrder_LBM for one prinsipal: processed, unfinished P.O's with a line still to
 * be received, the suggested warehouse from the PO Pink's Jenis Transaksi (Sales → G04, Stok → G01).
 */
const PO_QUERY = `SELECT a.PurchaseOrderID1, a.OrderID, a.Tgl, a.SupplierID, b.NamaSupplier, a.CurrID, a.OrderReff, a.DivisiID,
	ISNULL((SELECT SUM(x.Netto) FROM dbo.tPurchaseOrder2 x WHERE x.PurchaseOrderID1 = a.PurchaseOrderID1), 0) AS TotalNilai,
	f.JenisTransaksi AS TipePO,
	CASE WHEN f.JenisTransaksi = 'Sales' THEN 'G04' WHEN f.JenisTransaksi = 'Stok' THEN 'G01' END AS SaranGudangID, g.NamaGudang AS SaranNamaGudang
	FROM dbo.tPurchaseOrder1 a
	INNER JOIN dbo.mSupplier b ON b.MemberID = a.MemberID AND b.SupplierID = a.SupplierID
	LEFT JOIN dbo.tPraPurchaseOrder1 f ON f.PraPOID1 = a.Link_PraPOID1
	LEFT JOIN dbo.mGudang g ON g.MemberID = a.MemberID
	     AND g.GudangID = CASE WHEN f.JenisTransaksi = 'Sales' THEN 'G04' WHEN f.JenisTransaksi = 'Stok' THEN 'G01' END
	WHERE a.MemberID = @memberId AND a.PrinsipalID = @prinsipalId AND a.StatusProses = 1 AND ISNULL(a.StatusSelesai, 0) = 0
	  AND EXISTS (SELECT 1 FROM dbo.tPurchaseOrder2 pl INNER JOIN dbo.mProduk p ON p.MemberID = a.MemberID AND p.ProdukID = pl.StokID
	              WHERE pl.PurchaseOrderID1 = a.PurchaseOrderID1 AND ISNULL(pl.Qty, 0) - ${RECEIVED('pl')} > 0)`;

const mapPo = (r: Record<string, unknown>): LbmPo => ({
	purchaseOrderId1: String(r.PurchaseOrderID1),
	orderId: s(r.OrderID),
	tgl: isoDate(r.Tgl),
	namaSupplier: s(r.NamaSupplier),
	orderReff: s(r.OrderReff),
	currId: s(r.CurrID),
	totalNilai: num(n(r.TotalNilai)),
	tipePo: s(r.TipePO),
	saranGudangId: s(r.SaranGudangID),
	saranNamaGudang: s(r.SaranNamaGudang)
});

export async function listLbmPo(memberId: number, prinsipalId: string): Promise<LbmPo[]> {
	const rows = await queryWith<Record<string, unknown>>(`${PO_QUERY} ORDER BY a.PurchaseOrderID1`, { memberId, prinsipalId });
	return rows.map(mapPo);
}

/** sp_retrieve_PurchaseOrder_LBM_Detail: the receipt's P.O lines that still have something to receive. */
const ITEM_QUERY = `SELECT pl.PurchaseOrderID2, pl.IDProduk, pl.StokID, p.NamaProduk, pl.SatKecil, pl.SatSedang, pl.SatBesar, pl.IsiSedang, pl.IsiBesar,
	pl.HrgKecil, pl.HrgSedang, pl.HrgBesar, pl.Pot1, pl.Pot2, pl.Pot1_Netto, pl.Pot2_Netto,
	ISNULL(pl.Qty, 0) - ${RECEIVED('pl')} AS QtySisa
	FROM dbo.tStok1 h
	INNER JOIN dbo.tPurchaseOrder2 pl ON pl.PurchaseOrderID1 = h.Link_PurchaseOrderID1
	INNER JOIN dbo.mProduk p ON p.MemberID = h.MemberID AND p.ProdukID = pl.StokID
	WHERE h.MemberID = @memberId AND h.StokID1 = @lbmId AND h.JenisDokumen = '01-BELI' AND h.StatusProses = 0
	  AND ISNULL(pl.Qty, 0) - ${RECEIVED('pl')} > 0`;

export async function listLbmPoItems(memberId: number, lbmId: number): Promise<LbmPoItem[]> {
	const rows = await queryWith<Record<string, unknown>>(`${ITEM_QUERY} ORDER BY pl.PurchaseOrderID2`, { memberId, lbmId });
	return rows.map((r) => ({
		purchaseOrderId2: String(r.PurchaseOrderID2),
		produkId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		satKecil: s(r.SatKecil),
		hrgKecil: String(n(r.HrgKecil)),
		qtySisa: String(n(r.QtySisa)),
		pot1: String(n(r.Pot1)),
		pot2: String(n(r.Pot2)),
		pot2Netto: s(r.Pot2_Netto) || 'N',
		hrgText: num(n(r.HrgKecil)),
		sisaText: num(n(r.QtySisa))
	}));
}

/* ---- List ----------------------------------------------------------------------------------- */

const SCOPE: Record<LbmTab, string> = {
	draft: `a.JenisDokumen = '01-BELI' AND a.StatusProses = 0`,
	history: `a.JenisDokumen = '01-BELI' AND a.StatusProses = 1`
};

const FROM = `FROM dbo.tStok1 a
	INNER JOIN dbo.mSupplier b ON b.MemberID = a.MemberID AND b.SupplierID = a.SupplierID
	LEFT JOIN dbo.mPrinsipal c ON c.MemberID = a.MemberID AND c.PrinsipalID = a.PrinsipalID
	LEFT JOIN dbo.mGudang d ON d.MemberID = a.MemberID AND d.GudangID = a.GudangIDTujuan
	OUTER APPLY (SELECT SUM(ISNULL(x.Qty, 0)) AS TotalQty, SUM(ISNULL(x.Kotor, 0)) AS TotalKotor, SUM(ISNULL(x.Netto, 0)) AS TotalNetto
	             FROM dbo.tStok2 x WHERE x.StokID1 = a.StokID1) e
	WHERE a.MemberID = @memberId`;

const COLUMN_MAP: SqlColumnMap = {
	orderId: 'a.OrderID',
	tgl: 'a.Tgl',
	orderReff: 'a.OrderReff',
	namaPrinsipal: 'c.NamaPrinsipal',
	namaSupplier: 'b.NamaSupplier',
	namaGudang: 'd.NamaGudang',
	sjSupplier: 'a.SJSupplier',
	keterangan: 'a.Keterangan'
};
const SEARCH = ['a.OrderID', 'a.OrderReff', 'c.NamaPrinsipal', 'b.NamaSupplier', 'd.NamaGudang', 'a.SJSupplier', 'a.Keterangan'];

const SELECT = `a.StokID1, a.OrderID, a.Tgl, a.OrderReff, a.Link_PurchaseOrderID1, a.PrinsipalID, c.NamaPrinsipal, a.SupplierID, b.NamaSupplier,
	a.GudangIDTujuan, d.NamaGudang, a.SJSupplier, a.Keterangan,
	ISNULL(e.TotalQty, 0) AS TotalQty, ISNULL(e.TotalKotor, 0) AS TotalKotor, ISNULL(e.TotalNetto, 0) AS TotalNetto`;

function mapLbm(r: Record<string, unknown>): Penerimaan {
	return {
		id: String(r.StokID1),
		orderId: s(r.OrderID),
		tgl: isoDate(r.Tgl),
		orderReff: s(r.OrderReff),
		purchaseOrderId1: r.Link_PurchaseOrderID1 == null ? '' : String(r.Link_PurchaseOrderID1),
		prinsipalId: s(r.PrinsipalID),
		namaPrinsipal: s(r.NamaPrinsipal),
		supplierId: s(r.SupplierID),
		namaSupplier: s(r.NamaSupplier),
		gudangId: s(r.GudangIDTujuan),
		namaGudang: s(r.NamaGudang),
		sjSupplier: s(r.SJSupplier),
		keterangan: s(r.Keterangan),
		totalQty: n(r.TotalQty),
		totalKotor: n(r.TotalKotor),
		totalNetto: n(r.TotalNetto)
	};
}

/** tLBM1 / tLBM1_History grid1 (old order StokID1 desc). */
export async function listLbm(memberId: number, tab: LbmTab, params: PaginationParams): Promise<PaginatedResult<Penerimaan>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [SCOPE[tab], ...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.StokID1 DESC'] });
	const pageSize = Math.min(500, Math.max(1, params.pageSize || 10));
	const total = n((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n);
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapLbm), total, page, pageSize, totalPages };
}

export async function getLbm(memberId: number, tab: LbmTab, lbmId: number): Promise<Penerimaan | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} AND ${SCOPE[tab]} AND a.StokID1 = @lbmId`, { memberId, lbmId });
	return rows[0] ? mapLbm(rows[0]) : undefined;
}

/* ---- Header --------------------------------------------------------------------------------- */

export interface LbmNew {
	tgl: string;
	prinsipalId: string;
	purchaseOrderId1: number;
	gudangId: string;
	sjSupplier: string;
	keterangan: string;
}

/**
 * Create — the old `New` rule: '01-BELI', LBM ID '-', MANUAL, the member as Cabang Tujuan; the
 * P.O (one the lookup offers for the prinsipal) gives its number, divisi and supplier.
 */
export async function insertLbm(memberId: number, user: string, v: LbmNew): Promise<{ ok: true; lbmId: string } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('user', sql.VarChar(50), user);
		const po = (
			await req()
				.input('prinsipalId', sql.VarChar(25), v.prinsipalId)
				.input('poId', sql.BigInt, v.purchaseOrderId1)
				.query(`${PO_QUERY} AND a.PurchaseOrderID1 = @poId`)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!po) return { ok: false, error: 'Purchase Order tidak tersedia untuk prinsipal ini atau sudah diterima semua.' };
		const gudang = (
			await req()
				.input('gudangId', sql.VarChar(25), v.gudangId)
				.query(`SELECT 1 AS ok FROM dbo.mGudang WHERE MemberID = @memberId AND GudangID = @gudangId AND StatusAktif = 1 AND TipeGudang = 'BAIK-BJ'`)
		).recordset[0];
		if (!gudang) return { ok: false, error: 'Gudang tujuan wajib dipilih dari gudang BAIK-BJ.' };
		const r = await req()
			.input('tgl', sql.Date, v.tgl)
			.input('orderReff', sql.VarChar(25), s(po.OrderID))
			.input('sj', sql.VarChar(25), v.sjSupplier)
			.input('supplierId', sql.VarChar(25), s(po.SupplierID))
			.input('divisiId', sql.VarChar(25), s(po.DivisiID))
			.input('gudangId', sql.VarChar(25), v.gudangId)
			.input('prinsipalId', sql.VarChar(25), v.prinsipalId)
			.input('keterangan', sql.VarChar(100), v.keterangan)
			.input('poId', sql.BigInt, v.purchaseOrderId1)
			.query(
				`DECLARE @out TABLE (id bigint);
				 INSERT INTO dbo.tStok1 (JenisDokumen, OrderID, Tgl, OrderReff, SJSupplier, MemberID, SupplierID, DivisiID, GudangIDTujuan, CabangIDTujuan,
				                         PrinsipalID, Keterangan, StatusOrder, StatusProses, Link_PurchaseOrderID1, UserCreate, DateCreate, UserEdit, DateEdit)
				 OUTPUT INSERTED.StokID1 INTO @out
				 VALUES ('01-BELI', '-', @tgl, @orderReff, @sj, @memberId, @supplierId, @divisiId, @gudangId, @memberId,
				         @prinsipalId, @keterangan, 'MANUAL', 0, @poId, @user, GETDATE(), @user, GETDATE());
				 SELECT id FROM @out;`
			);
		return { ok: true, lbmId: String(r.recordset[0].id) };
	});
}

/** Edit — on the old edit form only No. Surat Jalan and Keterangan change. */
export async function updateLbm(memberId: number, user: string, lbmId: number, sjSupplier: string, keterangan: string): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`UPDATE a SET SJSupplier = @sjSupplier, Keterangan = @keterangan, UserEdit = @user, DateEdit = GETDATE()
		 FROM dbo.tStok1 a WHERE a.MemberID = @memberId AND a.StokID1 = @lbmId AND ${SCOPE.draft};
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, user, lbmId, sjSupplier, keterangan }
	);
	return n(rows[0]?.affected) > 0;
}

/** Delete a draft with its lines (the stock triggers recount the warehouse). */
export async function deleteLbm(memberId: number, lbmId: number): Promise<boolean> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('lbmId', sql.BigInt, lbmId);
		const own = await req().query(`SELECT 1 AS ok FROM dbo.tStok1 a WITH (UPDLOCK) WHERE a.MemberID = @memberId AND a.StokID1 = @lbmId AND ${SCOPE.draft}`);
		if (own.recordset.length === 0) return false;
		await req().query(`DELETE FROM dbo.tStok2 WHERE StokID1 = @lbmId`);
		const r = await req().query(`DELETE FROM dbo.tStok1 WHERE MemberID = @memberId AND StokID1 = @lbmId`);
		return (r.rowsAffected[0] ?? 0) > 0;
	});
}

/**
 * "Approved Dokumen Penerimaan Barang" — sp_Approved_LBM: refuses a receipt without lines, numbers
 * it <Initial>/yyMM/LBM/nnnn (under a lock), approves it and its lines, books the TipeTrans '02'
 * row in tAP_TRANS (totals of the lines, the P.O's PPN and currency, 'LBM - <number>'; its OrderReff
 * '-' as the procedure wrote it — it read the number before giving it) and marks
 * the P.O finished once none of its lines has anything left to receive.
 */
export async function approveLbm(memberId: number, user: string, lbmId: number): Promise<{ ok: true; orderId: string } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('user', sql.VarChar(50), user).input('lbmId', sql.BigInt, lbmId);
		const head = (
			await req().query(
				`SELECT a.OrderID, a.Tgl, a.Link_PurchaseOrderID1, m.InitialMember,
				        (SELECT COUNT(*) FROM dbo.tStok2 x WHERE x.StokID1 = a.StokID1) AS Lines
				 FROM dbo.tStok1 a WITH (UPDLOCK)
				 LEFT JOIN dbo.mMember m ON m.MemberID = a.MemberID
				 WHERE a.MemberID = @memberId AND a.StokID1 = @lbmId AND ${SCOPE.draft}`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!head) return { ok: false, error: 'Penerimaan tidak ditemukan atau sudah diproses.' };
		if (n(head.Lines) <= 0) return { ok: false, error: 'Gagal Proses disebabkan detail item belum ada, periksa kembali.' };

		let orderId = s(head.OrderID) || '-';
		if (orderId === '-') {
			const initial = s(head.InitialMember);
			if (!initial) return { ok: false, error: 'Initial Member belum diisi, nomor LBM tidak bisa dibuat.' };
			const tgl = head.Tgl instanceof Date ? head.Tgl : new Date();
			const key = `${initial}/${String(tgl.getUTCFullYear()).slice(2)}${String(tgl.getUTCMonth() + 1).padStart(2, '0')}/LBM/`;
			const last = (
				await req()
					.input('key', sql.VarChar(25), key)
					.query(`SELECT MAX(OrderID) AS last FROM dbo.tStok1 WITH (UPDLOCK, HOLDLOCK) WHERE MemberID = @memberId AND LEFT(OrderID, LEN(@key)) = @key`)
			).recordset[0]?.last as string | null;
			orderId = key + String(((last ? Number(String(last).slice(-4)) || 0 : 0) + 1) % 10000).padStart(4, '0');
		}
		const r = await req()
			.input('orderId', sql.VarChar(25), orderId)
			.query(
				`UPDATE dbo.tStok1 SET OrderID = @orderId, StatusProses = 1, UserDelete = @user, DateDelete = GETDATE()
				 WHERE MemberID = @memberId AND StokID1 = @lbmId AND StatusProses = 0;
				 SELECT @@ROWCOUNT AS affected;`
			);
		if (n(r.recordset[0]?.affected) !== 1) return { ok: false, error: 'Gagal Proses Approved Dokumen, periksa kembali.' };
		await req().query(`UPDATE dbo.tStok2 SET StatusProses = 1, UserDelete = @user, DateDelete = GETDATE() WHERE StokID1 = @lbmId`);
		await req()
			.input('orderId', sql.VarChar(25), orderId)
			.query(
				`INSERT INTO dbo.tAP_TRANS (MemberID, BuktiID, TipeTrans, Tgl, OrderReff, BuktiReff, PPN, SupplierID, TotalKotor, TotalPotongan, TotalPPN, TotalNetto,
				                            CurrID, CurrRate, CurrRateNew, UserCreate, DateCreate, Keterangan, Link_PurchaseOrderID1)
				 SELECT a.MemberID, @orderId, '02', a.Tgl, '-', a.OrderReff, p.PPN, a.SupplierID,
				        ISNULL(t.Kotor, 0), ISNULL(t.Pot, 0), 0, ISNULL(t.Netto, 0), p.CurrID, 1, 1, @user, GETDATE(), 'LBM - ' + @orderId, a.Link_PurchaseOrderID1
				 FROM dbo.tStok1 a
				 LEFT JOIN dbo.tPurchaseOrder1 p ON p.PurchaseOrderID1 = a.Link_PurchaseOrderID1
				 OUTER APPLY (SELECT SUM(ISNULL(x.Kotor, 0)) AS Kotor, SUM(ISNULL(x.Pot, 0)) AS Pot, SUM(ISNULL(x.Netto, 0)) AS Netto
				              FROM dbo.tStok2 x WHERE x.StokID1 = a.StokID1) t
				 WHERE a.MemberID = @memberId AND a.StokID1 = @lbmId`
			);
		if (head.Link_PurchaseOrderID1 != null) {
			await req()
				.input('poId', sql.BigInt, Number(head.Link_PurchaseOrderID1))
				.query(
					`UPDATE p SET StatusSelesai = 1
					 FROM dbo.tPurchaseOrder1 p
					 WHERE p.PurchaseOrderID1 = @poId AND p.MemberID = @memberId AND p.StatusProses = 1 AND ISNULL(p.StatusSelesai, 0) = 0
					   AND (SELECT SUM(z.Sisa) FROM (SELECT ISNULL(pl.Qty, 0) - ${RECEIVED('pl')} AS Sisa
					                                 FROM dbo.tPurchaseOrder2 pl WHERE pl.PurchaseOrderID1 = p.PurchaseOrderID1) z) <= 0`
				);
		}
		return { ok: true, orderId };
	});
}

/* ---- Lines ---------------------------------------------------------------------------------- */

/** tLBM2 / tLBM11_History grid1 (old order StokID2 desc). */
export async function listLbmLines(memberId: number, lbmId: number): Promise<PenerimaanLine[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT x.StokID2, x.StokID, c.NamaProduk, x.SatKecil, x.Qty, x.Hrg, x.Kotor, x.Pot1, x.Pot2, x.Pot, x.Netto
		 FROM dbo.tStok2 x
		 INNER JOIN dbo.tStok1 a ON a.StokID1 = x.StokID1
		 LEFT JOIN dbo.mProduk c ON c.MemberID = a.MemberID AND c.IDProduk = x.IDProduk
		 WHERE a.MemberID = @memberId AND x.StokID1 = @lbmId
		 ORDER BY x.StokID2 DESC`,
		{ memberId, lbmId }
	);
	return rows.map((r) => ({
		id: String(r.StokID2),
		produkId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		satKecil: s(r.SatKecil),
		qty: n(r.Qty),
		hrg: n(r.Hrg),
		kotor: n(r.Kotor),
		pot1: n(r.Pot1),
		pot2: n(r.Pot2),
		pot: n(r.Pot),
		netto: n(r.Netto)
	}));
}

/**
 * Add a line: one of the P.O lines the lookup offers, for 0 < Qty ≤ what is left to receive (checked
 * under a lock on the P.O line). Price, units and potongan are the P.O line's; Kotor, Potongan and
 * Netto by the old Calculate rule; into the receipt's warehouse, TipeTrans '+'.
 */
export async function addLbmLine(memberId: number, user: string, lbmId: number, poLineId: number, qty: number): Promise<{ ok: true } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () =>
			new sql.Request(tx).input('memberId', sql.Int, memberId).input('user', sql.VarChar(50), user).input('lbmId', sql.BigInt, lbmId).input('poLineId', sql.BigInt, poLineId);
		const head = (
			await req().query(`SELECT a.GudangIDTujuan FROM dbo.tStok1 a WITH (UPDLOCK) WHERE a.MemberID = @memberId AND a.StokID1 = @lbmId AND ${SCOPE.draft}`)
		).recordset[0] as { GudangIDTujuan: string } | undefined;
		if (!head) return { ok: false, error: 'Penerimaan tidak ditemukan atau sudah diproses.' };
		await req().query(`SELECT 1 FROM dbo.tPurchaseOrder2 WITH (UPDLOCK, HOLDLOCK) WHERE PurchaseOrderID2 = @poLineId`);
		const it = (await req().query(`${ITEM_QUERY} AND pl.PurchaseOrderID2 = @poLineId`)).recordset[0] as Record<string, unknown> | undefined;
		if (!it) return { ok: false, error: 'Item P.O ini tidak ada atau sudah diterima semua.' };
		if (qty > n(it.QtySisa)) return { ok: false, error: `Penerimaan Barang > sisa PO (sisa ${num(n(it.QtySisa))}).` };
		const hrg = n(it.HrgKecil);
		const t = computePoLine(qty, hrg, n(it.Pot1), n(it.Pot2), s(it.Pot2_Netto) || 'N');
		await req()
			.input('gudangId', sql.VarChar(25), s(head.GudangIDTujuan))
			.input('idProduk', sql.BigInt, Number(it.IDProduk))
			.input('stokId', sql.VarChar(25), s(it.StokID))
			.input('qty', sql.Decimal(18, 2), qty)
			.input('hrg', sql.Decimal(18, 2), hrg)
			.input('kotor', sql.Decimal(18, 2), t.kotor)
			.input('pot', sql.Decimal(18, 2), t.pot)
			.input('netto', sql.Decimal(18, 2), t.netto)
			.input('isiSedang', sql.Int, n(it.IsiSedang) || 1)
			.input('isiBesar', sql.Int, n(it.IsiBesar) || 1)
			.input('satKecil', sql.VarChar(10), s(it.SatKecil))
			.input('satSedang', sql.VarChar(10), s(it.SatSedang))
			.input('satBesar', sql.VarChar(10), s(it.SatBesar))
			.input('hrgSedang', sql.Decimal(18, 2), n(it.HrgSedang))
			.input('hrgBesar', sql.Decimal(18, 2), n(it.HrgBesar))
			.input('pot1', sql.Decimal(6, 2), n(it.Pot1))
			.input('pot2', sql.Decimal(6, 2), n(it.Pot2))
			.input('pot1n', sql.VarChar(1), s(it.Pot1_Netto) || 'N')
			.input('pot2n', sql.VarChar(1), s(it.Pot2_Netto) || 'N')
			.query(
				`INSERT INTO dbo.tStok2 (StokID1, MemberID, GudangID, IDProduk, StokID, Qty, Hrg, Pot, Kotor, Netto, Qty1, Qty2, Qty3, IsiSedang, IsiBesar,
				        SatKecil, SatSedang, SatBesar, HrgKecil, HrgSedang, HrgBesar, Pot1, Pot2, Pot1_Netto, Pot2_Netto, TipeTrans, StatusProses,
				        UserCreate, DateCreate, UserEdit, DateEdit, Link_PurchaseOrderID2)
				 VALUES (@lbmId, @memberId, @gudangId, @idProduk, @stokId, @qty, @hrg, @pot, @kotor, @netto, 0, 0, @qty, @isiSedang, @isiBesar,
				        @satKecil, @satSedang, @satBesar, @hrg, @hrgSedang, @hrgBesar, @pot1, @pot2, @pot1n, @pot2n, '+', 0,
				        @user, GETDATE(), @user, GETDATE(), @poLineId)`
			);
		return { ok: true };
	});
}

export async function deleteLbmLine(memberId: number, lbmId: number, lineId: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`DELETE x FROM dbo.tStok2 x INNER JOIN dbo.tStok1 a ON a.StokID1 = x.StokID1
		 WHERE x.StokID2 = @lineId AND x.StokID1 = @lbmId AND a.MemberID = @memberId AND ${SCOPE.draft};
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, lbmId, lineId }
	);
	return n(rows[0]?.affected) > 0;
}
