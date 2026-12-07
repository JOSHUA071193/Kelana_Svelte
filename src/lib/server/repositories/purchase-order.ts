import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { computePoLine, type PoLine, type PoPinkOption, type PoTab, type PurchaseOrder } from '$lib/types/purchase-order';

/**
 * Generate Purchase Order — see $lib/types/purchase-order. Every statement is scoped to the
 * member, and (both tabs, as the old grids' `UserCreate = @BusinessRules_UserName` filter) to the
 * user who made the P.O. The old joins left the member out in places (mPrinsipal, the PO Pink
 * lookup, the copied lines were even written as member 1); here they all carry it.
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');

/* ---- P.O list ------------------------------------------------------------------------------- */

const SCOPE: Record<PoTab, string> = {
	draft: `a.StatusProses = 0 AND a.StatusOrder = 'MANUAL' AND a.UserCreate = @user`,
	history: `a.StatusProses = 1 AND a.StatusOrder = 'MANUAL' AND a.UserCreate = @user`
};

const FROM = `FROM dbo.tPurchaseOrder1 a
	INNER JOIN dbo.mSupplier b WITH (NOLOCK) ON b.MemberID = a.MemberID AND b.SupplierID = a.SupplierID
	LEFT JOIN dbo.mPrinsipal c WITH (NOLOCK) ON c.MemberID = a.MemberID AND c.PrinsipalID = a.PrinsipalID
	LEFT JOIN dbo.mDivisi d WITH (NOLOCK) ON d.MemberID = a.MemberID AND d.DivisiID = a.DivisiID
	OUTER APPLY (SELECT SUM(ISNULL(x.Qty, 0)) AS TotalQty, SUM(ISNULL(x.Kotor, 0)) AS TotalKotor,
	                    SUM(ISNULL(x.Pot, 0)) AS TotalPotongan, SUM(ISNULL(x.Netto, 0)) AS TotalNetto
	             FROM dbo.tPurchaseOrder2 x WHERE x.PurchaseOrderID1 = a.PurchaseOrderID1) e
	WHERE a.MemberID = @memberId`;

/** History's Total Netto includes Biaya Impor, as the old History grid; the draft one does not. */
const netto = (tab: PoTab) => (tab === 'history' ? 'ISNULL(e.TotalNetto, 0) + ISNULL(a.BiayaImpor, 0)' : 'ISNULL(e.TotalNetto, 0)');

const columnMap = (tab: PoTab): SqlColumnMap => ({
	orderId: 'a.OrderID',
	tgl: 'a.Tgl',
	kodePo: 'a.KodePO',
	orderReff: 'a.OrderReff',
	namaDivisi: 'd.NamaDivisi',
	namaSupplier: 'b.NamaSupplier',
	namaPrinsipal: 'c.NamaPrinsipal',
	currId: 'a.CurrID',
	keterangan: 'a.Keterangan',
	totalQty: 'ISNULL(e.TotalQty, 0)',
	totalKotor: 'ISNULL(e.TotalKotor, 0)',
	totalPotongan: 'ISNULL(e.TotalPotongan, 0)',
	biayaImpor: 'ISNULL(a.BiayaImpor, 0)',
	totalNetto: netto(tab)
});
const SEARCH = ['a.OrderID', 'a.OrderReff', 'a.KodePO', 'b.NamaSupplier', 'c.NamaPrinsipal', 'a.Keterangan'];

const select = (tab: PoTab) => `a.PurchaseOrderID1, a.OrderID, a.Tgl, a.KodePO, a.OrderReff, a.Link_PraPOID1, a.SupplierID, b.NamaSupplier,
	a.PrinsipalID, c.NamaPrinsipal, a.DivisiID, d.NamaDivisi, a.CurrID, a.PPN, a.POT, a.BiayaImpor, a.Keterangan,
	ISNULL(e.TotalQty, 0) AS TotalQty, ISNULL(e.TotalKotor, 0) AS TotalKotor, ISNULL(e.TotalPotongan, 0) AS TotalPotongan,
	${netto(tab)} AS TotalNetto`;

function mapPo(r: Record<string, unknown>): PurchaseOrder {
	return {
		id: String(r.PurchaseOrderID1),
		orderId: s(r.OrderID),
		tgl: isoDate(r.Tgl),
		kodePo: s(r.KodePO),
		orderReff: s(r.OrderReff),
		linkPraPoId: r.Link_PraPOID1 == null ? '' : String(r.Link_PraPOID1),
		supplierId: s(r.SupplierID),
		namaSupplier: s(r.NamaSupplier),
		prinsipalId: s(r.PrinsipalID),
		namaPrinsipal: s(r.NamaPrinsipal),
		divisiId: s(r.DivisiID),
		namaDivisi: s(r.NamaDivisi),
		currId: s(r.CurrID),
		ppn: n(r.PPN),
		pot: n(r.POT),
		biayaImpor: n(r.BiayaImpor),
		keterangan: s(r.Keterangan),
		totalQty: n(r.TotalQty),
		totalKotor: n(r.TotalKotor),
		totalPotongan: n(r.TotalPotongan),
		totalNetto: n(r.TotalNetto)
	};
}

/** tPurchaseOrder1 / tPurchaseOrder1_History grid1 (old order PurchaseOrderID1 desc). */
export async function listPo(memberId: number, user: string, tab: PoTab, params: PaginationParams): Promise<PaginatedResult<PurchaseOrder>> {
	const map = columnMap(tab);
	const filter = buildFilterSql(params.filters, map);
	const clauses = [SCOPE[tab], ...filter.clauses];
	const bound: Record<string, unknown> = { memberId, user, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.PurchaseOrderID1 DESC'] });

	const pageSize = Math.min(500, Math.max(1, params.pageSize || 10));
	const total = n((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n);
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${select(tab)} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapPo), total, page, pageSize, totalPages };
}

/** One P.O as the tab shows it, or undefined when it is not there (not the user's, moved on, gone). */
export async function getPo(memberId: number, user: string, tab: PoTab, poId: number): Promise<PurchaseOrder | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${select(tab)} ${FROM} AND ${SCOPE[tab]} AND a.PurchaseOrderID1 = @poId`, {
		memberId,
		user,
		poId
	});
	return rows[0] ? mapPo(rows[0]) : undefined;
}

/* ---- PO Pink lookup (ddw_list_Purchase_PO_Pink) ---------------------------------------------- */

/**
 * The member's processed PO Pinks (StatusProses 1) with some quantity, that no P.O uses yet, with
 * the supplier of their prinsipal (and its currency); newest first.
 */
const PINK = `FROM dbo.tPraPurchaseOrder1 a
	LEFT JOIN dbo.mCustomer b ON b.MemberID = a.MemberID AND b.CustomerID = a.CustomerID
	LEFT JOIN dbo.mPrinsipal c ON c.MemberID = a.MemberID AND c.PrinsipalID = a.PrinsipalID
	OUTER APPLY (SELECT TOP 1 d.SupplierID, d.NamaSupplier, d.CurrID FROM dbo.mSupplier d
	             WHERE d.MemberID = a.MemberID AND d.PrinsipalID = a.PrinsipalID ORDER BY d.SupplierID) d
	WHERE a.MemberID = @memberId AND a.StatusProses = 1
	  AND NOT EXISTS (SELECT 1 FROM dbo.tPurchaseOrder1 e WHERE e.Link_PraPOID1 = a.PraPOID1)
	  AND (SELECT SUM(ISNULL(f.Qty, 0)) FROM dbo.tPraPurchaseOrder2 f WHERE f.PraPOID1 = a.PraPOID1) > 0`;

export async function listPoPink(memberId: number): Promise<PoPinkOption[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.PraPOID1, a.Tanggal, a.OrderID, a.JenisTransaksi, b.CustomerName, a.PrinsipalID, c.NamaPrinsipal, d.SupplierID, d.NamaSupplier, d.CurrID
		 ${PINK} ORDER BY a.Tanggal DESC, a.PraPOID1 DESC`,
		{ memberId }
	);
	return rows.map((r) => ({
		praPoId: String(r.PraPOID1),
		tanggal: isoDate(r.Tanggal),
		orderId: s(r.OrderID),
		jenisTransaksi: s(r.JenisTransaksi),
		customerName: s(r.CustomerName),
		prinsipalId: s(r.PrinsipalID),
		namaPrinsipal: s(r.NamaPrinsipal),
		supplierId: s(r.SupplierID),
		namaSupplier: s(r.NamaSupplier),
		currId: s(r.CurrID)
	}));
}

/* ---- Header --------------------------------------------------------------------------------- */

export interface PoHeader {
	kodePo: string;
	ppn: number;
	pot: number;
	keterangan: string;
}

/**
 * Create — the old `New` and `Insert` rules: a MANUAL draft numbered '-', from the PO Pink, with
 * its supplier / prinsipal / currency, the member's first divisi, Biaya Impor 0; then the PO
 * Pink's lines, each at the product's Harga Beli (Kotor = Netto = Qty × Harga Beli).
 */
export async function insertPo(
	memberId: number,
	user: string,
	praPoId: number,
	tgl: string,
	h: PoHeader
): Promise<{ ok: true; poId: string } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('user', sql.VarChar(50), user).input('praPoId', sql.BigInt, praPoId);
		const pink = (
			await req().query(
				`SELECT a.OrderID, a.PrinsipalID, d.SupplierID, d.CurrID,
				        (SELECT MIN(DivisiID) FROM dbo.mDivisi WHERE MemberID = @memberId) AS DivisiID
				 FROM dbo.tPraPurchaseOrder1 a WITH (UPDLOCK)
				 OUTER APPLY (SELECT TOP 1 d.SupplierID, d.CurrID FROM dbo.mSupplier d
				              WHERE d.MemberID = a.MemberID AND d.PrinsipalID = a.PrinsipalID ORDER BY d.SupplierID) d
				 WHERE a.MemberID = @memberId AND a.PraPOID1 = @praPoId AND a.StatusProses = 1
				   AND NOT EXISTS (SELECT 1 FROM dbo.tPurchaseOrder1 e WITH (UPDLOCK, HOLDLOCK) WHERE e.Link_PraPOID1 = a.PraPOID1)`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!pink) return { ok: false, error: 'PO Pink tidak tersedia atau sudah dipakai P.O lain.' };
		if (!s(pink.SupplierID)) return { ok: false, error: 'Prinsipal PO Pink ini belum punya Supplier.' };

		const head = await req()
			.input('tgl', sql.Date, tgl)
			.input('orderReff', sql.VarChar(25), s(pink.OrderID).toUpperCase().slice(0, 25))
			.input('kodePo', sql.VarChar(10), h.kodePo)
			.input('supplierId', sql.VarChar(25), s(pink.SupplierID))
			.input('divisiId', sql.VarChar(25), s(pink.DivisiID))
			.input('ppn', sql.Decimal(5, 2), h.ppn)
			.input('pot', sql.Decimal(5, 2), h.pot)
			.input('prinsipalId', sql.VarChar(25), s(pink.PrinsipalID))
			.input('keterangan', sql.VarChar(100), h.keterangan)
			.input('currId', sql.VarChar(6), s(pink.CurrID) || 'RP')
			.query(
				`DECLARE @out TABLE (id bigint);
				 INSERT INTO dbo.tPurchaseOrder1 (OrderID, Tgl, OrderReff, KodePO, MemberID, SupplierID, DivisiID, PPN, POT, PrinsipalID, Keterangan,
				                                  BiayaImpor, StatusOrder, StatusProses, CurrID, Link_PraPOID1, UserCreate, DateCreate, UserEdit, DateEdit)
				 OUTPUT INSERTED.PurchaseOrderID1 INTO @out
				 VALUES ('-', @tgl, @orderReff, @kodePo, @memberId, @supplierId, @divisiId, @ppn, @pot, @prinsipalId, @keterangan,
				         0, 'MANUAL', 0, @currId, @praPoId, @user, GETDATE(), @user, GETDATE());
				 SELECT id FROM @out;`
			);
		const poId = Number(head.recordset[0].id);
		await req()
			.input('poId', sql.BigInt, poId)
			.query(
				`INSERT INTO dbo.tPurchaseOrder2 (PurchaseOrderID1, MemberID, IDProduk, StokID, Qty, Hrg, Pot, Kotor, Netto, Qty1, Qty2, Qty3,
				        IsiSedang, IsiBesar, SatKecil, SatSedang, SatBesar, HrgKecil, HrgSedang, HrgBesar,
				        Pot1, Pot2, Pot1_Netto, Pot2_Netto, UserCreate, DateCreate)
				 SELECT @poId, @memberId, a.IDProduk, a.StokID, a.Qty, ISNULL(b.HargaBeli, 0), 0,
				        ROUND(ISNULL(a.Qty, 0) * ISNULL(b.HargaBeli, 0), 2), ROUND(ISNULL(a.Qty, 0) * ISNULL(b.HargaBeli, 0), 2), 0, 0, a.Qty,
				        1, 1, a.Satuan, a.Satuan, a.Satuan, ISNULL(b.HargaBeli, 0), 1, 1,
				        0, 0, 'N', 'N', @user, GETDATE()
				 FROM dbo.tPraPurchaseOrder2 a
				 LEFT JOIN dbo.mProduk b ON b.MemberID = @memberId AND b.IDProduk = a.IDProduk
				 WHERE a.PraPOID1 = @praPoId
				 ORDER BY a.PraPOID2`
			);
		return { ok: true, poId: String(poId) };
	});
}

/** Edit — on the old edit form only Kode P.O, % PPN, % Pot. Khusus and Keterangan change. */
export async function updatePo(memberId: number, user: string, poId: number, h: PoHeader): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.tPurchaseOrder1 SET KodePO = @kodePo, PPN = @ppn, POT = @pot, Keterangan = @keterangan, UserEdit = @user, DateEdit = GETDATE()
		 WHERE MemberID = @memberId AND PurchaseOrderID1 = @poId AND StatusProses = 0 AND StatusOrder = 'MANUAL' AND UserCreate = @user;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, user, poId, ...h }
	);
	return n(rows[0]?.affected) > 0;
}

/** Delete a draft with its lines; its PO Pink is free again for another P.O. */
export async function deletePo(memberId: number, user: string, poId: number): Promise<boolean> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('user', sql.VarChar(50), user).input('poId', sql.BigInt, poId);
		const own = await req().query(
			`SELECT 1 AS ok FROM dbo.tPurchaseOrder1 WITH (UPDLOCK)
			 WHERE MemberID = @memberId AND PurchaseOrderID1 = @poId AND StatusProses = 0 AND StatusOrder = 'MANUAL' AND UserCreate = @user`
		);
		if (own.recordset.length === 0) return false;
		await req().query(`DELETE FROM dbo.tPurchaseOrder2 WHERE PurchaseOrderID1 = @poId`);
		const r = await req().query(`DELETE FROM dbo.tPurchaseOrder1 WHERE MemberID = @memberId AND PurchaseOrderID1 = @poId`);
		return (r.rowsAffected[0] ?? 0) > 0;
	});
}

/**
 * "Proses Generate Purchase Order" — sp_Approved_PurchaseOrder: a P.O still numbered '-' gets
 * <Kode P.O><yy><prinsipal's Kode PO><month>-<n>, n counting on from the highest number of the
 * year over every P.O (as the procedure did); then StatusProses 1. Numbered under a lock so two
 * P.O's never get the same number.
 */
export async function prosesPo(memberId: number, user: string, poId: number): Promise<{ ok: true; orderId: string } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('user', sql.VarChar(50), user).input('poId', sql.BigInt, poId);
		const head = (
			await req().query(
				`SELECT a.OrderID, a.Tgl, a.KodePO, p.KodePO AS KodePrinsipal,
				        (SELECT COUNT(*) FROM dbo.tPurchaseOrder2 x WHERE x.PurchaseOrderID1 = a.PurchaseOrderID1) AS Lines
				 FROM dbo.tPurchaseOrder1 a WITH (UPDLOCK)
				 LEFT JOIN dbo.mPrinsipal p ON p.MemberID = a.MemberID AND p.PrinsipalID = a.PrinsipalID
				 WHERE a.MemberID = @memberId AND a.PurchaseOrderID1 = @poId AND a.StatusProses = 0 AND a.StatusOrder = 'MANUAL' AND a.UserCreate = @user`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!head) return { ok: false, error: 'Purchase order tidak ditemukan atau sudah diproses.' };
		if (n(head.Lines) <= 0) return { ok: false, error: 'Detail Item belum ada, periksa kembali.' };

		let orderId = s(head.OrderID) || '-';
		if (orderId === '-') {
			const kodePo = s(head.KodePO);
			const kodePrinsipal = s(head.KodePrinsipal);
			if (!kodePo) return { ok: false, error: 'Kode P.O. belum dipilih.' };
			if (!kodePrinsipal) return { ok: false, error: 'Kode PO prinsipal ini belum diisi di master Prinsipal.' };
			const tgl = head.Tgl instanceof Date ? head.Tgl : new Date();
			const year = tgl.getUTCFullYear();
			const key = `${kodePo}${String(year).slice(2)}${kodePrinsipal}${tgl.getUTCMonth() + 1}-`;
			const last = (
				await req()
					.input('year', sql.Int, year)
					.query(
						`SELECT MAX(TRY_CAST(RIGHT(OrderID, CHARINDEX('-', REVERSE(OrderID)) - 1) AS int)) AS last
						 FROM dbo.tPurchaseOrder1 WITH (UPDLOCK, HOLDLOCK)
						 WHERE YEAR(Tgl) = @year AND CHARINDEX('-', OrderID) > 0`
					)
			).recordset[0]?.last as number | null;
			orderId = key + String((last ?? 0) + 1);
			if (orderId.length > 25) return { ok: false, error: 'Nomor P.O terlalu panjang.' };
		}
		const r = await req()
			.input('orderId', sql.VarChar(25), orderId)
			.query(
				`UPDATE dbo.tPurchaseOrder1 SET OrderID = @orderId, StatusProses = 1, UserEdit = @user, DateEdit = GETDATE()
				 WHERE MemberID = @memberId AND PurchaseOrderID1 = @poId AND StatusProses = 0 AND UserCreate = @user`
			);
		if ((r.rowsAffected[0] ?? 0) !== 1) return { ok: false, error: 'Gagal proses dokumen ini, periksa kembali.' };
		return { ok: true, orderId };
	});
}

/** History's "Input Biaya Impor": the only thing that changes on a processed P.O. */
export async function updateBiayaImpor(memberId: number, user: string, poId: number, biayaImpor: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.tPurchaseOrder1 SET BiayaImpor = @biayaImpor, UserEdit = @user, DateEdit = GETDATE()
		 WHERE MemberID = @memberId AND PurchaseOrderID1 = @poId AND StatusProses = 1 AND StatusOrder = 'MANUAL' AND UserCreate = @user;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, user, poId, biayaImpor }
	);
	return n(rows[0]?.affected) > 0;
}

/* ---- Print PO (rpt_pur_cetak_PO.mrt / sp_rpt_pur_cetak_PO) ---------------------------------- */

export interface PoPrint {
	orderId: string;
	tgl: string;
	memberName: string;
	address: string;
	npwp: string;
	telp: string;
	fax: string;
	namaSupplier: string;
	alamatSupplier: string;
	lines: { stokId: string; namaProduk: string; brand: string; qty: number }[];
}

/** A processed P.O of the user's History with the member's and the supplier's details and its lines. */
export async function getPoPrint(memberId: number, user: string, poId: number): Promise<PoPrint | null> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.OrderID, a.Tgl, m.MemberName, m.[Address], m.NPWP, m.Telp, m.Fax, e.NamaSupplier, e.Alamat1,
		        b.PurchaseOrderID2, b.StokID, c.NamaProduk, b.Qty
		 FROM dbo.tPurchaseOrder1 a
		 LEFT JOIN dbo.tPurchaseOrder2 b ON b.PurchaseOrderID1 = a.PurchaseOrderID1
		 LEFT JOIN dbo.mProduk c ON c.MemberID = a.MemberID AND c.IDProduk = b.IDProduk
		 LEFT JOIN dbo.mMember m ON m.MemberID = a.MemberID
		 LEFT JOIN dbo.mSupplier e ON e.MemberID = a.MemberID AND e.SupplierID = a.SupplierID
		 WHERE a.MemberID = @memberId AND a.PurchaseOrderID1 = @poId AND ${SCOPE.history}
		 ORDER BY b.PurchaseOrderID2`,
		{ memberId, user, poId }
	);
	const h = rows[0];
	if (!h) return null;
	return {
		orderId: s(h.OrderID),
		tgl: isoDate(h.Tgl),
		memberName: s(h.MemberName),
		address: s(h.Address),
		npwp: s(h.NPWP),
		telp: s(h.Telp),
		fax: s(h.Fax),
		namaSupplier: s(h.NamaSupplier),
		alamatSupplier: s(h.Alamat1),
		lines: rows
			.filter((r) => r.PurchaseOrderID2 != null)
			.map((r) => ({ stokId: s(r.StokID), namaProduk: s(r.NamaProduk), brand: s(h.NamaSupplier), qty: n(r.Qty) }))
	};
}

/* ---- Lines ---------------------------------------------------------------------------------- */

/** tPurchaseOrder2 / tPurchaseOrder11_History grid1 (old order PurchaseOrderID2 desc). */
export async function listPoLines(memberId: number, poId: number): Promise<PoLine[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.PurchaseOrderID2, a.StokID, c.NamaProduk, a.SatKecil, a.Qty, a.Hrg, a.Kotor, a.Pot, a.Netto, a.Pot1, a.Pot2, a.Pot2_Netto
		 FROM dbo.tPurchaseOrder2 a
		 INNER JOIN dbo.tPurchaseOrder1 b ON b.PurchaseOrderID1 = a.PurchaseOrderID1
		 LEFT JOIN dbo.mProduk c ON c.MemberID = b.MemberID AND c.IDProduk = a.IDProduk
		 WHERE b.MemberID = @memberId AND a.PurchaseOrderID1 = @poId
		 ORDER BY a.PurchaseOrderID2 DESC`,
		{ memberId, poId }
	);
	return rows.map((r) => ({
		id: String(r.PurchaseOrderID2),
		produkId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		satKecil: s(r.SatKecil),
		qty: n(r.Qty),
		hrg: n(r.Hrg),
		kotor: n(r.Kotor),
		pot: n(r.Pot),
		netto: n(r.Netto),
		pot1: n(r.Pot1),
		pot2: n(r.Pot2),
		pot2Netto: s(r.Pot2_Netto) || 'N'
	}));
}

const DRAFT_LINE = `FROM dbo.tPurchaseOrder2 x
	INNER JOIN dbo.tPurchaseOrder1 a ON a.PurchaseOrderID1 = x.PurchaseOrderID1
	WHERE x.PurchaseOrderID1 = @poId AND a.MemberID = @memberId AND a.StatusProses = 0 AND a.StatusOrder = 'MANUAL' AND a.UserCreate = @user`;

/**
 * Edit a line's potongan. Produk and Qty came from the PO Pink and are read-only on the old edit
 * form; Kotor, Potongan and Netto are worked out again with the old Calculate rule.
 */
export async function savePoLinePot(
	memberId: number,
	user: string,
	poId: number,
	lineId: number,
	v: { pot1: number; pot2: number; pot2Netto: string }
): Promise<{ ok: true } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () =>
			new sql.Request(tx)
				.input('memberId', sql.Int, memberId)
				.input('user', sql.VarChar(50), user)
				.input('poId', sql.BigInt, poId)
				.input('lineId', sql.BigInt, lineId);
		const line = (await req().query(`SELECT x.Qty, x.HrgKecil ${DRAFT_LINE} AND x.PurchaseOrderID2 = @lineId`)).recordset[0] as
			| { Qty: number; HrgKecil: number }
			| undefined;
		if (!line) return { ok: false, error: 'Item tidak ditemukan atau P.O sudah diproses.' };
		const hrg = n(line.HrgKecil);
		const t = computePoLine(n(line.Qty), hrg, v.pot1, v.pot2, v.pot2Netto);
		await req()
			.input('hrg', sql.Decimal(18, 2), hrg)
			.input('kotor', sql.Decimal(18, 2), t.kotor)
			.input('pot', sql.Decimal(18, 2), t.pot)
			.input('netto', sql.Decimal(18, 2), t.netto)
			.input('pot1', sql.Decimal(6, 2), v.pot1)
			.input('pot2', sql.Decimal(6, 2), v.pot2)
			.input('pot2n', sql.VarChar(1), v.pot2Netto)
			.query(
				`UPDATE dbo.tPurchaseOrder2 SET Hrg = @hrg, Kotor = @kotor, Pot = @pot, Netto = @netto, Pot1 = @pot1, Pot2 = @pot2, Pot2_Netto = @pot2n,
				        UserEdit = @user, DateEdit = GETDATE()
				 WHERE PurchaseOrderID2 = @lineId AND PurchaseOrderID1 = @poId`
			);
		return { ok: true };
	});
}

/** Delete one line, or (lineId null, the old "Delete All") every line of the draft. */
export async function deletePoLines(memberId: number, user: string, poId: number, lineId: number | null): Promise<number> {
	const rows = await queryWith<{ affected: number }>(
		`DELETE x ${DRAFT_LINE}${lineId === null ? '' : ' AND x.PurchaseOrderID2 = @lineId'};
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, user, poId, lineId }
	);
	return n(rows[0]?.affected);
}
