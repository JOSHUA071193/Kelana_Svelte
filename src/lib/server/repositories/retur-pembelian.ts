import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { computeReturLine, type Option, type Retur, type ReturLine, type ReturPo, type ReturProduk, type ReturTab } from '$lib/types/retur-pembelian';

/** Pengeluaran Retur Pembelian — see $lib/types/retur-pembelian. Every statement is scoped to the member. */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const num = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });

const JENIS = `'51-RETUR BELI'`;

/* ---- Lookups -------------------------------------------------------------------------------- */

/**
 * ddw_mPrinsipal, ddw_mDivisi and the warehouses. The old ddw_gudang_bj_retur offered only
 * RETUR-BJ warehouses (this member has none, so only the P.O's prinsipal warehouse could be used);
 * here every active warehouse of the member can be the source.
 */
export async function getReturLookups(memberId: number): Promise<{ prinsipal: Option[]; divisi: Option[]; gudang: Option[] }> {
	const [prinsipal, divisi, gudang] = await Promise.all([
		queryWith<Record<string, unknown>>(`SELECT PrinsipalID, NamaPrinsipal FROM dbo.mPrinsipal WHERE MemberID = @memberId ORDER BY PrinsipalID`, { memberId }),
		queryWith<Record<string, unknown>>(`SELECT DivisiID, NamaDivisi FROM dbo.mDivisi WHERE MemberID = @memberId ORDER BY DivisiID`, { memberId }),
		queryWith<Record<string, unknown>>(`SELECT GudangID, NamaGudang FROM dbo.mGudang WHERE MemberID = @memberId AND StatusAktif = 1 ORDER BY GudangID`, { memberId })
	]);
	return {
		prinsipal: prinsipal.map((r) => ({ value: s(r.PrinsipalID), label: s(r.NamaPrinsipal) })),
		divisi: divisi.map((r) => ({ value: s(r.DivisiID), label: s(r.NamaDivisi) })),
		gudang: gudang.map((r) => ({ value: s(r.GudangID), label: s(r.NamaGudang) }))
	};
}

/** sp_retrieve_PurchaseOrder_LBK for one prinsipal (the old lookup's context field). */
const PO_QUERY = `SELECT a.PurchaseOrderID1, a.OrderID, a.Tgl, a.SupplierID, b.NamaSupplier, a.CurrID, a.OrderReff, a.DivisiID, a.Keterangan,
	ISNULL((SELECT SUM(x.Netto) FROM dbo.tPurchaseOrder2 x WHERE x.PurchaseOrderID1 = a.PurchaseOrderID1), 0) AS TotalNilai,
	g.GudangID, g.NamaGudang
	FROM dbo.tPurchaseOrder1 a
	INNER JOIN dbo.mSupplier b ON b.MemberID = a.MemberID AND b.SupplierID = a.SupplierID
	LEFT JOIN dbo.mPrinsipal p ON p.MemberID = a.MemberID AND p.PrinsipalID = a.PrinsipalID
	LEFT JOIN dbo.mGudang g ON g.MemberID = p.MemberID AND g.GudangID = p.GudangID
	WHERE a.MemberID = @memberId AND a.PrinsipalID = @prinsipalId AND a.StatusProses = 1`;

const mapPo = (r: Record<string, unknown>): ReturPo => ({
	purchaseOrderId1: String(r.PurchaseOrderID1),
	orderId: s(r.OrderID),
	tgl: isoDate(r.Tgl),
	supplierId: s(r.SupplierID),
	namaSupplier: s(r.NamaSupplier),
	orderReff: s(r.OrderReff),
	divisiId: s(r.DivisiID),
	keterangan: s(r.Keterangan),
	currId: s(r.CurrID),
	totalNilai: num(n(r.TotalNilai)),
	gudangId: s(r.GudangID),
	namaGudang: s(r.NamaGudang)
});

export async function listReturPo(memberId: number, prinsipalId: string): Promise<ReturPo[]> {
	const rows = await queryWith<Record<string, unknown>>(`${PO_QUERY} ORDER BY a.PurchaseOrderID1 DESC`, { memberId, prinsipalId });
	return rows.map(mapPo);
}

/**
 * ddw_mProduk_by_Divisi_dan_Prinsipal for a draft return: the active products of its divisi and
 * prinsipal, with their stock in the return's warehouse (the old lookup always showed G01).
 */
const PRODUK_QUERY = `SELECT p.IDProduk, p.ProdukID, p.NamaProduk, p.SatBesar, p.SatSedang, p.SatKecil, ISNULL(p.IsiBesar, 1) AS IsiBesar,
	ISNULL(p.IsiSedang, 1) AS IsiSedang, ISNULL(p.HargaBeli, 0) AS HargaBeli, ISNULL(g.QtyAkhir, 0) AS QtyAkhir
	FROM dbo.tStok1 h
	INNER JOIN dbo.mProduk p ON p.MemberID = h.MemberID AND p.DivisiID = h.DivisiID AND p.PrinsipalID = h.PrinsipalID AND p.StatusAktif = 1
	LEFT JOIN dbo.mProduk_AkhirGudang g ON g.MemberID = h.MemberID AND g.GudangID = h.GudangIDAsal AND g.IDProduk = p.IDProduk
	WHERE h.MemberID = @memberId AND h.StokID1 = @returId AND h.JenisDokumen = ${JENIS} AND h.StatusProses = 0`;

export async function listReturProduk(memberId: number, returId: number): Promise<ReturProduk[]> {
	const rows = await queryWith<Record<string, unknown>>(`${PRODUK_QUERY} ORDER BY p.ProdukID`, { memberId, returId });
	return rows.map((r) => ({
		idProduk: String(r.IDProduk),
		produkId: s(r.ProdukID),
		namaProduk: s(r.NamaProduk),
		satBesar: s(r.SatBesar),
		satKecil: s(r.SatKecil),
		isiBesar: String(n(r.IsiBesar) || 1),
		hargaBeli: String(n(r.HargaBeli)),
		qtyAkhir: String(n(r.QtyAkhir)),
		hrgText: num(n(r.HargaBeli)),
		akhirText: num(n(r.QtyAkhir))
	}));
}

/* ---- List ----------------------------------------------------------------------------------- */

const SCOPE: Record<ReturTab, string> = {
	draft: `a.JenisDokumen = ${JENIS} AND a.StatusProses = 0`,
	history: `a.JenisDokumen = ${JENIS} AND a.StatusProses = 1`
};

const FROM = `FROM dbo.tStok1 a
	INNER JOIN dbo.mSupplier b ON b.MemberID = a.MemberID AND b.SupplierID = a.SupplierID
	LEFT JOIN dbo.mPrinsipal c ON c.MemberID = a.MemberID AND c.PrinsipalID = a.PrinsipalID
	LEFT JOIN dbo.mGudang d ON d.MemberID = a.MemberID AND d.GudangID = a.GudangIDAsal
	OUTER APPLY (SELECT SUM(ISNULL(x.Qty, 0)) AS TotalQty, SUM(ISNULL(x.Kotor, 0)) AS TotalKotor, SUM(ISNULL(x.Netto, 0)) AS TotalNetto
	             FROM dbo.tStok2 x WHERE x.StokID1 = a.StokID1) e
	WHERE a.MemberID = @memberId`;

const COLUMN_MAP: SqlColumnMap = {
	orderId: 'a.OrderID',
	tgl: 'a.Tgl',
	orderReff: 'a.OrderReff',
	namaPrinsipal: 'c.NamaPrinsipal',
	namaSupplier: 'b.NamaSupplier',
	gudangId: 'a.GudangIDAsal',
	keterangan: 'a.Keterangan',
	totalQty: 'e.TotalQty',
	totalNetto: 'e.TotalNetto'
};
const SEARCH = ['a.OrderID', 'a.OrderReff', 'c.NamaPrinsipal', 'b.NamaSupplier', 'a.GudangIDAsal', 'a.Keterangan'];

const SELECT = `a.StokID1, a.OrderID, a.Tgl, a.OrderReff, a.Link_PurchaseOrderID1, a.PrinsipalID, c.NamaPrinsipal, a.SupplierID, b.NamaSupplier,
	a.DivisiID, a.GudangIDAsal, d.NamaGudang, a.Keterangan,
	ISNULL(e.TotalQty, 0) AS TotalQty, ISNULL(e.TotalKotor, 0) AS TotalKotor, ISNULL(e.TotalNetto, 0) AS TotalNetto`;

function mapRetur(r: Record<string, unknown>): Retur {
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
		divisiId: s(r.DivisiID),
		gudangId: s(r.GudangIDAsal),
		namaGudang: s(r.NamaGudang),
		keterangan: s(r.Keterangan),
		totalQty: n(r.TotalQty),
		totalKotor: n(r.TotalKotor),
		totalNetto: n(r.TotalNetto)
	};
}

/** tLBK1 / tLBK1_History grid1 (old order StokID1 desc). */
export async function listRetur(memberId: number, tab: ReturTab, params: PaginationParams): Promise<PaginatedResult<Retur>> {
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
	return { rows: rows.map(mapRetur), total, page, pageSize, totalPages };
}

export async function getRetur(memberId: number, tab: ReturTab, returId: number): Promise<Retur | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} AND ${SCOPE[tab]} AND a.StokID1 = @returId`, { memberId, returId });
	return rows[0] ? mapRetur(rows[0]) : undefined;
}

/* ---- Header --------------------------------------------------------------------------------- */

export interface ReturNew {
	tgl: string;
	prinsipalId: string;
	purchaseOrderId1: number;
	divisiId: string;
	gudangId: string;
	keterangan: string;
}

/**
 * Create — the old `New` rule: '51-RETUR BELI', LBK ID '-', MANUAL, the member as Cabang Awal; the
 * P.O (one of the prinsipal's processed P.O's) gives its number and supplier.
 */
export async function insertRetur(memberId: number, user: string, v: ReturNew): Promise<{ ok: true; returId: string } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('user', sql.VarChar(50), user);
		const po = (
			await req()
				.input('prinsipalId', sql.VarChar(25), v.prinsipalId)
				.input('poId', sql.BigInt, v.purchaseOrderId1)
				.query(`${PO_QUERY} AND a.PurchaseOrderID1 = @poId`)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!po) return { ok: false, error: 'Purchase Order tidak tersedia untuk prinsipal ini.' };
		const ok = (
			await req()
				.input('gudangId', sql.VarChar(25), v.gudangId)
				.input('divisiId', sql.VarChar(25), v.divisiId)
				.query(
					`SELECT (SELECT COUNT(*) FROM dbo.mGudang WHERE MemberID = @memberId AND GudangID = @gudangId AND StatusAktif = 1) AS g,
					        (SELECT COUNT(*) FROM dbo.mDivisi WHERE MemberID = @memberId AND DivisiID = @divisiId) AS d`
				)
		).recordset[0] as { g: number; d: number };
		if (!ok.g) return { ok: false, error: 'Gudang asal (Dikeluarkan Dari) wajib dipilih.' };
		if (!ok.d) return { ok: false, error: 'Divisi wajib dipilih.' };
		const r = await req()
			.input('tgl', sql.Date, v.tgl)
			.input('orderReff', sql.VarChar(25), s(po.OrderID))
			.input('supplierId', sql.VarChar(25), s(po.SupplierID))
			.input('divisiId', sql.VarChar(25), v.divisiId)
			.input('gudangId', sql.VarChar(25), v.gudangId)
			.input('prinsipalId', sql.VarChar(25), v.prinsipalId)
			.input('keterangan', sql.VarChar(100), v.keterangan)
			.input('poId', sql.BigInt, v.purchaseOrderId1)
			.query(
				`DECLARE @out TABLE (id bigint);
				 INSERT INTO dbo.tStok1 (JenisDokumen, OrderID, Tgl, OrderReff, MemberID, SupplierID, DivisiID, GudangIDAsal, CabangIDAwal,
				                         PrinsipalID, Keterangan, StatusOrder, StatusProses, Link_PurchaseOrderID1, UserCreate, DateCreate, UserEdit, DateEdit)
				 OUTPUT INSERTED.StokID1 INTO @out
				 VALUES (${JENIS}, '-', @tgl, @orderReff, @memberId, @supplierId, @divisiId, @gudangId, @memberId,
				         @prinsipalId, @keterangan, 'MANUAL', 0, @poId, @user, GETDATE(), @user, GETDATE());
				 SELECT id FROM @out;`
			);
		return { ok: true, returId: String(r.recordset[0].id) };
	});
}

/** Edit — on the old edit form only Keterangan changes. */
export async function updateRetur(memberId: number, user: string, returId: number, keterangan: string): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`UPDATE a SET Keterangan = @keterangan, UserEdit = @user, DateEdit = GETDATE()
		 FROM dbo.tStok1 a WHERE a.MemberID = @memberId AND a.StokID1 = @returId AND ${SCOPE.draft};
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, user, returId, keterangan }
	);
	return n(rows[0]?.affected) > 0;
}

/** Delete a draft with its lines. */
export async function deleteRetur(memberId: number, returId: number): Promise<boolean> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('returId', sql.BigInt, returId);
		const own = await req().query(`SELECT 1 AS ok FROM dbo.tStok1 a WITH (UPDLOCK) WHERE a.MemberID = @memberId AND a.StokID1 = @returId AND ${SCOPE.draft}`);
		if (own.recordset.length === 0) return false;
		await req().query(`DELETE FROM dbo.tStok2 WHERE StokID1 = @returId`);
		const r = await req().query(`DELETE FROM dbo.tStok1 WHERE MemberID = @memberId AND StokID1 = @returId`);
		return (r.rowsAffected[0] ?? 0) > 0;
	});
}

/**
 * "Approved Dokumen Pengeluaran Retur Barang" — sp_Approved_LBK: refuses a return without lines,
 * numbers it <Initial>/yyMM/LBK/nnnn (under a lock), approves it and its lines, and books the
 * TipeTrans '52' row in tAP_TRANS: the lines' totals, the P.O's PPN and currency, BuktiReff the P.O
 * number, 'LBK - <number>', OrderReff '-' (the procedure read the number before giving it).
 */
export async function approveRetur(memberId: number, user: string, returId: number): Promise<{ ok: true; orderId: string } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('user', sql.VarChar(50), user).input('returId', sql.BigInt, returId);
		const head = (
			await req().query(
				`SELECT a.OrderID, a.Tgl, m.InitialMember, (SELECT COUNT(*) FROM dbo.tStok2 x WHERE x.StokID1 = a.StokID1) AS Lines
				 FROM dbo.tStok1 a WITH (UPDLOCK)
				 LEFT JOIN dbo.mMember m ON m.MemberID = a.MemberID
				 WHERE a.MemberID = @memberId AND a.StokID1 = @returId AND ${SCOPE.draft}`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!head) return { ok: false, error: 'Retur tidak ditemukan atau sudah diproses.' };
		if (n(head.Lines) <= 0) return { ok: false, error: 'Gagal Proses disebabkan detail item belum ada, periksa kembali.' };

		const reffBefore = s(head.OrderID) || '-';
		let orderId = reffBefore;
		if (orderId === '-') {
			const initial = s(head.InitialMember);
			if (!initial) return { ok: false, error: 'Initial Member belum diisi, nomor LBK tidak bisa dibuat.' };
			const tgl = head.Tgl instanceof Date ? head.Tgl : new Date();
			const key = `${initial}/${String(tgl.getUTCFullYear()).slice(2)}${String(tgl.getUTCMonth() + 1).padStart(2, '0')}/LBK/`;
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
				 WHERE MemberID = @memberId AND StokID1 = @returId AND StatusProses = 0;
				 SELECT @@ROWCOUNT AS affected;`
			);
		if (n(r.recordset[0]?.affected) !== 1) return { ok: false, error: 'Gagal Proses Approved Dokumen, periksa kembali.' };
		await req().query(`UPDATE dbo.tStok2 SET StatusProses = 1, UserDelete = @user, DateDelete = GETDATE() WHERE StokID1 = @returId`);
		await req()
			.input('orderId', sql.VarChar(25), orderId)
			.input('reff', sql.VarChar(25), reffBefore)
			.query(
				`INSERT INTO dbo.tAP_TRANS (MemberID, BuktiID, TipeTrans, Tgl, OrderReff, BuktiReff, PPN, SupplierID, TotalKotor, TotalPotongan, TotalPPN, TotalNetto,
				                            CurrID, CurrRate, CurrRateNew, UserCreate, DateCreate, Keterangan, Link_PurchaseOrderID1)
				 SELECT a.MemberID, @orderId, '52', a.Tgl, @reff, a.OrderReff, p.PPN, a.SupplierID,
				        ISNULL(t.Kotor, 0), ISNULL(t.Pot, 0), 0, ISNULL(t.Netto, 0), p.CurrID, 1, 1, @user, GETDATE(), 'LBK - ' + @orderId, a.Link_PurchaseOrderID1
				 FROM dbo.tStok1 a
				 LEFT JOIN dbo.tPurchaseOrder1 p ON p.PurchaseOrderID1 = a.Link_PurchaseOrderID1
				 OUTER APPLY (SELECT SUM(ISNULL(x.Kotor, 0)) AS Kotor, SUM(ISNULL(x.Pot, 0)) AS Pot, SUM(ISNULL(x.Netto, 0)) AS Netto
				              FROM dbo.tStok2 x WHERE x.StokID1 = a.StokID1) t
				 WHERE a.MemberID = @memberId AND a.StokID1 = @returId`
			);
		return { ok: true, orderId };
	});
}

/* ---- Lines ---------------------------------------------------------------------------------- */

/** tLBK2 / tLBK11_History grid1 (old order StokID2 desc). */
export async function listReturLines(memberId: number, returId: number): Promise<ReturLine[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT x.StokID2, x.GudangID, x.StokID, c.NamaProduk, x.SatBesar, x.HrgBesar, x.IsiBesar, x.SatKecil, x.Qty, x.Hrg, x.Kotor, x.Pot1, x.Pot2, x.Pot, x.Netto
		 FROM dbo.tStok2 x
		 INNER JOIN dbo.tStok1 a ON a.StokID1 = x.StokID1
		 LEFT JOIN dbo.mProduk c ON c.MemberID = a.MemberID AND c.IDProduk = x.IDProduk
		 WHERE a.MemberID = @memberId AND x.StokID1 = @returId AND a.JenisDokumen = ${JENIS}
		 ORDER BY x.StokID2 DESC`,
		{ memberId, returId }
	);
	return rows.map((r) => ({
		id: String(r.StokID2),
		gudangId: s(r.GudangID),
		produkId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		satBesar: s(r.SatBesar),
		hrgBesar: n(r.HrgBesar),
		isiBesar: n(r.IsiBesar),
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
 * Add a line (tLBK2 createForm1): a product the lookup offers, Qty Besar / Qty Kecil and Harga
 * Besar; the old Calculate rule gives Harga Kecil, Qty, Kotor and Netto. Out of the return's
 * warehouse, TipeTrans '-', no P.O line link, no potongan.
 */
export async function addReturLine(
	memberId: number,
	user: string,
	returId: number,
	v: { idProduk: number; qty1: number; qty3: number; hrgBesar: number }
): Promise<{ ok: true } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () =>
			new sql.Request(tx).input('memberId', sql.Int, memberId).input('user', sql.VarChar(50), user).input('returId', sql.BigInt, returId).input('idProduk', sql.BigInt, v.idProduk);
		const head = (
			await req().query(`SELECT a.GudangIDAsal FROM dbo.tStok1 a WITH (UPDLOCK) WHERE a.MemberID = @memberId AND a.StokID1 = @returId AND ${SCOPE.draft}`)
		).recordset[0] as { GudangIDAsal: string } | undefined;
		if (!head) return { ok: false, error: 'Retur tidak ditemukan atau sudah diproses.' };
		const p = (await req().query(`${PRODUK_QUERY} AND p.IDProduk = @idProduk`)).recordset[0] as Record<string, unknown> | undefined;
		if (!p) return { ok: false, error: 'Produk tidak tersedia untuk divisi dan prinsipal retur ini.' };
		const isiBesar = n(p.IsiBesar) || 1;
		const isiSedang = n(p.IsiSedang) || 1;
		const t = computeReturLine(v.qty1, v.qty3, v.hrgBesar, isiBesar);
		if (t.qty <= 0) return { ok: false, error: 'Total Qty harus lebih dari 0.' };
		await req()
			.input('gudangId', sql.VarChar(25), s(head.GudangIDAsal))
			.input('stokId', sql.VarChar(25), s(p.ProdukID))
			.input('qty', sql.Decimal(14, 2), t.qty)
			.input('hrg', sql.Decimal(14, 2), t.hrgKecil)
			.input('kotor', sql.Decimal(14, 2), t.kotor)
			.input('netto', sql.Decimal(14, 2), t.netto)
			.input('qty1', sql.Decimal(14, 2), v.qty1)
			.input('qty3', sql.Decimal(14, 2), v.qty3)
			.input('isiSedang', sql.Int, isiSedang)
			.input('isiBesar', sql.Int, isiBesar)
			.input('satKecil', sql.VarChar(10), s(p.SatKecil))
			.input('satSedang', sql.VarChar(10), s(p.SatSedang))
			.input('satBesar', sql.VarChar(10), s(p.SatBesar))
			.input('hrgSedang', sql.Decimal(14, 2), Math.round(t.hrgKecil * isiSedang * 100) / 100)
			.input('hrgBesar', sql.Decimal(14, 2), v.hrgBesar)
			.query(
				`INSERT INTO dbo.tStok2 (StokID1, MemberID, GudangID, IDProduk, StokID, Qty, Hrg, Pot, Kotor, Netto, Qty1, Qty2, Qty3, IsiSedang, IsiBesar,
				        SatKecil, SatSedang, SatBesar, HrgKecil, HrgSedang, HrgBesar, Pot1, Pot2, Pot1_Netto, Pot2_Netto, TipeTrans, StatusProses,
				        UserCreate, DateCreate, UserEdit, DateEdit, Link_PurchaseOrderID2)
				 VALUES (@returId, @memberId, @gudangId, @idProduk, @stokId, @qty, @hrg, 0, @kotor, @netto, @qty1, 0, @qty3, @isiSedang, @isiBesar,
				        @satKecil, @satSedang, @satBesar, @hrg, @hrgSedang, @hrgBesar, 0, 0, 'N', 'N', '-', 0,
				        @user, GETDATE(), @user, GETDATE(), 0)`
			);
		return { ok: true };
	});
}

export async function deleteReturLine(memberId: number, returId: number, lineId: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`DELETE x FROM dbo.tStok2 x INNER JOIN dbo.tStok1 a ON a.StokID1 = x.StokID1
		 WHERE x.StokID2 = @lineId AND x.StokID1 = @returId AND a.MemberID = @memberId AND ${SCOPE.draft};
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, returId, lineId }
	);
	return n(rows[0]?.affected) > 0;
}
