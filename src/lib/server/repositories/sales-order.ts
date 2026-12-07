import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { computeLine, type LineInput, type SalesOrder, type SoCustomer, type SoLine, type SoLookups, type SoProduk } from '$lib/types/sales-order';

/**
 * Generate Sales Order — see $lib/types/sales-order. Every statement is scoped to the member;
 * drafts (StatusProses 0) also to the user who made them, as the old grid's
 * `UserCreate = @BusinessRules_UserName` filter. The old lookups kept the order's divisi and the
 * customer's Tipe Harga in aspnet_Users_Parameters; here they are read from the order itself.
 */

/**
 * Which orders a list shows: draft / history are the two tabs of Generate Sales Order;
 * monitoring is Monitoring Proses Sales Order (Sales219), the orders the Surat Jalan process
 * held back (StatusProses 2–7: STOK N/A, KREDIT LIMIT, DUE DATE, GAGAL PROSES) for every user.
 */
export type SoTab = 'draft' | 'history' | 'monitoring';

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => {
	if (!(v instanceof Date)) return '';
	// smalldatetime comes back as UTC midnight-of-the-stored-day.
	return v.toISOString().slice(0, 10);
};

/* --------------------------------------------------------------------------------------------- */
/* Lookups                                                                                       */
/* --------------------------------------------------------------------------------------------- */

/** ddw_mDivisi, ddw_mSalesman (active, by name) and ddw_gudang_bj_baik (active BAIK-BJ). */
export async function getSoLookups(memberId: number): Promise<SoLookups> {
	const [divisi, salesmen, gudang] = await Promise.all([
		queryWith<Record<string, unknown>>(`SELECT DivisiID, NamaDivisi FROM dbo.mDivisi WHERE MemberID = @memberId ORDER BY DivisiID`, { memberId }),
		queryWith<Record<string, unknown>>(
			`SELECT SalesmanID, NamaSalesman, DivisiID FROM dbo.mSalesman WHERE MemberID = @memberId AND StatusAktif = 1 ORDER BY NamaSalesman`,
			{ memberId }
		),
		queryWith<Record<string, unknown>>(
			`SELECT GudangID, NamaGudang FROM dbo.mGudang WHERE MemberID = @memberId AND StatusAktif = 1 AND TipeGudang = 'BAIK-BJ' ORDER BY GudangID`,
			{ memberId }
		)
	]);
	return {
		divisi: divisi.map((r) => ({ value: s(r.DivisiID), label: s(r.NamaDivisi) })),
		salesmen: salesmen.map((r) => ({ value: s(r.SalesmanID), label: s(r.NamaSalesman), divisiId: s(r.DivisiID) })),
		gudang: gudang.map((r) => ({ value: s(r.GudangID), label: s(r.NamaGudang) }))
	};
}

/** ddw_mCustomer_by_Salesman: the active customers on the salesman's MasterList in the divisi. */
export async function listSoCustomers(memberId: number, divisiId: string, salesmanId: string): Promise<SoCustomer[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT DISTINCT a.CustomerID, a.CustomerName, a.CustomerAddress, a.TipeHarga
		 FROM dbo.mCustomer a
		 INNER JOIN dbo.mCustomerBySalesman b ON b.MemberID = a.MemberID AND b.CustomerID = a.CustomerID
		 WHERE a.MemberID = @memberId AND a.StatusAktif = 1 AND b.DivisiID = @divisiId AND b.SalesmanID = @salesmanId
		 ORDER BY a.CustomerName`,
		{ memberId, divisiId, salesmanId }
	);
	return rows.map((r) => ({ customerId: s(r.CustomerID), customerName: s(r.CustomerName), customerAddress: s(r.CustomerAddress), tipeHarga: s(r.TipeHarga) }));
}

/**
 * ddw_mProduk_by_Divisi_SO: the active products of the order's divisi that have a price row for
 * the customer's Tipe Harga. Harga Jual is that Harga Kecil, or — when it is 0 — Harga Jual PPN
 * (products with PPN) or List Price.
 */
export async function listSoProduk(memberId: number, soId: number): Promise<SoProduk[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.IDProduk, a.ProdukID, a.NamaProduk, p.NamaPrinsipal, a.SatKecil,
		        CASE WHEN ISNULL(b.HargaKecil, 0) = 0 AND ISNULL(a.KenaPPN, 0) = 1 THEN a.HargaJualPPN
		             WHEN ISNULL(b.HargaKecil, 0) = 0 THEN a.ListPrice
		             ELSE b.HargaKecil END AS HargaJual
		 FROM dbo.tSalesOrder1 so
		 INNER JOIN dbo.mCustomer c ON c.MemberID = so.MemberID AND c.CustomerID = so.CustomerID
		 INNER JOIN dbo.mProduk a ON a.MemberID = so.MemberID AND a.DivisiID = so.DivisiID AND a.StatusAktif = 1
		 INNER JOIN dbo.mProdukTipeHarga b ON b.MemberID = a.MemberID AND b.IDProduk = a.IDProduk AND b.TipeHarga = c.TipeHarga
		 LEFT JOIN dbo.mPrinsipal p ON p.MemberID = a.MemberID AND p.PrinsipalID = a.PrinsipalID
		 WHERE so.MemberID = @memberId AND so.SalesOrderID1 = @soId
		 ORDER BY a.PrinsipalID, a.ProdukID`,
		{ memberId, soId }
	);
	return rows.map((r) => {
		const harga = n(r.HargaJual);
		return {
			idProduk: String(r.IDProduk),
			produkId: s(r.ProdukID),
			namaProduk: s(r.NamaProduk),
			namaPrinsipal: s(r.NamaPrinsipal),
			satKecil: s(r.SatKecil),
			harga: harga.toLocaleString('id-ID'),
			hargaJual: String(harga)
		};
	});
}

/* --------------------------------------------------------------------------------------------- */
/* Orders                                                                                        */
/* --------------------------------------------------------------------------------------------- */

/** The tab's rows; the old monitoring query had no StatusOrder filter, so it has none here. */
const SCOPE: Record<SoTab, string> = {
	draft: `a.StatusProses = 0 AND a.StatusOrder IN ('MANUAL', 'KONTRAK') AND a.UserCreate = @user`,
	history: `a.StatusProses = 9 AND a.StatusOrder IN ('MANUAL', 'KONTRAK')`,
	monitoring: `a.StatusProses BETWEEN 2 AND 7`
};

const FROM = `FROM dbo.tSalesOrder1 a
	INNER JOIN dbo.mCustomer b ON b.MemberID = a.MemberID AND b.CustomerID = a.CustomerID
	LEFT JOIN dbo.mSalesman c ON c.MemberID = a.MemberID AND c.SalesmanID = a.SalesmanID
	LEFT JOIN dbo.mDivisi d ON d.MemberID = a.MemberID AND d.DivisiID = a.DivisiID
	LEFT JOIN dbo.mGudang f ON f.MemberID = a.MemberID AND f.GudangID = a.GudangID
	OUTER APPLY (SELECT SUM(ISNULL(x.Qty, 0)) AS TotalQty, SUM(ISNULL(x.Kotor, 0)) AS TotalKotor,
	                    SUM(ISNULL(x.Pot, 0)) AS TotalPotongan, SUM(ISNULL(x.Netto, 0)) AS TotalNetto
	             FROM dbo.tSalesOrder2 x WHERE x.SalesOrderID1 = a.SalesOrderID1) e
	WHERE a.MemberID = @memberId`;

const COLUMN_MAP: SqlColumnMap = {
	statusProses: 'a.StatusProses',
	customerId: 'a.CustomerID',
	salesmanId: 'a.SalesmanID',
	currId: 'a.CurrID',
	orderId: 'a.OrderID',
	tgl: 'a.Tgl',
	orderReff: 'a.OrderReff',
	statusOrder: 'a.StatusOrder',
	customerName: 'b.CustomerName',
	namaSalesman: 'c.NamaSalesman',
	namaGudang: 'f.NamaGudang',
	ppn: 'a.PPN',
	pot: 'a.POT',
	totalQty: 'ISNULL(e.TotalQty, 0)',
	totalKotor: 'ISNULL(e.TotalKotor, 0)',
	totalPotongan: 'ISNULL(e.TotalPotongan, 0)',
	keterangan: 'a.Keterangan',
	totalNetto: 'ISNULL(e.TotalNetto, 0)'
};
const SEARCH = ['a.OrderID', 'a.OrderReff', 'a.CustomerID', 'b.CustomerName', 'a.SalesmanID', 'c.NamaSalesman', 'f.NamaGudang', 'a.Keterangan'];

const SELECT = `a.SalesOrderID1, a.OrderID, a.Tgl, a.OrderReff, a.StatusOrder, a.StatusProses, a.DivisiID, d.NamaDivisi, a.SalesmanID, c.NamaSalesman,
	a.CustomerID, b.CustomerName, a.GudangID, f.NamaGudang, a.PrinsipalID, a.CurrID, a.PPN, a.POT, a.Keterangan,
	ISNULL(e.TotalQty, 0) AS TotalQty, ISNULL(e.TotalKotor, 0) AS TotalKotor,
	ISNULL(e.TotalPotongan, 0) AS TotalPotongan, ISNULL(e.TotalNetto, 0) AS TotalNetto`;

function mapSo(r: Record<string, unknown>): SalesOrder {
	return {
		id: String(r.SalesOrderID1),
		orderId: s(r.OrderID),
		tgl: isoDate(r.Tgl),
		orderReff: s(r.OrderReff),
		statusOrder: s(r.StatusOrder),
		statusProses: n(r.StatusProses),
		divisiId: s(r.DivisiID),
		namaDivisi: s(r.NamaDivisi),
		salesmanId: s(r.SalesmanID),
		namaSalesman: s(r.NamaSalesman),
		customerId: s(r.CustomerID),
		customerName: s(r.CustomerName),
		gudangId: s(r.GudangID),
		namaGudang: s(r.NamaGudang),
		prinsipalId: s(r.PrinsipalID),
		currId: s(r.CurrID),
		ppn: n(r.PPN),
		pot: n(r.POT),
		keterangan: s(r.Keterangan),
		totalQty: n(r.TotalQty),
		totalKotor: n(r.TotalKotor),
		totalPotongan: n(r.TotalPotongan),
		totalNetto: n(r.TotalNetto)
	};
}

/** tSalesOrder1 / tSalesOrder1_History grid1 (old order SalesOrderID1 desc). */
export async function listSo(memberId: number, user: string, tab: SoTab, params: PaginationParams): Promise<PaginatedResult<SalesOrder>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [SCOPE[tab], ...filter.clauses];
	const bound: Record<string, unknown> = { memberId, user, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.SalesOrderID1 DESC'] });

	const pageSize = Math.min(500, Math.max(1, params.pageSize || 10));
	const total = n((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n);
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapSo), total, page, pageSize, totalPages };
}

/** One order as the tab shows it, or undefined when it is not on that tab (not the user's draft, moved on, gone). */
export async function getSo(memberId: number, user: string, tab: SoTab, soId: number): Promise<SalesOrder | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} AND ${SCOPE[tab]} AND a.SalesOrderID1 = @soId`, { memberId, soId, user });
	return rows[0] ? mapSo(rows[0]) : undefined;
}

/** One draft of the user, or undefined when it is not theirs, not a draft, or gone. */
export const getDraft = (memberId: number, user: string, soId: number) => getSo(memberId, user, 'draft', soId);

/** Whether the order may be viewed on the given tab (its lines are shown below the grid). */
export async function soVisible(memberId: number, user: string, tab: SoTab, soId: number): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(
		`SELECT COUNT(*) AS n FROM dbo.tSalesOrder1 a WHERE a.MemberID = @memberId AND a.SalesOrderID1 = @soId AND ${SCOPE[tab]}`,
		{ memberId, soId, user }
	);
	return n(rows[0]?.n) > 0;
}

export interface SoHeader {
	tgl: string;
	orderReff: string;
	statusOrder: string;
	divisiId: string;
	salesmanId: string;
	customerId: string;
	gudangId: string;
	pot: number;
	keterangan: string;
}

/** Create — the old `New` defaults for the columns the form does not show. */
export async function insertSo(memberId: number, h: SoHeader, ppn: number, actor: string): Promise<string> {
	const rows = await queryWith<{ id: number }>(
		`DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.tSalesOrder1 (OrderID, Tgl, OrderReff, MemberID, CustomerID, GudangID, DivisiID, PPN, POT, PrinsipalID, Keterangan,
		                               GroupID, SalesmanID, StatusOrder, StatusProses, StatusByPass, StatusPriority, CurrID,
		                               UserCreate, DateCreate, UserEdit, DateEdit)
		 OUTPUT INSERTED.SalesOrderID1 INTO @out
		 VALUES ('-', @tgl, @orderReff, @memberId, @customerId, @gudangId, @divisiId, @ppn, @pot, NULL, @keterangan,
		         '-', @salesmanId, @statusOrder, 0, 0, 10, 'RP', @actor, GETDATE(), @actor, GETDATE());
		 SELECT id FROM @out;`,
		{ memberId, actor, ppn, ...h }
	);
	return String(rows[0].id);
}

/** Edit — Status Order and Tanggal are read-only on the old edit form. */
export async function updateSo(memberId: number, user: string, soId: number, h: Omit<SoHeader, 'tgl' | 'statusOrder'>): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.tSalesOrder1 SET OrderReff = @orderReff, DivisiID = @divisiId, SalesmanID = @salesmanId, CustomerID = @customerId,
		        GudangID = @gudangId, POT = @pot, Keterangan = @keterangan, UserEdit = @user, DateEdit = GETDATE()
		 WHERE MemberID = @memberId AND SalesOrderID1 = @soId AND StatusProses = 0 AND UserCreate = @user;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, user, soId, ...h }
	);
	return n(rows[0]?.affected) > 0;
}

/** Delete a draft with its lines (the lines' foreign key has no cascade). */
export async function deleteSo(memberId: number, user: string, soId: number): Promise<boolean> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('user', sql.VarChar(50), user).input('soId', sql.BigInt, soId);
		const own = await req().query(
			`SELECT 1 AS ok FROM dbo.tSalesOrder1 WITH (UPDLOCK) WHERE MemberID = @memberId AND SalesOrderID1 = @soId AND StatusProses = 0 AND UserCreate = @user`
		);
		if (own.recordset.length === 0) return false;
		await req().query(`DELETE FROM dbo.tSalesOrder2 WHERE SalesOrderID1 = @soId`);
		const r = await req().query(`DELETE FROM dbo.tSalesOrder1 WHERE MemberID = @memberId AND SalesOrderID1 = @soId`);
		return (r.rowsAffected[0] ?? 0) > 0;
	});
}

/**
 * "Proses Generate Surat Jalan" — sp_Approved_SalesOrder: refuses an order without lines, gives
 * a new one its number <InitialMember>/yyMM/MSO/nnnn (the month of its date, counting on from the
 * highest so far), and sets StatusProses 1 / StatusPriority 9. Numbered under a lock so two
 * orders never get the same number.
 *
 * `from`: 'draft' processes one of the user's drafts (Generate Sales Order); 'monitoring' is
 * "Reproses Surat Jalan" of Monitoring Proses Sales Order — the same procedure for an order the
 * process held back (StatusProses 2–7, any user); it keeps the number it already has.
 */
export async function prosesSo(
	memberId: number,
	user: string,
	soId: number,
	from: 'draft' | 'monitoring' = 'draft'
): Promise<{ ok: true; orderId: string } | { ok: false; error: string }> {
	const scope = from === 'draft' ? 'a.StatusProses = 0 AND a.UserCreate = @user' : 'a.StatusProses BETWEEN 2 AND 7';
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('user', sql.VarChar(50), user).input('soId', sql.BigInt, soId);
		const head = (
			await req().query(
				`SELECT a.OrderID, a.Tgl, m.InitialMember,
				        (SELECT COUNT(*) FROM dbo.tSalesOrder2 x WHERE x.SalesOrderID1 = a.SalesOrderID1) AS Lines,
				        (SELECT COUNT(*) FROM dbo.tSalesOrder2 x WHERE x.SalesOrderID1 = a.SalesOrderID1 AND x.StatusProses <> 8) AS Open
				 FROM dbo.tSalesOrder1 a WITH (UPDLOCK)
				 LEFT JOIN dbo.mMember m ON m.MemberID = a.MemberID
				 WHERE a.MemberID = @memberId AND a.SalesOrderID1 = @soId AND ${scope}`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!head) return { ok: false, error: 'Sales order tidak ditemukan atau sudah diproses.' };
		if (n(head.Lines) <= 0) return { ok: false, error: 'Detail Item belum ada, periksa kembali.' };
		// The Surat Jalan process takes only the lines that are not Lost Order; with none left it would
		// end up GAGAL PROSES, so say so now.
		if (from === 'monitoring' && n(head.Open) <= 0) return { ok: false, error: 'Semua item sudah Lost Order — pakai Lost Order untuk SO ini.' };

		let orderId = s(head.OrderID) || '-';
		if (orderId === '-') {
			const initial = s(head.InitialMember);
			if (!initial) return { ok: false, error: 'Initial Member belum diisi, nomor SO tidak bisa dibuat.' };
			const tgl = head.Tgl instanceof Date ? head.Tgl : new Date();
			const yymm = `${String(tgl.getUTCFullYear()).slice(2)}${String(tgl.getUTCMonth() + 1).padStart(2, '0')}`;
			const key = `${initial}/${yymm}/MSO/`;
			const last = (
				await req()
					.input('key', sql.VarChar(25), key)
					.query(
						`SELECT MAX(OrderID) AS last FROM dbo.tSalesOrder1 WITH (UPDLOCK, HOLDLOCK)
						 WHERE MemberID = @memberId AND LEFT(OrderID, LEN(@key)) = @key`
					)
			).recordset[0]?.last as string | null;
			const seq = (last ? Number(String(last).slice(-4)) || 0 : 0) + 1;
			orderId = key + String(seq % 10000).padStart(4, '0');
		}
		const r = await req()
			.input('orderId', sql.VarChar(25), orderId)
			.query(
				`UPDATE dbo.tSalesOrder1 SET OrderID = @orderId, StatusProses = 1, StatusPriority = 9, UserDelete = @user, DateDelete = GETDATE()
				 WHERE MemberID = @memberId AND SalesOrderID1 = @soId AND ${scope.replace(/a\./g, '')}`
			);
		if ((r.rowsAffected[0] ?? 0) !== 1) return { ok: false, error: 'Gagal proses dokumen ini, periksa kembali.' };
		return { ok: true, orderId };
	});
}

/*
 * "Lost Order" of Monitoring Proses Sales Order. The old buttons had no SQL behind them; the
 * meaning is the one sp_autoproses_salesorder_suratjalan writes down: StatusProses 8 = LostOrder,
 * on the order (it leaves the monitoring list and is never turned into a Surat Jalan) or on one
 * line (the process checks and ships only the other lines, after a Reproses).
 */

/** The whole order is lost: StatusProses 8. Its lines are left as they were. */
export async function lostOrderSo(memberId: number, user: string, soId: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.tSalesOrder1 SET StatusProses = 8, UserEdit = @user, DateEdit = GETDATE()
		 WHERE MemberID = @memberId AND SalesOrderID1 = @soId AND StatusProses BETWEEN 2 AND 7;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, user, soId }
	);
	return n(rows[0]?.affected) > 0;
}

/**
 * One line lost (8), or taken back (0 = STOK N/A, which the process checks again on the next run).
 * Only lines of an order still on the monitoring list.
 */
export async function lostOrderLine(memberId: number, user: string, soId: number, lineId: number, lost: boolean): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`UPDATE x SET StatusProses = @to, UserEdit = @user, DateEdit = GETDATE()
		 FROM dbo.tSalesOrder2 x
		 INNER JOIN dbo.tSalesOrder1 a ON a.SalesOrderID1 = x.SalesOrderID1
		 WHERE a.MemberID = @memberId AND a.SalesOrderID1 = @soId AND a.StatusProses BETWEEN 2 AND 7
		   AND x.SalesOrderID2 = @lineId AND ${lost ? 'x.StatusProses <> 8' : 'x.StatusProses = 8'};
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, user, soId, lineId, to: lost ? 8 : 0 }
	);
	return n(rows[0]?.affected) > 0;
}

/* --------------------------------------------------------------------------------------------- */
/* Lines                                                                                         */
/* --------------------------------------------------------------------------------------------- */

/** tSalesOrder11 / tSalesOrder2 grid1 (old order SalesOrderID2 desc). */
export async function listSoLines(memberId: number, soId: number): Promise<SoLine[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.*, c.NamaProduk
		 FROM dbo.tSalesOrder2 a
		 INNER JOIN dbo.tSalesOrder1 b ON b.SalesOrderID1 = a.SalesOrderID1
		 LEFT JOIN dbo.mProduk c ON c.MemberID = b.MemberID AND c.IDProduk = a.IDProduk
		 WHERE b.MemberID = @memberId AND a.SalesOrderID1 = @soId
		 ORDER BY a.SalesOrderID2 DESC`,
		{ memberId, soId }
	);
	return rows.map((r) => ({
		id: String(r.SalesOrderID2),
		idProduk: String(r.IDProduk),
		produkId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		satKecil: s(r.SatKecil),
		qty: n(r.Qty),
		hrg: n(r.Hrg),
		kotor: n(r.Kotor),
		pot: n(r.Pot),
		netto: n(r.Netto),
		sisaStokAkhir: n(r.SisaStokAkhir),
		statusProses: n(r.StatusProses),
		pot1: n(r.Pot1),
		pot2: n(r.Pot2),
		pot3: n(r.Pot3),
		pot4: n(r.Pot4),
		pot5: n(r.Pot5),
		pot2Netto: s(r.Pot2_Netto) || 'N',
		pot3Netto: s(r.Pot3_Netto) || 'N',
		pot4Netto: s(r.Pot4_Netto) || 'N',
		pot5Netto: s(r.Pot5_Netto) || 'N'
	}));
}

/**
 * "Saldo Gudang Utama" of the old Calculate rule: the stock of the product in the order's
 * warehouse, from its latest opening balance (mProduk_AwalGudang) through TF_Produk_Gudang_RB.
 */
async function sisaStok(tx: sql.Transaction, memberId: number, gudangId: string, idProduk: number): Promise<number> {
	const r = await new sql.Request(tx)
		.input('memberId', sql.Int, memberId)
		.input('gudangId', sql.VarChar(25), gudangId)
		.input('idProduk', sql.BigInt, idProduk)
		.query(
			`DECLARE @periode datetime = (SELECT MAX(Periode) FROM dbo.mProduk_AwalGudang WHERE MemberID = @memberId AND GudangID = @gudangId);
			 IF @periode IS NULL SET @periode = '2024-01-01';
			 SELECT ISNULL(xQtyAkhir, 0) AS sisa FROM dbo.TF_Produk_Gudang_RB(@memberId, @gudangId, @periode) WHERE IDProduk = @idProduk;`
		);
	return n(r.recordset[0]?.sisa);
}

export interface LineSave extends Omit<LineInput, 'hrgKecil'> {
	idProduk: number;
}

/**
 * Adds or edits a line of a draft: the product (and its price) must be one the lookup offers for
 * this order; Qty, Kotor, Potongan and Netto are worked out here with the old Calculate rule, and
 * the warehouse stock is stored with the line. On edit the product stays (Produk is read-only on
 * the old edit form) and its stored price is kept.
 */
export async function saveSoLine(
	memberId: number,
	user: string,
	soId: number,
	lineId: number | null,
	v: LineSave
): Promise<{ ok: true } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('user', sql.VarChar(50), user).input('soId', sql.BigInt, soId);
		const head = (
			await req().query(
				`SELECT a.GudangID FROM dbo.tSalesOrder1 a WITH (UPDLOCK)
				 WHERE a.MemberID = @memberId AND a.SalesOrderID1 = @soId AND a.StatusProses = 0 AND a.UserCreate = @user`
			)
		).recordset[0] as { GudangID: string } | undefined;
		if (!head) return { ok: false, error: 'Sales order tidak ditemukan atau sudah diproses.' };

		let p: Record<string, unknown> | undefined;
		if (lineId === null) {
			p = (
				await req()
					.input('idProduk', sql.BigInt, v.idProduk)
					.query(
						`SELECT a.IDProduk, a.ProdukID, a.SatBesar, a.SatSedang, a.SatKecil, a.IsiBesar, a.IsiSedang, a.HargaJualBesar, a.HargaJualSedang,
						        CASE WHEN ISNULL(b.HargaKecil, 0) = 0 AND ISNULL(a.KenaPPN, 0) = 1 THEN a.HargaJualPPN
						             WHEN ISNULL(b.HargaKecil, 0) = 0 THEN a.ListPrice ELSE b.HargaKecil END AS HargaJual
						 FROM dbo.tSalesOrder1 so
						 INNER JOIN dbo.mCustomer c ON c.MemberID = so.MemberID AND c.CustomerID = so.CustomerID
						 INNER JOIN dbo.mProduk a ON a.MemberID = so.MemberID AND a.DivisiID = so.DivisiID AND a.StatusAktif = 1
						 INNER JOIN dbo.mProdukTipeHarga b ON b.MemberID = a.MemberID AND b.IDProduk = a.IDProduk AND b.TipeHarga = c.TipeHarga
						 WHERE so.MemberID = @memberId AND so.SalesOrderID1 = @soId AND a.IDProduk = @idProduk`
					)
			).recordset[0];
			if (!p) return { ok: false, error: 'Produk tidak tersedia untuk divisi / tipe harga customer ini.' };
		} else {
			p = (
				await req()
					.input('lineId', sql.BigInt, lineId)
					.query(`SELECT IDProduk, HrgKecil AS HargaJual FROM dbo.tSalesOrder2 WITH (UPDLOCK) WHERE SalesOrderID2 = @lineId AND SalesOrderID1 = @soId`)
			).recordset[0];
			if (!p) return { ok: false, error: 'Item tidak ditemukan.' };
		}

		const hrgKecil = n(p.HargaJual);
		const t = computeLine({ ...v, hrgKecil });
		if (Math.abs(t.kotor) > 999_999_999_999.99 || Math.abs(t.netto) > 999_999_999_999.99) return { ok: false, error: 'Nilai terlalu besar.' };
		const stok = await sisaStok(tx, memberId, s(head.GudangID), Number(p.IDProduk));

		const common = (r: sql.Request) =>
			r
				.input('qty', sql.Decimal(14, 2), t.qty)
				.input('hrg', sql.Decimal(14, 2), hrgKecil)
				.input('kotor', sql.Decimal(14, 2), t.kotor)
				.input('pot', sql.Decimal(14, 2), t.pot)
				.input('netto', sql.Decimal(14, 2), t.netto)
				.input('pot1', sql.Decimal(6, 2), v.pot1)
				.input('pot2', sql.Decimal(6, 2), v.pot2)
				.input('pot3', sql.Decimal(6, 2), v.pot3)
				.input('pot4', sql.Decimal(6, 2), v.pot4)
				.input('pot5', sql.Decimal(6, 2), v.pot5)
				.input('pot2n', sql.VarChar(1), v.pot2Netto)
				.input('pot3n', sql.VarChar(1), v.pot3Netto)
				.input('pot4n', sql.VarChar(1), v.pot4Netto)
				.input('pot5n', sql.VarChar(1), v.pot5Netto)
				.input('stok', sql.Float, stok);

		if (lineId === null) {
			await common(req())
				.input('idProduk', sql.BigInt, Number(p.IDProduk))
				.input('stokId', sql.VarChar(25), s(p.ProdukID))
				.input('satBesar', sql.VarChar(10), s(p.SatBesar))
				.input('satSedang', sql.VarChar(10), s(p.SatSedang))
				.input('satKecil', sql.VarChar(10), s(p.SatKecil))
				.input('isiBesar', sql.Int, n(p.IsiBesar) || 1)
				.input('isiSedang', sql.Int, n(p.IsiSedang) || 1)
				.input('hrgBesar', sql.Decimal(14, 2), n(p.HargaJualBesar))
				.input('hrgSedang', sql.Decimal(14, 2), n(p.HargaJualSedang))
				.input('gudangId', sql.VarChar(25), s(head.GudangID))
				.query(
					`INSERT INTO dbo.tSalesOrder2 (SalesOrderID1, MemberID, IDProduk, StokID, Qty, Hrg, Pot, Ongkir, Kotor, Netto, Qty1, Qty2, Qty3,
					        IsiSedang, IsiBesar, SatKecil, SatSedang, SatBesar, HrgKecil, HrgSedang, HrgBesar,
					        Pot1, Pot2, Pot3, Pot4, Pot5, Pot2_Netto, Pot3_Netto, Pot4_Netto, Pot5_Netto,
					        GudangID, StatusProses, SisaStokAkhir, UserCreate, DateCreate, UserEdit, DateEdit)
					 VALUES (@soId, @memberId, @idProduk, @stokId, @qty, @hrg, @pot, 0, @kotor, @netto, 0, 0, @qty,
					        @isiSedang, @isiBesar, @satKecil, @satSedang, @satBesar, @hrg, @hrgSedang, @hrgBesar,
					        @pot1, @pot2, @pot3, @pot4, @pot5, @pot2n, @pot3n, @pot4n, @pot5n,
					        @gudangId, 0, @stok, @user, GETDATE(), @user, GETDATE())`
				);
		} else {
			await common(req())
				.input('lineId', sql.BigInt, lineId)
				.query(
					`UPDATE dbo.tSalesOrder2 SET Qty = @qty, Qty3 = @qty, Hrg = @hrg, Kotor = @kotor, Pot = @pot, Netto = @netto,
					        Pot1 = @pot1, Pot2 = @pot2, Pot3 = @pot3, Pot4 = @pot4, Pot5 = @pot5,
					        Pot2_Netto = @pot2n, Pot3_Netto = @pot3n, Pot4_Netto = @pot4n, Pot5_Netto = @pot5n,
					        SisaStokAkhir = @stok, UserEdit = @user, DateEdit = GETDATE()
					 WHERE SalesOrderID2 = @lineId AND SalesOrderID1 = @soId`
				);
		}
		return { ok: true };
	});
}

export async function deleteSoLine(memberId: number, user: string, soId: number, lineId: number): Promise<boolean> {
	const r = await queryWith<{ affected: number }>(
		`DELETE x FROM dbo.tSalesOrder2 x
		 INNER JOIN dbo.tSalesOrder1 a ON a.SalesOrderID1 = x.SalesOrderID1
		 WHERE x.SalesOrderID2 = @lineId AND x.SalesOrderID1 = @soId
		   AND a.MemberID = @memberId AND a.StatusProses = 0 AND a.UserCreate = @user;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, user, soId, lineId }
	);
	return n(r[0]?.affected) > 0;
}
