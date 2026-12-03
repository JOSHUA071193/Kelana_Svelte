import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import type { BarangMasukItem, BarangMasukPrint, BarangMasukRow, KartuStokHead, KartuStokLookups, KartuStokPilihan, KartuStokRow, MutasiPilihan, MutasiRow, MutasiTotals } from '$lib/types/report-inventory';

/**
 * Laporan Barang Masuk — see $lib/types/report-inventory. The list is sp_retrieve_daftar_lbm: the
 * member's approved receipts (tStok1 '01-BELI', StatusProses 1) dated in the saved month, with the
 * supplier, receiving warehouse, the P.O's date and its Pra PO's Jenis Transaksi and customer.
 * Every join is also matched on MemberID (the procedure left that to the Cabang filter).
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => Number(v ?? 0) || 0;
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);

const FROM = `FROM dbo.tStok1 a
	INNER JOIN dbo.mSupplier b WITH (NOLOCK) ON b.MemberID = a.MemberID AND b.SupplierID = a.SupplierID
	LEFT JOIN dbo.mGudang d WITH (NOLOCK) ON d.MemberID = a.MemberID AND d.GudangID = a.GudangIDTujuan
	LEFT JOIN dbo.tPurchaseOrder1 e WITH (NOLOCK) ON e.MemberID = a.MemberID AND e.PurchaseOrderID1 = a.Link_PurchaseOrderID1
	LEFT JOIN dbo.tPraPurchaseOrder1 f WITH (NOLOCK) ON f.PraPOID1 = e.Link_PraPOID1
	LEFT JOIN dbo.mCustomer g WITH (NOLOCK) ON g.MemberID = a.MemberID AND g.CustomerID = f.CustomerID
	WHERE a.MemberID = @memberId AND a.JenisDokumen = '01-BELI' AND a.StatusProses = 1`;
const IN_MONTH = ` AND a.Tgl >= @awal AND a.Tgl < DATEADD(month, 1, @awal)`;

const SELECT = `a.StokID1, a.OrderID, a.Tgl AS TglTerimaBarang, a.OrderReff AS NoPO, e.Tgl AS TglPO, a.SJSupplier, b.NamaSupplier,
	d.NamaGudang AS NamaGudangTerima, f.JenisTransaksi, g.CustomerName`;

const COLUMN_MAP: SqlColumnMap = {
	orderId: 'a.OrderID',
	tglTerima: 'a.Tgl',
	noPo: 'a.OrderReff',
	tglPo: 'e.Tgl',
	sjSupplier: 'a.SJSupplier',
	namaSupplier: 'b.NamaSupplier',
	namaGudang: 'd.NamaGudang',
	jenisTransaksi: 'f.JenisTransaksi',
	customerName: 'g.CustomerName'
};
const SEARCH = ['a.OrderID', 'a.OrderReff', 'a.SJSupplier', 'b.NamaSupplier', 'd.NamaGudang', 'f.JenisTransaksi', 'g.CustomerName'];

function mapRow(r: Record<string, unknown>): BarangMasukRow {
	return {
		id: String(r.StokID1),
		orderId: s(r.OrderID),
		tglTerima: isoDate(r.TglTerimaBarang),
		noPo: s(r.NoPO),
		tglPo: isoDate(r.TglPO),
		sjSupplier: s(r.SJSupplier),
		namaSupplier: s(r.NamaSupplier),
		namaGudang: s(r.NamaGudangTerima),
		jenisTransaksi: s(r.JenisTransaksi),
		customerName: s(r.CustomerName)
	};
}

/** ReportINV1_LBM1 grid1: the month's receipts under search, filters and sort; newest first, as the procedure. */
export async function listBarangMasuk(memberId: number, periode: string, params: PaginationParams): Promise<PaginatedResult<BarangMasukRow>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, awal: `${periode}-01`, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = IN_MONTH + clauses.map((c) => ` AND ${c}`).join('');
	const order = params.sortBy
		? buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.StokID1 DESC'] })
		: 'a.Tgl DESC, a.StokID1 DESC';

	const total = n((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n);
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 10));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapRow), total, page, pageSize, totalPages };
}

/** One approved receipt of the member (any month), for the item list under the grid. */
export async function getBarangMasuk(memberId: number, id: number): Promise<BarangMasukRow | null> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} AND a.StokID1 = @id`, { memberId, id });
	return rows[0] ? mapRow(rows[0]) : null;
}

/* ---- Detail Barang (ReportINV1_LBM2) -------------------------------------------------------- */

const ITEMS = `SELECT x.StokID1, x.StokID2, x.StokID, c.NamaProduk, ISNULL(x.Qty, 0) AS Qty
	FROM dbo.tStok2 x
	INNER JOIN dbo.tStok1 a ON a.StokID1 = x.StokID1
	LEFT JOIN dbo.mProduk c WITH (NOLOCK) ON c.MemberID = a.MemberID AND c.IDProduk = x.IDProduk`;

const mapItem = (r: Record<string, unknown>): BarangMasukItem => ({ id: String(r.StokID2), stokId: s(r.StokID), namaProduk: s(r.NamaProduk), qty: n(r.Qty) });

export async function listBarangMasukItems(memberId: number, id: number): Promise<BarangMasukItem[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`${ITEMS} WHERE a.MemberID = @memberId AND a.JenisDokumen = '01-BELI' AND a.StatusProses = 1 AND x.StokID1 = @id ORDER BY x.StokID2`,
		{ memberId, id }
	);
	return rows.map(mapItem);
}

/* ---- Print Laporan (rpt_inv_daftar_LBM2.mrt / sp_rpt_inv_daftar_LBM2) ----------------------- */

/** Every receipt of the month that has items, with them, newest first (the procedure joined the lines). */
export async function getBarangMasukReport(memberId: number, periode: string): Promise<BarangMasukPrint[]> {
	const bound = { memberId, awal: `${periode}-01` };
	const [heads, lines] = await Promise.all([
		queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM}${IN_MONTH} ORDER BY a.Tgl DESC, a.StokID1 DESC`, bound),
		queryWith<Record<string, unknown>>(`${ITEMS} WHERE x.StokID1 IN (SELECT a.StokID1 ${FROM}${IN_MONTH}) ORDER BY x.StokID2`, bound)
	]);
	const byLbm = new Map<string, BarangMasukItem[]>();
	for (const r of lines) {
		const key = String(r.StokID1);
		const list = byLbm.get(key) ?? [];
		list.push(mapItem(r));
		byLbm.set(key, list);
	}
	return heads
		.map((h) => {
			const row = mapRow(h);
			const items = byLbm.get(row.id) ?? [];
			return { ...row, items, totalQty: items.reduce((t, i) => t + i.qty, 0) };
		})
		.filter((r) => r.items.length > 0);
}

/* --- Kartu Stok Barang ------------------------------------------------------------------------ */

/** The "Pilih Data" choice kept for the user (LineID2 = product, GudangID, Periode). */
export async function getKartuStokPilihan(user: string): Promise<KartuStokPilihan> {
	const rows = await queryWith<{ LineID2: number | null; GudangID: string | null; Periode: Date | null }>(
		`SELECT LineID2, GudangID, Periode FROM dbo.aspnet_Users_Parameters WHERE UserName = @user`,
		{ user }
	);
	const r = rows[0];
	const now = new Date();
	return {
		idProduk: n(r?.LineID2),
		gudangId: s(r?.GudangID),
		periode: isoDate(r?.Periode).slice(0, 7) || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
	};
}

export async function saveKartuStokPilihan(user: string, p: KartuStokPilihan): Promise<void> {
	await queryWith(
		`UPDATE dbo.aspnet_Users_Parameters SET LineID2 = @idProduk, GudangID = @gudangId, Periode = @periode WHERE UserName = @user`,
		{ user, idProduk: p.idProduk, gudangId: p.gudangId, periode: `${p.periode}-01` }
	);
}

/** The dialog's lookups: ddw_mPrinsipal, ddw_mProduk_all and ddw_gudang_bj. */
export async function getKartuStokLookups(memberId: number): Promise<KartuStokLookups> {
	const [prinsipal, produk, gudang] = await Promise.all([
		queryWith<{ PrinsipalID: string; NamaPrinsipal: string }>(
			`SELECT PrinsipalID, NamaPrinsipal FROM dbo.mPrinsipal WITH (NOLOCK) WHERE MemberID = @memberId ORDER BY PrinsipalID`,
			{ memberId }
		),
		queryWith<{ IDProduk: number; ProdukID: string; NamaProduk: string; PrinsipalID: string; NamaPrinsipal: string }>(
			`SELECT a.IDProduk, a.ProdukID, a.NamaProduk, a.PrinsipalID, b.NamaPrinsipal
			FROM dbo.mProduk a WITH (NOLOCK)
			LEFT JOIN dbo.mPrinsipal b WITH (NOLOCK) ON b.MemberID = a.MemberID AND b.PrinsipalID = a.PrinsipalID
			WHERE a.MemberID = @memberId ORDER BY a.PrinsipalID, a.ProdukID`,
			{ memberId }
		),
		queryWith<{ GudangID: string; NamaGudang: string }>(
			`SELECT GudangID, NamaGudang FROM dbo.mGudang WITH (NOLOCK)
			WHERE MemberID = @memberId AND StatusAktif = 1 AND TipeGudang LIKE '%-BJ' ORDER BY GudangID`,
			{ memberId }
		)
	]);
	return {
		prinsipal: prinsipal.map((r) => ({ prinsipalId: s(r.PrinsipalID), namaPrinsipal: s(r.NamaPrinsipal) })),
		produk: produk.map((r) => ({
			idProduk: String(r.IDProduk),
			produkId: s(r.ProdukID),
			namaProduk: s(r.NamaProduk),
			prinsipalId: s(r.PrinsipalID),
			namaPrinsipal: s(r.NamaPrinsipal)
		})),
		gudang: gudang.map((r) => ({ gudangId: s(r.GudangID), namaGudang: s(r.NamaGudang) }))
	};
}

/**
 * ReportINV3_KartuBrg1: the product with its prinsipal, the warehouse and the opening stock
 * (TF_Produk_Gudang_RB's xQtyAwal: mProduk_AwalGudang of the month's first day). Null when the
 * product isn't the member's.
 */
export async function getKartuStokHead(memberId: number, p: KartuStokPilihan): Promise<KartuStokHead | null> {
	const rows = await queryWith<{ ProdukID: string; NamaProduk: string; NamaPrinsipal: string | null; NamaGudang: string | null; QtyAwal: number | null }>(
		`SELECT a.ProdukID, a.NamaProduk, b.NamaPrinsipal,
			(SELECT TOP 1 NamaGudang FROM dbo.mGudang WITH (NOLOCK) WHERE MemberID = @memberId AND GudangID = @gudangId) AS NamaGudang,
			(SELECT TOP 1 QtyAwal FROM dbo.mProduk_AwalGudang WITH (NOLOCK)
				WHERE MemberID = @memberId AND GudangID = @gudangId AND IDProduk = a.IDProduk AND Periode = @awal) AS QtyAwal
		FROM dbo.mProduk a WITH (NOLOCK)
		LEFT JOIN dbo.mPrinsipal b WITH (NOLOCK) ON b.MemberID = a.MemberID AND b.PrinsipalID = a.PrinsipalID
		WHERE a.MemberID = @memberId AND a.IDProduk = @idProduk`,
		{ memberId, idProduk: p.idProduk, gudangId: p.gudangId, awal: `${p.periode}-01` }
	);
	const r = rows[0];
	if (!r) return null;
	return {
		gudangId: p.gudangId,
		namaGudang: s(r.NamaGudang),
		namaPrinsipal: s(r.NamaPrinsipal),
		produkId: s(r.ProdukID),
		namaProduk: s(r.NamaProduk),
		qtyAwal: n(r.QtyAwal)
	};
}

/**
 * sp_rpt_inv_KartuStok: the product's movements in the warehouse during the month — stock
 * documents (tStok2/tStok1) and delivery notes (tSJ2/tSJ1) — oldest first, each with the
 * procedure's Keterangan and a running Saldo from `qtyAwal`. Like the procedure it doesn't filter
 * on StatusProses; unlike it, every row is the member's.
 */
export async function listKartuStok(memberId: number, p: KartuStokPilihan, qtyAwal: number): Promise<KartuStokRow[]> {
	const rows = await queryWith<{ Tgl: Date | null; DateCreate: Date | null; OrderID: string; Keterangan: string; QtyIN: number; QtyOUT: number }>(
		`SELECT Tgl, DateCreate, OrderID, Keterangan, QtyIN, QtyOUT FROM (
			SELECT y.Tgl, y.DateCreate, y.OrderID,
				CASE WHEN x.TipeTrans = '+' THEN x.Qty ELSE 0 END AS QtyIN,
				CASE WHEN x.TipeTrans = '-' THEN x.Qty ELSE 0 END AS QtyOUT,
				CASE WHEN y.JenisDokumen = '51-RETUR BELI' THEN 'Retur Pembelian'
					WHEN y.JenisDokumen = '01-BELI' THEN 'Penerimaan Pembelian (' + y.OrderReff + ')'
					WHEN y.JenisDokumen = '52-MUTASI' AND y.JenisTransaksi = 'M-BRG' THEN 'Mutasi Keluar ke ' + gt.NamaGudang + ' Untuk ' + ISNULL(y.Keterangan, '-')
					WHEN y.JenisDokumen = '52-MUTASI' AND y.JenisTransaksi = 'M-PJM' THEN 'Barang Keluar ke ' + gt.NamaGudang + ' Dari/Untuk Institusi ' + z.CustomerName
					WHEN y.JenisDokumen = '02-MUTASI' AND y.JenisTransaksi = 'M-BRG' THEN 'Mutasi Masuk dari ' + ga.NamaGudang + ' Untuk ' + ISNULL(y.Keterangan, '-')
					WHEN y.JenisDokumen = '02-MUTASI' AND y.JenisTransaksi = 'M-PJM' THEN 'Terima Barang dari ' + ga.NamaGudang + ' Dari/Untuk Institusi ' + z.CustomerName
					WHEN y.JenisDokumen = '53-KOREKSI' THEN 'Koreksi Stok Minus'
					WHEN y.JenisDokumen = '03-KOREKSI' THEN 'Koreksi Stok Plus'
					ELSE 'Transaksi Stok Belum Diketahui' END AS Keterangan
			FROM dbo.tStok2 x WITH (NOLOCK)
			INNER JOIN dbo.tStok1 y WITH (NOLOCK) ON y.StokID1 = x.StokID1
			LEFT JOIN dbo.mCustomer z WITH (NOLOCK) ON z.MemberID = y.MemberID AND z.CustomerID = y.CustomerID
			LEFT JOIN dbo.mGudang gt WITH (NOLOCK) ON gt.MemberID = y.MemberID AND gt.GudangID = y.GudangIDTujuan
			LEFT JOIN dbo.mGudang ga WITH (NOLOCK) ON ga.MemberID = y.MemberID AND ga.GudangID = y.GudangIDAsal
			WHERE y.MemberID = @memberId AND x.IDProduk = @idProduk AND x.GudangID = @gudangId
				AND y.Tgl >= @awal AND y.Tgl < DATEADD(month, 1, @awal)
			UNION ALL
			SELECT b.Tgl, b.DateCreate, b.OrderID,
				CASE WHEN a.TipeTrans = '+' THEN a.Qty ELSE 0 END,
				CASE WHEN a.TipeTrans = '-' THEN a.Qty ELSE 0 END,
				CASE WHEN b.StatusKembali = 'F' THEN 'SJ Diterima Penuh ' + c.CustomerName
					WHEN b.StatusKembali = 'S' AND a.TipeTrans = '-' THEN 'SJ diterima Sebagian ' + c.CustomerName
					WHEN b.StatusKembali = 'S' AND a.TipeTrans = '+' THEN 'SJ Batal ' + c.CustomerName
					WHEN b.StatusKembali = 'B' THEN 'SJ Batal ' + c.CustomerName
					WHEN b.StatusKembali = 'R' THEN 'Retur Penjualan ' + c.CustomerName
					WHEN b.StatusKembali IS NULL THEN 'SJ Belum Kembali dari ' + c.CustomerName
					ELSE 'Transaksi Sales Belum Diketahui' END
			FROM dbo.tSJ2 a WITH (NOLOCK)
			INNER JOIN dbo.tSJ1 b WITH (NOLOCK) ON b.SJID1 = a.SJID1
			LEFT JOIN dbo.mCustomer c WITH (NOLOCK) ON c.MemberID = b.MemberID AND c.CustomerID = b.CustomerID
			WHERE b.MemberID = @memberId AND a.IDProduk = @idProduk AND a.GudangID = @gudangId
				AND b.Tgl >= @awal AND b.Tgl < DATEADD(month, 1, @awal)
		) t
		ORDER BY Tgl, DateCreate, OrderID`,
		{ memberId, idProduk: p.idProduk, gudangId: p.gudangId, awal: `${p.periode}-01` }
	);
	let saldo = qtyAwal;
	return rows.map((r, i) => {
		const qtyIn = n(r.QtyIN);
		const qtyOut = n(r.QtyOUT);
		saldo += qtyIn - qtyOut;
		return { id: String(i + 1), tgl: isoDate(r.Tgl), orderId: s(r.OrderID), keterangan: s(r.Keterangan), qtyIn, qtyOut, saldo };
	});
}

/** The whole card for the user's saved choice: the choice, its head (null when no product) and rows. */
export async function getKartuStok(memberId: number, user: string): Promise<{ pilihan: KartuStokPilihan; head: KartuStokHead | null; rows: KartuStokRow[] }> {
	const pilihan = await getKartuStokPilihan(user);
	const head = pilihan.idProduk > 0 && pilihan.gudangId ? await getKartuStokHead(memberId, pilihan) : null;
	const rows = head ? await listKartuStok(memberId, pilihan, head.qtyAwal) : [];
	return { pilihan, head, rows };
}

/* ---- Mutasi Barang (ReportINV4) ------------------------------------------------------------- */

export async function getMutasiPilihan(user: string): Promise<MutasiPilihan> {
	const rows = await queryWith<{ GudangID: string | null; Periode: Date | null }>(
		`SELECT GudangID, Periode FROM dbo.aspnet_Users_Parameters WHERE UserName = @user`,
		{ user }
	);
	const r = rows[0];
	const now = new Date();
	return {
		gudangId: s(r?.GudangID),
		periode: isoDate(r?.Periode).slice(0, 7) || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
	};
}

/** ReportINV4_MutasiStok1's Update: the month (its first day, as Kartu Stok saves it) and warehouse. */
export async function saveMutasiPilihan(user: string, p: MutasiPilihan): Promise<void> {
	await queryWith(`UPDATE dbo.aspnet_Users_Parameters SET GudangID = @gudangId, Periode = @periode WHERE UserName = @user`, {
		user,
		gudangId: p.gudangId,
		periode: `${p.periode}-01`
	});
}

/** ddw_gudang_bj: the member's active finished-goods warehouses. */
export async function listGudangBJ(memberId: number): Promise<{ gudangId: string; namaGudang: string }[]> {
	const rows = await queryWith<{ GudangID: string; NamaGudang: string }>(
		`SELECT GudangID, NamaGudang FROM dbo.mGudang WITH (NOLOCK)
		WHERE MemberID = @memberId AND StatusAktif = 1 AND TipeGudang LIKE '%-BJ' ORDER BY GudangID`,
		{ memberId }
	);
	return rows.map((r) => ({ gudangId: s(r.GudangID), namaGudang: s(r.NamaGudang) }));
}

export async function getNamaGudang(memberId: number, gudangId: string): Promise<string> {
	const rows = await queryWith<{ NamaGudang: string }>(
		`SELECT TOP 1 NamaGudang FROM dbo.mGudang WITH (NOLOCK) WHERE MemberID = @memberId AND GudangID = @gudangId`,
		{ memberId, gudangId }
	);
	return s(rows[0]?.NamaGudang);
}

/**
 * ReportINV4_MutasiStok2 / sp_rpt_inv_MutasiSaldo: COT's own TF_Produk_Gudang_RB, so the numbers are
 * exactly the old ones. Per product of the member: the opening stock (mProduk_AwalGudang of the
 * month's first day), and IN / OUT of the approved stock documents (tStok StatusProses 1) and all
 * delivery notes (tSJ) in the warehouse dated from the month's first day onward (the function sets
 * no end date), and Qty Akhir = Awal + Masuk − Keluar. The prinsipal is also matched on MemberID.
 */
const MUTASI_FROM = `FROM dbo.TF_Produk_Gudang_RB(@memberId, @gudangId, @awal) a
	LEFT JOIN dbo.mProduk b WITH (NOLOCK) ON b.IDProduk = a.IDProduk
	LEFT JOIN dbo.mPrinsipal c WITH (NOLOCK) ON c.MemberID = b.MemberID AND c.PrinsipalID = b.PrinsipalID`;

const MUTASI_MAP: SqlColumnMap = {
	namaPrinsipal: 'c.NamaPrinsipal',
	produkId: 'a.ProdukID',
	namaProduk: 'a.NamaProduk',
	qtyAwal: 'a.xQtyAwal',
	qtyMasuk: 'a.xQtyMasuk',
	qtyKeluar: 'a.xQtyKeluar',
	qtyAkhir: 'a.xQtyAkhir'
};
const MUTASI_SEARCH = ['c.NamaPrinsipal', 'a.ProdukID', 'a.NamaProduk'];

const mapMutasi = (r: Record<string, unknown>): MutasiRow => ({
	id: String(r.IDProduk),
	namaPrinsipal: s(r.NamaPrinsipal),
	produkId: s(r.ProdukID),
	namaProduk: s(r.NamaProduk),
	qtyAwal: n(r.xQtyAwal),
	qtyMasuk: n(r.xQtyMasuk),
	qtyKeluar: n(r.xQtyKeluar),
	qtyAkhir: n(r.xQtyAkhir)
});

export async function listMutasi(
	memberId: number,
	p: MutasiPilihan,
	params: PaginationParams
): Promise<PaginatedResult<MutasiRow> & { totals: MutasiTotals }> {
	const filter = buildFilterSql(params.filters, MUTASI_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, gudangId: p.gudangId, awal: `${p.periode}-01`, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${MUTASI_SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.length ? ` WHERE ${clauses.join(' AND ')}` : '';
	const order = params.sortBy
		? buildOrderBy({ map: MUTASI_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.IDProduk'] })
		: 'c.NamaPrinsipal, a.NamaProduk, a.IDProduk';

	const agg = (
		await queryWith<{ n: number; awal: number; masuk: number; keluar: number; akhir: number }>(
			`SELECT COUNT(*) AS n, SUM(a.xQtyAwal) AS awal, SUM(a.xQtyMasuk) AS masuk, SUM(a.xQtyKeluar) AS keluar, SUM(a.xQtyAkhir) AS akhir
			${MUTASI_FROM}${where}`,
			bound
		)
	)[0];
	const total = n(agg?.n);
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 20));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.IDProduk, c.NamaPrinsipal, a.ProdukID, a.NamaProduk, a.xQtyAwal, a.xQtyMasuk, a.xQtyKeluar, a.xQtyAkhir
		${MUTASI_FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map(mapMutasi),
		total,
		page,
		pageSize,
		totalPages,
		totals: { qtyAwal: n(agg?.awal), qtyMasuk: n(agg?.masuk), qtyKeluar: n(agg?.keluar), qtyAkhir: n(agg?.akhir) }
	};
}

/**
 * rpt_inv_MutasiSaldo: every row, grouped by prinsipal and sorted by product name like the report;
 * `prinsipal` (its "Nama Prinsipal" prompt) keeps only that prinsipal, null is "Semua Prinsipal".
 */
export async function listMutasiReport(memberId: number, p: MutasiPilihan, prinsipal: string | null): Promise<MutasiRow[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.IDProduk, c.NamaPrinsipal, a.ProdukID, a.NamaProduk, a.xQtyAwal, a.xQtyMasuk, a.xQtyKeluar, a.xQtyAkhir
		${MUTASI_FROM}${prinsipal === null ? '' : " WHERE ISNULL(c.NamaPrinsipal, '') = @prinsipal"}
		ORDER BY c.NamaPrinsipal, a.NamaProduk, a.IDProduk`,
		{ memberId, gudangId: p.gudangId, awal: `${p.periode}-01`, prinsipal: prinsipal ?? '' }
	);
	return rows.map(mapMutasi);
}

/** The prinsipal names in the warehouse's list, for the print's "Nama Prinsipal" choice. */
export async function listMutasiPrinsipal(memberId: number, p: MutasiPilihan): Promise<string[]> {
	const rows = await queryWith<{ NamaPrinsipal: string | null }>(
		`SELECT DISTINCT c.NamaPrinsipal ${MUTASI_FROM} ORDER BY c.NamaPrinsipal`,
		{ memberId, gudangId: p.gudangId, awal: `${p.periode}-01` }
	);
	return rows.map((r) => s(r.NamaPrinsipal));
}
