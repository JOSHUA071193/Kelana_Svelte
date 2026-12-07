import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import {
	computeRetur,
	type Retur,
	type ReturCustomer,
	type ReturLine,
	type ReturLineInput,
	type ReturLookups,
	type ReturProduk,
	type ReturSo,
	type ReturTab
} from '$lib/types/retur';

/**
 * Retur Penjualan — see $lib/types/retur. Every statement is scoped to the user's member (the old
 * lookups hard-coded member 1 and joined mProduk on the code alone).
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const num = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });

/* --------------------------------------------------------------------------------------------- */
/* Lookups                                                                                       */
/* --------------------------------------------------------------------------------------------- */

/** ddw_mDivisi, ddw_mSalesman (active), ddw_gudang_bj_retur (active RETUR-BJ) and the member's PPN. */
export async function getReturLookups(memberId: number): Promise<ReturLookups> {
	const [divisi, salesmen, gudang, member] = await Promise.all([
		queryWith<Record<string, unknown>>(`SELECT DivisiID, NamaDivisi FROM dbo.mDivisi WHERE MemberID = @memberId ORDER BY DivisiID`, { memberId }),
		queryWith<Record<string, unknown>>(`SELECT SalesmanID, NamaSalesman FROM dbo.mSalesman WHERE MemberID = @memberId AND StatusAktif = 1 ORDER BY NamaSalesman`, {
			memberId
		}),
		queryWith<Record<string, unknown>>(
			`SELECT GudangID, NamaGudang FROM dbo.mGudang WHERE MemberID = @memberId AND StatusAktif = 1 AND TipeGudang = 'RETUR-BJ' ORDER BY GudangID`,
			{ memberId }
		),
		queryWith<Record<string, unknown>>(`SELECT PPN FROM dbo.mMember WHERE MemberID = @memberId`, { memberId })
	]);
	return {
		divisi: divisi.map((r) => ({ value: s(r.DivisiID), label: s(r.NamaDivisi) })),
		salesmen: salesmen.map((r) => ({ value: s(r.SalesmanID), label: s(r.NamaSalesman) })),
		gudang: gudang.map((r) => ({ value: s(r.GudangID), label: `${s(r.GudangID)} — ${s(r.NamaGudang)}` })),
		ppn: n(member[0]?.PPN)
	};
}

/** dropdown_Customer: the member's active customers. */
export async function listReturCustomers(memberId: number): Promise<ReturCustomer[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT CustomerID, CustomerName, TipeHarga FROM dbo.mCustomer WHERE MemberID = @memberId AND StatusAktif = 1 ORDER BY CustomerName, CustomerID`,
		{ memberId }
	);
	return rows.map((r) => ({ customerId: s(r.CustomerID), customerName: s(r.CustomerName), tipeHarga: s(r.TipeHarga) }));
}

const SO_QUERY = `SELECT a.SalesOrderID1, a.OrderID, a.Tgl, a.CurrID, b.NamaSalesman,
	(SELECT SUM(ISNULL(x.Netto, 0)) FROM dbo.tSalesOrder2 x WHERE x.SalesOrderID1 = a.SalesOrderID1) AS TotalNetto
	FROM dbo.tSalesOrder1 a
	LEFT JOIN dbo.mSalesman b ON b.MemberID = a.MemberID AND b.SalesmanID = a.SalesmanID
	WHERE a.MemberID = @memberId AND a.CustomerID = @customerId AND a.StatusProses = 9`;

const mapSo = (r: Record<string, unknown>): ReturSo => ({
	salesOrderId1: String(r.SalesOrderID1),
	orderId: s(r.OrderID),
	tgl: isoDate(r.Tgl),
	namaSalesman: s(r.NamaSalesman),
	currId: s(r.CurrID) || 'RP',
	total: num(n(r.TotalNetto))
});

/** dropdown_salesorder_4retur: the customer's finished sales orders, newest first. */
export async function listReturSo(memberId: number, customerId: string): Promise<ReturSo[]> {
	const rows = await queryWith<Record<string, unknown>>(`${SO_QUERY} ORDER BY a.Tgl DESC, a.SalesOrderID1 DESC`, { memberId, customerId });
	return rows.map(mapSo);
}

export async function getReturSo(memberId: number, customerId: string, soId: number): Promise<ReturSo | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`${SO_QUERY} AND a.SalesOrderID1 = @soId`, { memberId, customerId, soId });
	return rows[0] ? mapSo(rows[0]) : undefined;
}

export async function customerExists(memberId: number, customerId: string): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.mCustomer WHERE MemberID = @memberId AND CustomerID = @customerId AND StatusAktif = 1`, {
		memberId,
		customerId
	});
	return n(rows[0]?.n) > 0;
}

/** The products a retur line may take: the retur's divisi, priced for the customer's Tipe Harga. */
const PRODUK_FROM = `FROM dbo.tSJ1 sj
	INNER JOIN dbo.mCustomer c ON c.MemberID = sj.MemberID AND c.CustomerID = sj.CustomerID
	INNER JOIN dbo.mProduk a ON a.MemberID = sj.MemberID AND a.DivisiID = sj.DivisiID AND a.StatusAktif = 1
	INNER JOIN dbo.mProdukTipeHarga b ON b.MemberID = a.MemberID AND b.IDProduk = a.IDProduk AND b.TipeHarga = ISNULL(NULLIF(c.TipeHarga, ''), 'R')
	WHERE sj.MemberID = @memberId AND sj.SJID1 = @sjId`;
const PRODUK_COLS = `a.IDProduk, a.ProdukID, a.NamaProduk, a.SatBesar, a.SatSedang, a.SatKecil, a.IsiBesar, a.IsiSedang, a.HargaJualBesar, a.HargaJualSedang,
	CASE WHEN ISNULL(b.HargaKecil, 0) = 0 AND ISNULL(a.KenaPPN, 0) = 1 THEN a.HargaJualPPN
	     WHEN ISNULL(b.HargaKecil, 0) = 0 THEN a.ListPrice ELSE b.HargaKecil END AS HargaJual`;

export async function listReturProduk(memberId: number, sjId: number): Promise<ReturProduk[]> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${PRODUK_COLS} ${PRODUK_FROM} ORDER BY a.PrinsipalID, a.ProdukID`, { memberId, sjId });
	return rows.map((r) => ({
		idProduk: String(r.IDProduk),
		produkId: s(r.ProdukID),
		namaProduk: s(r.NamaProduk),
		satBesar: s(r.SatBesar),
		satKecil: s(r.SatKecil),
		isiBesar: String(n(r.IsiBesar) || 1),
		hargaBesar: String(n(r.HargaJualBesar)),
		hargaKecil: String(n(r.HargaJual)),
		harga: num(n(r.HargaJual))
	}));
}

/* --------------------------------------------------------------------------------------------- */
/* Returns                                                                                       */
/* --------------------------------------------------------------------------------------------- */

const SCOPE: Record<ReturTab, string> = {
	retur: `a.StatusProses = 0 AND a.StatusKembali = 'R'`,
	history: `a.StatusProses = 1 AND a.StatusKembali = 'R'`
};

const FROM = `FROM dbo.tSJ1 a
	INNER JOIN dbo.mCustomer b ON b.MemberID = a.MemberID AND b.CustomerID = a.CustomerID
	LEFT JOIN dbo.mSalesman c ON c.MemberID = a.MemberID AND c.SalesmanID = a.SalesmanID
	LEFT JOIN dbo.mDivisi d ON d.MemberID = a.MemberID AND d.DivisiID = a.DivisiID
	OUTER APPLY (SELECT SUM(ISNULL(x.Qty, 0)) AS TotalQty, SUM(ISNULL(x.Kotor, 0)) AS TotalKotor,
	                    SUM(ISNULL(x.Pot, 0)) AS TotalPotongan, SUM(ISNULL(x.Netto, 0)) AS TotalNetto
	             FROM dbo.tSJ2 x WHERE x.SJID1 = a.SJID1) e
	WHERE a.MemberID = @memberId`;

const COLUMN_MAP: SqlColumnMap = {
	orderId: 'a.OrderID',
	namaDivisi: 'd.NamaDivisi',
	tgl: 'a.Tgl',
	orderReff: 'a.OrderReff',
	customerId: 'a.CustomerID',
	customerName: 'b.CustomerName',
	salesmanId: 'a.SalesmanID',
	namaSalesman: 'c.NamaSalesman',
	currId: 'a.CurrID',
	ppn: 'a.PPN',
	pot: 'a.POT',
	keterangan: 'a.Keterangan',
	totalNetto: 'ISNULL(e.TotalNetto, 0)'
};
const SEARCH = ['a.OrderID', 'a.OrderReff', 'a.CustomerID', 'b.CustomerName', 'c.NamaSalesman', 'a.Keterangan'];

const SELECT = `a.SJID1, a.OrderID, a.Tgl, a.OrderReff, a.SalesOrderID1, a.DivisiID, d.NamaDivisi, a.SalesmanID, c.NamaSalesman,
	a.CustomerID, b.CustomerName, a.CurrID, a.PPN, a.POT, a.Keterangan,
	ISNULL(e.TotalQty, 0) AS TotalQty, ISNULL(e.TotalKotor, 0) AS TotalKotor, ISNULL(e.TotalPotongan, 0) AS TotalPotongan, ISNULL(e.TotalNetto, 0) AS TotalNetto`;

function mapRetur(r: Record<string, unknown>): Retur {
	return {
		id: String(r.SJID1),
		orderId: s(r.OrderID),
		tgl: isoDate(r.Tgl),
		orderReff: s(r.OrderReff),
		salesOrderId1: n(r.SalesOrderID1) > 0 ? String(r.SalesOrderID1) : '',
		divisiId: s(r.DivisiID),
		namaDivisi: s(r.NamaDivisi),
		salesmanId: s(r.SalesmanID),
		namaSalesman: s(r.NamaSalesman),
		customerId: s(r.CustomerID),
		customerName: s(r.CustomerName),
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

/** tSalesRetur1 / tSalesRetur1_History grid1 (old order SJID1 desc). */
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
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.SJID1 DESC'] });
	const total = n((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n);
	const pageSize = Math.min(500, Math.max(1, params.pageSize || 10));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapRetur), total, page, pageSize, totalPages };
}

export async function getRetur(memberId: number, tab: ReturTab, sjId: number): Promise<Retur | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} AND ${SCOPE[tab]} AND a.SJID1 = @sjId`, { memberId, sjId });
	return rows[0] ? mapRetur(rows[0]) : undefined;
}

/** tSalesRetur2 grid1 (old order SJID2 desc). */
export async function listReturLines(memberId: number, sjId: number): Promise<ReturLine[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT x.*, p.NamaProduk, r.NamaPrinsipal
		 FROM dbo.tSJ2 x
		 INNER JOIN dbo.tSJ1 a ON a.SJID1 = x.SJID1
		 LEFT JOIN dbo.mProduk p ON p.MemberID = a.MemberID AND p.IDProduk = x.IDProduk
		 LEFT JOIN dbo.mPrinsipal r ON r.MemberID = p.MemberID AND r.PrinsipalID = p.PrinsipalID
		 WHERE a.MemberID = @memberId AND x.SJID1 = @sjId
		 ORDER BY x.SJID2 DESC`,
		{ memberId, sjId }
	);
	return rows.map((r) => ({
		id: String(r.SJID2),
		produkId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		namaPrinsipal: s(r.NamaPrinsipal),
		satBesar: s(r.SatBesar),
		satKecil: s(r.SatKecil),
		isiBesar: n(r.IsiBesar) || 1,
		hrgBesar: n(r.HrgBesar),
		hrgKecil: n(r.HrgKecil),
		qty1: n(r.Qty1),
		qty3: n(r.Qty3),
		qty: n(r.Qty),
		hrg: n(r.Hrg),
		kotor: n(r.Kotor),
		pot: n(r.Pot),
		netto: n(r.Netto),
		gudangId: s(r.GudangID),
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

export interface ReturHeader {
	divisiId: string;
	salesmanId: string;
	customerId: string;
	so: ReturSo;
	tgl: string;
	ppn: number;
	pot: number;
	keterangan: string;
}

/** New — the old `New` defaults: OrderID '-', MANUAL, StatusKembali 'R'; Order Reff and Curr from the Sales Order. */
export async function insertRetur(memberId: number, h: ReturHeader, actor: string): Promise<string> {
	const rows = await queryWith<{ id: number }>(
		`DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.tSJ1 (OrderID, SalesOrderID1, Tgl, OrderReff, MemberID, CustomerID, DivisiID, PPN, POT, PrinsipalID, Keterangan, GroupID,
		                       SalesmanID, StatusOrder, StatusProses, StatusByPass, CurrID, UserCreate, DateCreate, UserEdit, DateEdit, StatusKembali, Link_EX_SJID1)
		 OUTPUT INSERTED.SJID1 INTO @out
		 VALUES ('-', @soId, @tgl, @orderReff, @memberId, @customerId, @divisiId, @ppn, @pot, NULL, @keterangan, '-',
		         @salesmanId, 'MANUAL', 0, 0, @currId, @actor, GETDATE(), @actor, GETDATE(), 'R', 0);
		 SELECT id FROM @out;`,
		{
			memberId,
			actor,
			soId: Number(h.so.salesOrderId1),
			orderReff: h.so.orderId.slice(0, 25),
			currId: h.so.currId,
			tgl: h.tgl,
			customerId: h.customerId,
			divisiId: h.divisiId,
			salesmanId: h.salesmanId,
			ppn: h.ppn,
			pot: h.pot,
			keterangan: h.keterangan
		}
	);
	return String(rows[0].id);
}

/** Edit — the old edit form kept divisi, salesman, customer and sales order (static). */
export async function updateRetur(memberId: number, sjId: number, h: Pick<ReturHeader, 'tgl' | 'ppn' | 'pot' | 'keterangan'>, actor: string): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`UPDATE a SET Tgl = @tgl, PPN = @ppn, POT = @pot, Keterangan = @keterangan, UserEdit = @actor, DateEdit = GETDATE()
		 FROM dbo.tSJ1 a WHERE a.MemberID = @memberId AND a.SJID1 = @sjId AND ${SCOPE.retur};
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, sjId, actor, ...h }
	);
	return n(rows[0]?.affected) > 0;
}

/** Delete a draft with its items (the foreign key has no cascade; the stock triggers fire on the items). */
export async function deleteRetur(memberId: number, sjId: number): Promise<boolean> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('sjId', sql.BigInt, sjId);
		const own = await req().query(`SELECT 1 AS ok FROM dbo.tSJ1 a WITH (UPDLOCK) WHERE a.MemberID = @memberId AND a.SJID1 = @sjId AND ${SCOPE.retur}`);
		if (own.recordset.length === 0) return false;
		await req().query(`DELETE FROM dbo.tSJ2 WHERE SJID1 = @sjId`);
		const r = await req().query(`DELETE FROM dbo.tSJ1 WHERE MemberID = @memberId AND SJID1 = @sjId`);
		return (r.rowsAffected[0] ?? 0) > 0;
	});
}

/** Next number under `key` (<Initial>/yyMM/<code>/): the highest so far + 1, read under a lock. */
async function nextNumber(tx: sql.Transaction, memberId: number, table: 'tSJ1' | 'tAR_TRANS', column: 'OrderID' | 'BuktiID', key: string): Promise<string> {
	const last = (
		await new sql.Request(tx)
			.input('memberId', sql.Int, memberId)
			.input('key', sql.VarChar(25), key)
			.query(`SELECT MAX(${column}) AS last FROM dbo.${table} WITH (UPDLOCK, HOLDLOCK) WHERE MemberID = @memberId AND LEFT(${column}, LEN(@key)) = @key`)
	).recordset[0]?.last as string | null;
	const seq = (last ? Number(String(last).slice(-4)) || 0 : 0) + 1;
	return key + String(seq % 10000).padStart(4, '0');
}

/**
 * "Proses Approved Dokumen" — sp_Approved_SalesRetur: refuses a retur without items; numbers it
 * <Initial>/yyMM/RTS/nnnn (StatusProses 1) and books the return invoice <Initial>/yyMM/FKR/nnnn in
 * tAR_TRANS (TipeTrans 52, PPN 0, due after the customer's UmurFaktur days) with its items in
 * tAR_TRANS_Detail — all in one transaction.
 */
export async function prosesRetur(memberId: number, sjId: number, actor: string): Promise<{ ok: true; orderId: string; buktiId: string } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('sjId', sql.BigInt, sjId).input('actor', sql.VarChar(50), actor);
		const head = (
			await req().query(
				`SELECT a.OrderID, a.Tgl, a.OrderReff, a.SalesOrderID1, a.CustomerID, a.CurrID, a.PPN, m.InitialMember, ISNULL(c.UmurFaktur, 0) AS UmurFaktur,
				        (SELECT COUNT(*) FROM dbo.tSJ2 x WHERE x.SJID1 = a.SJID1) AS Lines,
				        (SELECT SUM(ISNULL(x.Kotor, 0)) FROM dbo.tSJ2 x WHERE x.SJID1 = a.SJID1) AS Kotor,
				        (SELECT SUM(ISNULL(x.Netto, 0)) FROM dbo.tSJ2 x WHERE x.SJID1 = a.SJID1) AS Netto
				 FROM dbo.tSJ1 a WITH (UPDLOCK)
				 LEFT JOIN dbo.mMember m ON m.MemberID = a.MemberID
				 LEFT JOIN dbo.mCustomer c ON c.MemberID = a.MemberID AND c.CustomerID = a.CustomerID
				 WHERE a.MemberID = @memberId AND a.SJID1 = @sjId AND ${SCOPE.retur}`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!head) return { ok: false, error: 'Retur tidak ditemukan atau sudah diproses.' };
		if (n(head.Lines) <= 0) return { ok: false, error: 'Detail Item belum ada, periksa kembali.' };
		const initial = s(head.InitialMember);
		if (!initial) return { ok: false, error: 'Initial Member belum diisi, nomor retur tidak bisa dibuat.' };
		const tgl = head.Tgl instanceof Date ? head.Tgl : new Date();
		const yymm = `${String(tgl.getUTCFullYear()).slice(2)}${String(tgl.getUTCMonth() + 1).padStart(2, '0')}`;

		let orderId = s(head.OrderID) || '-';
		if (orderId === '-') orderId = await nextNumber(tx, memberId, 'tSJ1', 'OrderID', `${initial}/${yymm}/RTS/`);
		const upd = await req()
			.input('orderId', sql.VarChar(25), orderId)
			.query(`UPDATE dbo.tSJ1 SET OrderID = @orderId, StatusProses = 1, UserDelete = @actor, DateDelete = GETDATE() WHERE MemberID = @memberId AND SJID1 = @sjId AND StatusProses = 0`);
		if ((upd.rowsAffected[0] ?? 0) !== 1) throw new Error('retur proses: header not updated');

		const buktiId = await nextNumber(tx, memberId, 'tAR_TRANS', 'BuktiID', `${initial}/${yymm}/FKR/`);
		const kotor = n(head.Kotor);
		const netto = n(head.Netto);
		const ar = await req()
			.input('buktiId', sql.VarChar(25), buktiId)
			.input('orderReff', sql.VarChar(25), s(head.OrderReff))
			.input('buktiReff', sql.VarChar(25), orderId)
			.input('ppn', sql.Decimal(18, 2), n(head.PPN))
			.input('customerId', sql.VarChar(25), s(head.CustomerID))
			.input('kotor', sql.Decimal(18, 2), kotor)
			.input('potongan', sql.Decimal(18, 2), kotor - netto)
			.input('netto', sql.Decimal(18, 2), netto)
			.input('currId', sql.VarChar(6), s(head.CurrID) || 'RP')
			.input('soId', sql.BigInt, n(head.SalesOrderID1))
			.input('umur', sql.Int, n(head.UmurFaktur))
			.query(
				`DECLARE @tgl datetime = (SELECT Tgl FROM dbo.tSJ1 WHERE SJID1 = @sjId);
				 DECLARE @out TABLE (id bigint);
				 INSERT INTO dbo.tAR_TRANS (MemberID, BuktiID, TipeTrans, Tgl, OrderReff, BuktiReff, PPN, CustomerID, TotalKotor, TotalPotongan, TotalPPN, TotalNetto,
				                            CurrID, CurrRate, CurrRateNew, UserCreate, DateCreate, Keterangan, Link_SalesOrderID1, StatusDP, StatusProses,
				                            UserDelete, DateDelete, Link_SuratJalanID1, UmurHari, TglJthTempo, ReffDokumen)
				 OUTPUT INSERTED.ARID INTO @out
				 VALUES (@memberId, @buktiId, '52', @tgl, @orderReff, @buktiReff, @ppn, @customerId, @kotor, @potongan, 0, @netto,
				         @currId, 1, 1, @actor, GETDATE(), 'RETUR PENJUALAN - ' + @buktiId, @soId, 0, 1,
				         @actor, GETDATE(), @sjId, @umur, DATEADD(day, @umur, @tgl), 'RT');
				 SELECT id FROM @out;`
			);
		const arId = Number(ar.recordset[0]?.id);
		if (!arId) throw new Error('retur proses: AR not inserted');
		const det = await req()
			.input('arId', sql.BigInt, arId)
			.query(
				`INSERT INTO dbo.tAR_TRANS_Detail (ARID, MemberID, SalesOrderID2, SJID2, StokID, IDProduk, Qty, Hrg, Pot, Kotor, Netto,
				        Qty1, Qty2, Qty3, IsiSedang, IsiBesar, SatKecil, SatSedang, SatBesar, HrgKecil, HrgSedang, HrgBesar,
				        Pot1, Pot2, Pot3, Pot4, Pot5, Pot1_Netto, Pot2_Netto, Pot3_Netto, Pot4_Netto, Pot5_Netto,
				        GudangID, TipeTrans, UserCreate, UserEdit, StatusOrder)
				 SELECT @arId, a.MemberID, a.SalesOrderID2, a.SJID2, a.StokID, a.IDProduk, a.Qty, a.Hrg, a.Pot, a.Kotor, a.Netto,
				        a.Qty1, a.Qty2, a.Qty3, a.IsiSedang, a.IsiBesar, a.SatKecil, a.SatSedang, a.SatBesar, a.HrgKecil, a.HrgSedang, a.HrgBesar,
				        a.Pot1, a.Pot2, a.Pot3, a.Pot4, a.Pot5, a.Pot1_Netto, a.Pot2_Netto, a.Pot3_Netto, a.Pot4_Netto, a.Pot5_Netto,
				        a.GudangID, a.TipeTrans, a.UserCreate, GETDATE(), a.StatusOrder
				 FROM dbo.tSJ2 a WHERE a.SJID1 = @sjId`
			);
		if ((det.rowsAffected[0] ?? 0) !== n(head.Lines)) throw new Error('retur proses: detail count mismatch');
		return { ok: true, orderId, buktiId };
	});
}

/* --------------------------------------------------------------------------------------------- */
/* Items                                                                                         */
/* --------------------------------------------------------------------------------------------- */

export interface ReturLineSave extends Omit<ReturLineInput, 'isiBesar' | 'hrgBesar' | 'hrgKecil'> {
	idProduk: number;
	gudangId: string;
}

/**
 * Save a retur item (tSalesRetur2 createForm1 / editForm1). A new item takes the product and its
 * prices from the lookup query; an edit keeps the stored ones. Totals by computeRetur.
 */
export async function saveReturLine(
	memberId: number,
	sjId: number,
	lineId: number | null,
	v: ReturLineSave,
	actor: string
): Promise<{ ok: true } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('sjId', sql.BigInt, sjId).input('actor', sql.VarChar(50), actor);
		const own = await req().query(`SELECT 1 AS ok FROM dbo.tSJ1 a WITH (UPDLOCK) WHERE a.MemberID = @memberId AND a.SJID1 = @sjId AND ${SCOPE.retur}`);
		if (own.recordset.length === 0) return { ok: false, error: 'Retur tidak ditemukan atau sudah diproses.' };
		const gudang = await req()
			.input('gudangId', sql.VarChar(25), v.gudangId)
			.query(`SELECT 1 AS ok FROM dbo.mGudang WHERE MemberID = @memberId AND GudangID = @gudangId AND StatusAktif = 1 AND TipeGudang = 'RETUR-BJ'`);
		if (gudang.recordset.length === 0) return { ok: false, error: 'Masuk Gudang harus gudang RETUR-BJ yang aktif.' };

		let p: Record<string, unknown> | undefined;
		if (lineId === null) {
			p = (await req().input('idProduk', sql.BigInt, v.idProduk).query(`SELECT ${PRODUK_COLS} ${PRODUK_FROM} AND a.IDProduk = @idProduk`)).recordset[0];
			if (!p) return { ok: false, error: 'Produk tidak tersedia untuk divisi / tipe harga customer ini.' };
		} else {
			p = (
				await req()
					.input('lineId', sql.BigInt, lineId)
					.query(`SELECT IsiBesar, HrgBesar AS HargaJualBesar, HrgKecil AS HargaJual FROM dbo.tSJ2 WITH (UPDLOCK) WHERE SJID2 = @lineId AND SJID1 = @sjId`)
			).recordset[0];
			if (!p) return { ok: false, error: 'Item tidak ditemukan.' };
		}
		const isiBesar = n(p.IsiBesar) || 1;
		const hrgBesar = n(p.HargaJualBesar);
		const hrgKecil = n(p.HargaJual);
		const t = computeRetur({ ...v, isiBesar, hrgBesar, hrgKecil });
		if (t.qty <= 0) return { ok: false, error: 'Qty tidak boleh 0.' };
		if (Math.abs(t.kotor) > 999_999_999_999.99) return { ok: false, error: 'Nilai terlalu besar.' };

		const common = (r: sql.Request) =>
			r
				.input('qty', sql.Decimal(18, 2), t.qty)
				.input('qty1', sql.Decimal(18, 2), v.qty1)
				.input('qty3', sql.Decimal(18, 2), v.qty3)
				.input('hrg', sql.Decimal(18, 2), hrgKecil)
				.input('kotor', sql.Decimal(18, 2), t.kotor)
				.input('pot', sql.Decimal(18, 2), t.pot)
				.input('netto', sql.Decimal(18, 2), t.netto)
				.input('pot1', sql.Decimal(6, 2), v.pot1)
				.input('pot2', sql.Decimal(6, 2), v.pot2)
				.input('pot3', sql.Decimal(6, 2), v.pot3)
				.input('pot4', sql.Decimal(6, 2), v.pot4)
				.input('pot5', sql.Decimal(6, 2), v.pot5)
				.input('pot2n', sql.VarChar(1), v.pot2Netto)
				.input('pot3n', sql.VarChar(1), v.pot3Netto)
				.input('pot4n', sql.VarChar(1), v.pot4Netto)
				.input('pot5n', sql.VarChar(1), v.pot5Netto)
				.input('gudangId', sql.VarChar(25), v.gudangId);

		if (lineId === null) {
			await common(req())
				.input('idProduk', sql.BigInt, Number(p.IDProduk))
				.input('stokId', sql.VarChar(25), s(p.ProdukID))
				.input('satBesar', sql.VarChar(10), s(p.SatBesar))
				.input('satSedang', sql.VarChar(10), s(p.SatSedang))
				.input('satKecil', sql.VarChar(10), s(p.SatKecil))
				.input('isiBesar', sql.Int, isiBesar)
				.input('isiSedang', sql.Int, n(p.IsiSedang) || 1)
				.input('hrgBesar', sql.Decimal(18, 2), hrgBesar)
				.input('hrgSedang', sql.Decimal(18, 2), n(p.HargaJualSedang))
				.query(
					`INSERT INTO dbo.tSJ2 (SJID1, MemberID, StokID, IDProduk, Qty, Hrg, Pot, Kotor, Ongkir, Netto, Qty1, Qty2, Qty3,
					        IsiSedang, IsiBesar, SatKecil, SatSedang, SatBesar, HrgKecil, HrgSedang, HrgBesar,
					        Pot1, Pot2, Pot3, Pot4, Pot5, Pot1_Netto, Pot2_Netto, Pot3_Netto, Pot4_Netto, Pot5_Netto,
					        GudangID, TipeTrans, UserCreate, DateCreate, UserEdit, DateEdit)
					 VALUES (@sjId, @memberId, @stokId, @idProduk, @qty, @hrg, @pot, @kotor, 0, @netto, @qty1, 0, @qty3,
					        @isiSedang, @isiBesar, @satKecil, @satSedang, @satBesar, @hrg, @hrgSedang, @hrgBesar,
					        @pot1, @pot2, @pot3, @pot4, @pot5, 'N', @pot2n, @pot3n, @pot4n, @pot5n,
					        @gudangId, '+', @actor, GETDATE(), @actor, GETDATE())`
				);
		} else {
			await common(req())
				.input('lineId', sql.BigInt, lineId)
				.query(
					`UPDATE dbo.tSJ2 SET Qty = @qty, Qty1 = @qty1, Qty3 = @qty3, Hrg = @hrg, Kotor = @kotor, Pot = @pot, Netto = @netto,
					        Pot1 = @pot1, Pot2 = @pot2, Pot3 = @pot3, Pot4 = @pot4, Pot5 = @pot5,
					        Pot2_Netto = @pot2n, Pot3_Netto = @pot3n, Pot4_Netto = @pot4n, Pot5_Netto = @pot5n,
					        GudangID = @gudangId, UserEdit = @actor, DateEdit = GETDATE()
					 WHERE SJID2 = @lineId AND SJID1 = @sjId`
				);
		}
		return { ok: true };
	});
}

export async function deleteReturLine(memberId: number, sjId: number, lineId: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`DELETE x FROM dbo.tSJ2 x INNER JOIN dbo.tSJ1 a ON a.SJID1 = x.SJID1
		 WHERE a.MemberID = @memberId AND a.SJID1 = @sjId AND ${SCOPE.retur} AND x.SJID2 = @lineId;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, sjId, lineId }
	);
	return n(rows[0]?.affected) > 0;
}
