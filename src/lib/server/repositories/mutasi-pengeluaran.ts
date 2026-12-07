import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import type {
	JenisMutasi,
	Mutasi,
	MutasiCetak,
	MutasiCustomer,
	MutasiLine,
	MutasiLookups,
	MutasiProduk,
	MutasiTab,
	MutasiTotals
} from '$lib/types/mutasi-pengeluaran';

/**
 * Mutasi Pengeluaran — see $lib/types/mutasi-pengeluaran. The grids are tMutasiOut1 /
 * tMutasiOut1_History, the form rules tMutasiOut1 / tMutasiOut2's, and the process
 * sp_Approved_MutasiOut, run in one transaction with the same numbers. Everything is limited to
 * the user's member; the joins to warehouses, divisi, customers and couriers carry the member
 * too, where the old queries matched some of them on the code alone.
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const isoMinute = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 16).replace('T', ' ') : '');

const SCOPE: Record<MutasiTab, string> = {
	mutasi: `a.StatusProses = 0`,
	history: `a.StatusProses = 1`
};

const BASE = `FROM dbo.tStok1 a
	LEFT JOIN dbo.mGudang d ON d.MemberID = a.MemberID AND d.GudangID = a.GudangIDAsal
	LEFT JOIN dbo.mGudang e ON e.MemberID = a.MemberID AND e.GudangID = a.GudangIDTujuan
	LEFT JOIN dbo.mDivisi f ON f.MemberID = a.MemberID AND f.DivisiID = a.DivisiID
	LEFT JOIN dbo.mCustomer g ON g.MemberID = a.MemberID AND g.CustomerID = a.CustomerID
	LEFT JOIN dbo.mEkspedisi k ON k.MemberID = a.MemberID AND k.EkspedisiID = a.EkspedisiID
	OUTER APPLY (SELECT COUNT(*) AS TotalItem, SUM(ISNULL(x.Qty, 0)) AS TotalQty FROM dbo.tStok2 x WHERE x.StokID1 = a.StokID1) t
	WHERE a.MemberID = @memberId AND a.JenisDokumen = '52-MUTASI'`;
const from = (tab: MutasiTab) => `${BASE} AND ${SCOPE[tab]}`;

const COLUMN_MAP: SqlColumnMap = {
	orderId: 'a.OrderID',
	noTerima: 'a.StatusOrder',
	tgl: 'a.Tgl',
	jenisTransaksi: 'a.JenisTransaksi',
	orderReff: 'a.OrderReff',
	namaDivisi: 'f.NamaDivisi',
	customerName: 'g.CustomerName',
	namaGudangAsal: 'd.NamaGudang',
	namaGudangTujuan: 'e.NamaGudang',
	namaEkspedisi: 'k.NamaEkspedisi',
	keterangan: 'a.Keterangan',
	tglProses: 'a.DateDelete',
	totalItem: 'ISNULL(t.TotalItem, 0)',
	totalQty: 'ISNULL(t.TotalQty, 0)'
};
const SEARCH = ['a.OrderID', 'a.StatusOrder', 'a.OrderReff', 'g.CustomerName', 'd.NamaGudang', 'e.NamaGudang', 'k.NamaEkspedisi', 'a.Keterangan'];

const SELECT = `a.StokID1, a.OrderID, a.StatusOrder, a.Tgl, a.JenisTransaksi, a.OrderReff, a.DivisiID, f.NamaDivisi,
	a.CustomerID, g.CustomerName, a.Alamat, a.CP1, a.NoHP, a.GudangIDAsal, d.NamaGudang AS NamaGudangAsal,
	a.GudangIDTujuan, e.NamaGudang AS NamaGudangTujuan, a.Keterangan, a.EkspedisiID, k.NamaEkspedisi, a.DateDelete,
	ISNULL(t.TotalItem, 0) AS TotalItem, ISNULL(t.TotalQty, 0) AS TotalQty`;

function mapRow(r: Record<string, unknown>): Mutasi {
	const processed = r.DateDelete instanceof Date;
	return {
		id: String(r.StokID1),
		orderId: s(r.OrderID),
		noTerima: processed ? s(r.StatusOrder) : '',
		tgl: isoDate(r.Tgl),
		jenisTransaksi: s(r.JenisTransaksi),
		orderReff: s(r.OrderReff),
		divisiId: s(r.DivisiID),
		namaDivisi: s(r.NamaDivisi),
		customerId: s(r.CustomerID),
		customerName: s(r.CustomerName),
		alamat: s(r.Alamat),
		cp1: s(r.CP1),
		noHp: s(r.NoHP),
		gudangAsal: s(r.GudangIDAsal),
		namaGudangAsal: s(r.NamaGudangAsal),
		gudangTujuan: s(r.GudangIDTujuan),
		namaGudangTujuan: s(r.NamaGudangTujuan),
		keterangan: s(r.Keterangan),
		ekspedisiId: r.EkspedisiID == null ? '' : String(r.EkspedisiID),
		namaEkspedisi: s(r.NamaEkspedisi),
		tglProses: isoMinute(r.DateDelete),
		totalItem: n(r.TotalItem),
		totalQty: n(r.TotalQty)
	};
}

/** tMutasiOut1 / tMutasiOut1_History grid1 (old order StokID1 desc). */
export async function listMutasi(memberId: number, tab: MutasiTab, params: PaginationParams): Promise<PaginatedResult<Mutasi> & { totals: MutasiTotals }> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.StokID1 DESC'] });
	const sum = (
		await queryWith<Record<string, unknown>>(`SELECT COUNT(*) AS n, SUM(ISNULL(t.TotalItem, 0)) AS i, SUM(ISNULL(t.TotalQty, 0)) AS q ${from(tab)}${where}`, bound)
	)[0];
	const total = n(sum?.n);
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 10));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${from(tab)}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapRow), total, page, pageSize, totalPages, totals: { totalItem: n(sum?.i), totalQty: n(sum?.q) } };
}

export async function getMutasi(memberId: number, tab: MutasiTab, id: number): Promise<Mutasi | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${from(tab)} AND a.StokID1 = @id`, { memberId, id });
	return rows[0] ? mapRow(rows[0]) : undefined;
}

/** tMutasiOut2 / tMutasiOut11_History grid1 (old order StokID2 desc). */
export async function listMutasiLines(memberId: number, id: number): Promise<MutasiLine[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT x.StokID2, x.StokID, p.NamaProduk, x.SatKecil, x.Qty
		 FROM dbo.tStok2 x
		 INNER JOIN dbo.tStok1 a ON a.StokID1 = x.StokID1
		 LEFT JOIN dbo.mProduk p ON p.IDProduk = x.IDProduk
		 WHERE a.MemberID = @memberId AND a.JenisDokumen = '52-MUTASI' AND x.StokID1 = @id
		 ORDER BY x.StokID2 DESC`,
		{ memberId, id }
	);
	return rows.map((r) => ({ id: String(r.StokID2), produkId: s(r.StokID), namaProduk: s(r.NamaProduk), satKecil: s(r.SatKecil), qty: n(r.Qty) }));
}

/* --------------------------------------------------------------------------------------------- */
/* Lookups                                                                                       */
/* --------------------------------------------------------------------------------------------- */

export async function getMutasiLookups(memberId: number): Promise<MutasiLookups> {
	const rows = await queryWith<{ GudangID: string; NamaGudang: string | null }>(
		`SELECT GudangID, NamaGudang FROM dbo.mGudang WHERE MemberID = @memberId AND StatusAktif = 1 AND TipeGudang LIKE '%-BJ' ORDER BY GudangID`,
		{ memberId }
	);
	return { gudang: rows.map((r) => ({ value: s(r.GudangID), label: `${s(r.GudangID)} — ${s(r.NamaGudang)}` })) };
}

export async function gudangValid(memberId: number, gudangId: string): Promise<boolean> {
	return (await getMutasiLookups(memberId)).gudang.some((o) => o.value === gudangId);
}

/** ddw_mCustomer: every customer of the member. */
export async function listMutasiCustomers(memberId: number): Promise<MutasiCustomer[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT CustomerID, CustomerName, CustomerAddress, KontakPerson1, Phone FROM dbo.mCustomer WHERE MemberID = @memberId ORDER BY CustomerID`,
		{ memberId }
	);
	return rows.map((r) => ({ customerId: s(r.CustomerID), customerName: s(r.CustomerName), alamat: s(r.CustomerAddress), kontak: s(r.KontakPerson1), phone: s(r.Phone) }));
}

export async function getMutasiCustomer(memberId: number, customerId: string): Promise<MutasiCustomer | undefined> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT CustomerID, CustomerName, CustomerAddress, KontakPerson1, Phone FROM dbo.mCustomer WHERE MemberID = @memberId AND CustomerID = @customerId`,
		{ memberId, customerId }
	);
	const r = rows[0];
	return r ? { customerId: s(r.CustomerID), customerName: s(r.CustomerName), alamat: s(r.CustomerAddress), kontak: s(r.KontakPerson1), phone: s(r.Phone) } : undefined;
}

/**
 * The products a draft's line may take (ddw_mProduk_by_Divisi: the draft's divisi, active, with a
 * price for the default Tipe Harga R) and the stock left of each in the source warehouse
 * (TF_Produk_Gudang_RB from the warehouse's latest opening period, as the old Calculate rule did).
 */
const DRAFT_DECL = `DECLARE @div varchar(25), @gudang varchar(25);
	SELECT @div = DivisiID, @gudang = GudangIDAsal FROM dbo.tStok1
	WHERE StokID1 = @id AND MemberID = @memberId AND JenisDokumen = '52-MUTASI' AND StatusProses = 0;`;
const ELIGIBLE = `a.MemberID = @memberId AND a.DivisiID = @div AND a.StatusAktif = 1
	AND EXISTS (SELECT 1 FROM dbo.mProdukTipeHarga b WHERE b.IDProduk = a.IDProduk AND b.TipeHarga = 'R')`;

export async function listMutasiProduk(memberId: number, id: number): Promise<MutasiProduk[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`${DRAFT_DECL}
		 DECLARE @periode datetime = ISNULL((SELECT MAX(Periode) FROM dbo.mProduk_AwalGudang WHERE MemberID = @memberId AND GudangID = @gudang), '2024-01-01');
		 SELECT a.IDProduk, a.ProdukID, a.NamaProduk, a.SatKecil, ISNULL(t.xQtyAkhir, 0) AS StokAkhir
		 FROM dbo.mProduk a
		 LEFT JOIN dbo.TF_Produk_Gudang_RB(@memberId, @gudang, @periode) t ON t.IDProduk = a.IDProduk
		 WHERE ${ELIGIBLE}
		 ORDER BY a.PrinsipalID, a.ProdukID`,
		{ memberId, id }
	);
	return rows.map((r) => ({ idProduk: String(r.IDProduk), produkId: s(r.ProdukID), namaProduk: s(r.NamaProduk), satKecil: s(r.SatKecil), stokAkhir: n(r.StokAkhir) }));
}

/* --------------------------------------------------------------------------------------------- */
/* Drafts                                                                                        */
/* --------------------------------------------------------------------------------------------- */

export interface MutasiEdit {
	jenisTransaksi: JenisMutasi;
	customerId: string | null;
	alamat: string;
	cp1: string;
	noHp: string;
	orderReff: string;
	keterangan: string;
}

export interface MutasiNew extends MutasiEdit {
	tgl: string;
	gudangAsal: string;
	gudangTujuan: string;
}

/** createForm1 with the New / Insert rules: a '-' draft of the member's first divisi. */
export async function insertMutasi(memberId: number, m: MutasiNew, actor: string): Promise<string> {
	const rows = await queryWith<{ id: number }>(
		`DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.tStok1 (JenisDokumen, JenisTransaksi, OrderID, Tgl, OrderReff, MemberID, DivisiID, CustomerID, GudangIDAsal, GudangIDTujuan,
		                         CabangIDAwal, CabangIDTujuan, Keterangan, StatusOrder, StatusProses, Alamat, CP1, NoHP,
		                         UserCreate, DateCreate, UserEdit, DateEdit)
		 OUTPUT INSERTED.StokID1 INTO @out
		 VALUES ('52-MUTASI', @jenisTransaksi, '-', @tgl, @orderReff, @memberId,
		         (SELECT MIN(DivisiID) FROM dbo.mDivisi WHERE MemberID = @memberId), @customerId, @gudangAsal, @gudangTujuan,
		         @memberId, @memberId, @keterangan, 'MANUAL', 0, @alamat, @cp1, @noHp,
		         @actor, GETDATE(), @actor, GETDATE());
		 SELECT id FROM @out;`,
		{ memberId, actor, ...m }
	);
	return String(rows[0].id);
}

/** editForm1: what the old form left editable (the date and warehouses were static there). */
export async function updateMutasi(memberId: number, id: number, m: MutasiEdit, actor: string): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(
		`UPDATE dbo.tStok1
		 SET JenisTransaksi = @jenisTransaksi, CustomerID = @customerId, Alamat = @alamat, CP1 = @cp1, NoHP = @noHp,
		     OrderReff = @orderReff, Keterangan = @keterangan, UserEdit = @actor, DateEdit = GETDATE()
		 WHERE StokID1 = @id AND MemberID = @memberId AND JenisDokumen = '52-MUTASI' AND StatusProses = 0;
		 SELECT @@ROWCOUNT AS n;`,
		{ memberId, id, actor, ...m }
	);
	return n(rows[0]?.n) > 0;
}

/** Delete a draft with its items (the old grid's Delete, which left the items to the foreign key). */
export async function deleteMutasi(memberId: number, id: number): Promise<boolean> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('id', sql.BigInt, id);
		const own = await req().query(
			`SELECT 1 AS ok FROM dbo.tStok1 WITH (UPDLOCK) WHERE StokID1 = @id AND MemberID = @memberId AND JenisDokumen = '52-MUTASI' AND StatusProses = 0`
		);
		if (own.recordset.length === 0) return false;
		await req().query(`DELETE FROM dbo.tStok2 WHERE StokID1 = @id`);
		const r = await req().query(`DELETE FROM dbo.tStok1 WHERE StokID1 = @id AND MemberID = @memberId`);
		return (r.rowsAffected[0] ?? 0) > 0;
	});
}

/**
 * tMutasiOut2 createForm1 with its New and Calculate rules: Qty (Kecil) only, out of the source
 * warehouse (TipeTrans '-'), the product's units copied. The old form's prices stayed hidden and
 * empty, so Harga / Kotor / Netto are left NULL as it left them.
 */
export async function addMutasiLine(memberId: number, id: number, idProduk: number, qty: number, actor: string): Promise<{ ok: true } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('id', sql.BigInt, id);
		const head = await req().query(
			`SELECT StokID1 FROM dbo.tStok1 WITH (UPDLOCK) WHERE StokID1 = @id AND MemberID = @memberId AND JenisDokumen = '52-MUTASI' AND StatusProses = 0`
		);
		if (head.recordset.length === 0) return { ok: false, error: 'Mutasi tidak ditemukan atau sudah diproses.' };
		const r = await req()
			.input('idProduk', sql.BigInt, idProduk)
			.input('qty', sql.Decimal(18, 0), qty)
			.input('actor', sql.VarChar(50), actor)
			.query(
				`${DRAFT_DECL}
				 INSERT INTO dbo.tStok2 (StokID1, MemberID, GudangID, StokID, IDProduk, Qty, Qty1, Qty2, Qty3, IsiSedang, IsiBesar, SatKecil, SatSedang, SatBesar,
				                         HrgBesar, Pot1, Pot2, Pot1_Netto, Pot2_Netto, TipeTrans, Link_PurchaseOrderID2, UserCreate, UserEdit, DateCreate, DateEdit)
				 SELECT @id, @memberId, @gudang, a.ProdukID, a.IDProduk, @qty, 0, 0, @qty,
				        ISNULL(NULLIF(a.IsiSedang, 0), 1), ISNULL(NULLIF(a.IsiBesar, 0), 1), a.SatKecil, a.SatSedang, a.SatBesar,
				        ISNULL(a.HargaJualBesar, 0), 0, 0, 'N', 'N', '-', 0, @actor, @actor, GETDATE(), GETDATE()
				 FROM dbo.mProduk a WHERE ${ELIGIBLE} AND a.IDProduk = @idProduk;
				 SELECT @@ROWCOUNT AS n;`
			);
		if (n(r.recordset[0]?.n) !== 1) return { ok: false, error: 'Produk tidak ditemukan di divisi mutasi ini.' };
		return { ok: true };
	});
}

export async function deleteMutasiLine(memberId: number, id: number, lineId: number): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(
		`DELETE x FROM dbo.tStok2 x INNER JOIN dbo.tStok1 a ON a.StokID1 = x.StokID1
		 WHERE a.MemberID = @memberId AND a.JenisDokumen = '52-MUTASI' AND a.StatusProses = 0 AND a.StokID1 = @id AND x.StokID2 = @lineId;
		 SELECT @@ROWCOUNT AS n;`,
		{ memberId, id, lineId }
	);
	return n(rows[0]?.n) > 0;
}

/* --------------------------------------------------------------------------------------------- */
/* Proses Approved Dokumen                                                                        */
/* --------------------------------------------------------------------------------------------- */

/** The next <key>nnnn among the member's tStok1 numbers, read under a lock (the old MAX + 1). */
const nextNo = (v: string, key: string) => `DECLARE @${v} varchar(25) = ${key} + RIGHT(FORMAT(CONVERT(int, RIGHT(ISNULL(
		(SELECT MAX(OrderID) FROM dbo.tStok1 WITH (UPDLOCK, HOLDLOCK) WHERE MemberID = @memberId AND LEFT(OrderID, LEN(${key})) = ${key}),
		${key} + '0000'), 4)) + 1000001, '00000000'), 4);`;

/**
 * sp_Approved_MutasiOut: refuses a draft without items or whose two warehouses are the same; then
 * numbers it TRK, marks it and its items processed, and books the receipt — a '02-Mutasi' copy
 * numbered TRM, its items into the destination warehouse as '+'. Both numbers run per month of
 * the document's date.
 */
export async function prosesMutasi(memberId: number, id: number, actor: string): Promise<{ ok: true; orderId: string; noTerima: string } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('id', sql.BigInt, id).input('actor', sql.VarChar(50), actor);
		const head = (
			await req().query(
				`SELECT a.GudangIDAsal, a.GudangIDTujuan, m.InitialMember, (SELECT COUNT(*) FROM dbo.tStok2 x WHERE x.StokID1 = a.StokID1) AS Lines
				 FROM dbo.tStok1 a WITH (UPDLOCK) LEFT JOIN dbo.mMember m ON m.MemberID = a.MemberID
				 WHERE a.StokID1 = @id AND a.MemberID = @memberId AND a.JenisDokumen = '52-MUTASI' AND a.StatusProses = 0`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!head) return { ok: false, error: 'Mutasi tidak ditemukan atau sudah diproses.' };
		const lines = n(head.Lines);
		if (lines <= 0) return { ok: false, error: 'Gagal Proses disebabkan detail item belum ada, periksa kembali' };
		if (s(head.GudangIDAsal) === s(head.GudangIDTujuan)) return { ok: false, error: 'Gagal Proses disebabkan Gudang Awal & Tujuan sama, periksa kembali' };
		const initial = s(head.InitialMember);
		if (!initial) return { ok: false, error: 'Initial Member belum diisi, nomor mutasi tidak bisa dibuat.' };

		const r = await req()
			.input('initial', sql.VarChar(4), initial)
			.input('lines', sql.Int, lines)
			.query(
				`DECLARE @tgl datetime = (SELECT Tgl FROM dbo.tStok1 WHERE StokID1 = @id);
				 DECLARE @now datetime = GETDATE();
				 DECLARE @trkKey varchar(25) = @initial + '/' + FORMAT(@tgl, 'yyMM') + '/TRK/';
				 DECLARE @trmKey varchar(25) = @initial + '/' + FORMAT(@tgl, 'yyMM') + '/TRM/';
				 ${nextNo('trk', '@trkKey')}
				 ${nextNo('trm', '@trmKey')}

				 UPDATE dbo.tStok1 SET OrderID = @trk, StatusProses = 1, UserDelete = @actor, DateDelete = @now, StatusOrder = @trm
				 WHERE StokID1 = @id AND StatusProses = 0;
				 IF @@ROWCOUNT <> 1 THROW 50001, 'mutasi: header not updated', 1;

				 UPDATE dbo.tStok2 SET StatusProses = 1, UserDelete = @actor, DateDelete = @now WHERE StokID1 = @id;
				 IF @@ROWCOUNT <> @lines THROW 50002, 'mutasi: detail count mismatch', 1;

				 DECLARE @out TABLE (id bigint);
				 INSERT INTO dbo.tStok1 (JenisDokumen, JenisTransaksi, OrderID, Tgl, OrderReff, MemberID, DivisiID, CustomerID,
				                         GudangIDAsal, GudangIDTujuan, CabangIDAwal, CabangIDTujuan, PrinsipalID, Keterangan, StatusOrder, StatusProses,
				                         UserCreate, DateCreate, UserDelete, DateDelete)
				 OUTPUT INSERTED.StokID1 INTO @out
				 SELECT '02-Mutasi', JenisTransaksi, @trm, Tgl, OrderReff, MemberID, DivisiID, CustomerID,
				        GudangIDAsal, GudangIDTujuan, CabangIDAwal, CabangIDTujuan, PrinsipalID, Keterangan, @trm, 1,
				        UserCreate, DateCreate, @actor, @now
				 FROM dbo.tStok1 WHERE StokID1 = @id;
				 DECLARE @in bigint = (SELECT id FROM @out);
				 IF @in IS NULL THROW 50003, 'mutasi: receipt not created', 1;

				 INSERT INTO dbo.tStok2 (StokID1, MemberID, GudangID, IDProduk, StokID, Qty, Hrg, Pot, Kotor, Netto, Qty1, Qty2, Qty3,
				                         IsiSedang, IsiBesar, SatKecil, SatSedang, SatBesar, HrgKecil, HrgSedang, HrgBesar,
				                         Pot1, Pot2, Pot1_Netto, Pot2_Netto, TipeTrans, StatusProses,
				                         UserCreate, UserEdit, DateCreate, DateEdit, UserDelete, DateDelete)
				 SELECT @in, x.MemberID, a.GudangIDTujuan, x.IDProduk, x.StokID, x.Qty, x.Hrg, x.Pot, x.Kotor, x.Netto, x.Qty1, x.Qty2, x.Qty3,
				        x.IsiSedang, x.IsiBesar, x.SatKecil, x.SatSedang, x.SatBesar, x.HrgKecil, x.HrgSedang, x.HrgBesar,
				        x.Pot1, x.Pot2, x.Pot1_Netto, x.Pot2_Netto, '+', 1,
				        x.UserCreate, x.UserEdit, x.DateCreate, x.DateEdit, @actor, @now
				 FROM dbo.tStok2 x INNER JOIN dbo.tStok1 a ON a.StokID1 = x.StokID1
				 WHERE x.StokID1 = @id;
				 IF @@ROWCOUNT <> @lines THROW 50002, 'mutasi: receipt detail count mismatch', 1;

				 SELECT @trk AS trk, @trm AS trm;`
			);
		const row = r.recordset[0] as { trk: string; trm: string };
		return { ok: true, orderId: s(row.trk), noTerima: s(row.trm) };
	});
}

/* --------------------------------------------------------------------------------------------- */
/* History                                                                                       */
/* --------------------------------------------------------------------------------------------- */

/** "Ekspedisi" (dialog_ekspedisi) on a processed loan. */
export async function setMutasiEkspedisi(memberId: number, id: number, ekspedisiId: number, actor: string): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(
		`UPDATE dbo.tStok1 SET EkspedisiID = @ekspedisiId, UserEdit = @actor, DateEdit = GETDATE()
		 WHERE StokID1 = @id AND MemberID = @memberId AND JenisDokumen = '52-MUTASI' AND StatusProses = 1 AND JenisTransaksi = 'M-PJM';
		 SELECT @@ROWCOUNT AS n;`,
		{ memberId, id, ekspedisiId, actor }
	);
	return n(rows[0]?.n) > 0;
}

/** The data of sp_rpt_inv_form_MutasiInOut / sp_rpt_inv_CetakSJ_Pinjaman for a processed transfer (items in StokID2 order). */
export async function getMutasiCetak(memberId: number, id: number): Promise<(MutasiCetak & { jenisTransaksi: string }) | undefined> {
	const head = await getMutasi(memberId, 'history', id);
	if (!head) return undefined;
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT f.ProdukID, f.NamaProduk, b.Qty FROM dbo.tStok2 b LEFT JOIN dbo.mProduk f ON f.IDProduk = b.IDProduk WHERE b.StokID1 = @id ORDER BY b.StokID2`,
		{ id }
	);
	return {
		jenisTransaksi: head.jenisTransaksi,
		orderId: head.orderId,
		tgl: head.tgl,
		keterangan: head.keterangan,
		namaGudangAsal: head.namaGudangAsal,
		namaGudangTujuan: head.namaGudangTujuan,
		customerName: head.customerName,
		alamat: head.alamat,
		cp1: head.cp1,
		noHp: head.noHp,
		namaEkspedisi: head.namaEkspedisi,
		lines: rows.map((r) => ({ produkId: s(r.ProdukID), namaProduk: s(r.NamaProduk), qty: n(r.Qty) }))
	};
}
