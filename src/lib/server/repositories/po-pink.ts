import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { computePink, type PinkCetak, type PinkLine, type PinkLookups, type PinkProduk, type PinkTab, type PoPink } from '$lib/types/po-pink';

/**
 * PO Pink — see $lib/types/po-pink. Every statement is scoped to the user's member (the old joins
 * to mPrinsipal / mCustomer / mProduk went on the code alone).
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const num = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });

/** The main warehouse the old screens read the stock of. */
const GUDANG_UTAMA = 'G01';

/** ddw_mPrinsipal: the member's active principals. */
export async function getPinkLookups(memberId: number): Promise<PinkLookups> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT PrinsipalID, NamaPrinsipal FROM dbo.mPrinsipal WHERE MemberID = @memberId AND StatusAktif = 1 ORDER BY NamaPrinsipal`,
		{ memberId }
	);
	return { prinsipal: rows.map((r) => ({ value: s(r.PrinsipalID), label: s(r.NamaPrinsipal) })) };
}

export async function prinsipalExists(memberId: number, prinsipalId: string): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.mPrinsipal WHERE MemberID = @memberId AND PrinsipalID = @prinsipalId AND StatusAktif = 1`, {
		memberId,
		prinsipalId
	});
	return n(rows[0]?.n) > 0;
}

const PRODUK_FROM = `FROM dbo.tPraPurchaseOrder1 h
	INNER JOIN dbo.mProduk a ON a.MemberID = h.MemberID AND a.PrinsipalID = h.PrinsipalID AND a.StatusAktif = 1
	LEFT JOIN dbo.mProduk_AkhirGudang g ON g.MemberID = a.MemberID AND g.IDProduk = a.IDProduk AND g.GudangID = '${GUDANG_UTAMA}'
	WHERE h.MemberID = @memberId AND h.PraPOID1 = @id`;

/**
 * ddw_mProduk_by_Divisi_dan_Prinsipal: the active products of the request's principal with their
 * stock in G01. The old lookup also narrowed to the divisi last left in aspnet_Users_Parameters
 * by another page — a request has no divisi of its own, so here every divisi is offered.
 */
export async function listPinkProduk(memberId: number, id: number): Promise<PinkProduk[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.IDProduk, a.ProdukID, a.NamaProduk, a.SatKecil, ISNULL(g.QtyAkhir, 0) AS QtyAkhir ${PRODUK_FROM} ORDER BY a.ProdukID`,
		{ memberId, id }
	);
	return rows.map((r) => ({
		idProduk: String(r.IDProduk),
		produkId: s(r.ProdukID),
		namaProduk: s(r.NamaProduk),
		satKecil: s(r.SatKecil),
		qtyAkhir: num(n(r.QtyAkhir)),
		stok: String(n(r.QtyAkhir))
	}));
}

const SCOPE: Record<PinkTab, string> = { 'po-pink': 'a.StatusProses = 0', cetak: 'a.StatusProses = 1' };

const FROM = `FROM dbo.tPraPurchaseOrder1 a
	LEFT JOIN dbo.mPrinsipal b ON b.MemberID = a.MemberID AND b.PrinsipalID = a.PrinsipalID
	LEFT JOIN dbo.mCustomer c ON c.MemberID = a.MemberID AND c.CustomerID = a.CustomerID
	OUTER APPLY (SELECT TOP 1 d.OrderID FROM dbo.tPurchaseOrder1 d WHERE d.Link_PraPOID1 = a.PraPOID1 ORDER BY d.PurchaseOrderID1) d
	OUTER APPLY (SELECT SUM(ISNULL(x.Qty, 0)) AS Pink, SUM(ISNULL(x.Qty_Available, 0)) AS Putih FROM dbo.tPraPurchaseOrder2 x WHERE x.PraPOID1 = a.PraPOID1) e
	WHERE a.MemberID = @memberId`;

const COLUMN_MAP: SqlColumnMap = {
	tanggal: 'a.Tanggal',
	orderId: 'a.OrderID',
	reffPo: 'd.OrderID',
	jenisTransaksi: 'a.JenisTransaksi',
	namaPrinsipal: 'b.NamaPrinsipal',
	customerName: 'c.CustomerName',
	totalPink: 'ISNULL(e.Pink, 0)',
	totalPutih: 'ISNULL(e.Putih, 0)'
};
const SEARCH = ['a.OrderID', 'd.OrderID', 'b.NamaPrinsipal', 'c.CustomerName', 'a.CustomerID'];

const SELECT = `a.PraPOID1, a.OrderID, a.Tanggal, a.JenisTransaksi, a.PrinsipalID, b.NamaPrinsipal, a.CustomerID, c.CustomerName, d.OrderID AS ReffPO,
	ISNULL(e.Pink, 0) AS TotalPink, ISNULL(e.Putih, 0) AS TotalPutih`;

function mapRow(r: Record<string, unknown>): PoPink {
	return {
		id: String(r.PraPOID1),
		orderId: s(r.OrderID),
		tanggal: isoDate(r.Tanggal),
		jenisTransaksi: s(r.JenisTransaksi),
		prinsipalId: s(r.PrinsipalID),
		namaPrinsipal: s(r.NamaPrinsipal),
		customerId: s(r.CustomerID),
		customerName: s(r.CustomerName),
		reffPo: s(r.ReffPO),
		totalPink: n(r.TotalPink),
		totalPutih: n(r.TotalPutih)
	};
}

/** tPraPurchaseOrder1 / tPraPurchaseOrder1_History grid1 (old order PraPOID1 desc). */
export async function listPink(memberId: number, tab: PinkTab, params: PaginationParams): Promise<PaginatedResult<PoPink>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [SCOPE[tab], ...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.PraPOID1 DESC'] });
	const total = n((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n);
	const pageSize = Math.min(500, Math.max(1, params.pageSize || 10));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapRow), total, page, pageSize, totalPages };
}

export async function getPink(memberId: number, tab: PinkTab, id: number): Promise<PoPink | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} AND ${SCOPE[tab]} AND a.PraPOID1 = @id`, { memberId, id });
	return rows[0] ? mapRow(rows[0]) : undefined;
}

/** tPraPurchaseOrder2 grid1, with today's G01 stock for the form. */
export async function listPinkLines(memberId: number, id: number): Promise<PinkLine[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT x.PraPOID2, x.IDProduk, x.StokID, p.NamaProduk, x.Satuan, x.Qty_SO, x.Qty_Available, x.Qty, ISNULL(g.QtyAkhir, 0) AS QtyAkhir
		 FROM dbo.tPraPurchaseOrder2 x
		 INNER JOIN dbo.tPraPurchaseOrder1 a ON a.PraPOID1 = x.PraPOID1
		 LEFT JOIN dbo.mProduk p ON p.MemberID = a.MemberID AND p.IDProduk = x.IDProduk
		 LEFT JOIN dbo.mProduk_AkhirGudang g ON g.MemberID = a.MemberID AND g.IDProduk = x.IDProduk AND g.GudangID = '${GUDANG_UTAMA}'
		 WHERE a.MemberID = @memberId AND x.PraPOID1 = @id
		 ORDER BY x.PraPOID2`,
		{ memberId, id }
	);
	return rows.map((r) => ({
		id: String(r.PraPOID2),
		idProduk: String(r.IDProduk),
		stokId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		satuan: s(r.Satuan),
		qtySo: n(r.Qty_SO),
		qtyAvailable: n(r.Qty_Available),
		qty: n(r.Qty),
		qtyAkhir: n(r.QtyAkhir)
	}));
}

export interface PinkHeader {
	tanggal: string;
	jenisTransaksi: string;
	prinsipalId: string;
	customerId: string;
}

/** New — the old `New` rule: StatusProses 0, entered by the user now. */
export async function insertPink(memberId: number, h: PinkHeader, actor: string): Promise<string> {
	const rows = await queryWith<{ id: number }>(
		`DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.tPraPurchaseOrder1 (MemberID, Tanggal, PrinsipalID, JenisTransaksi, CustomerID, StatusProses, UserCreate, DateCreate)
		 OUTPUT INSERTED.PraPOID1 INTO @out
		 VALUES (@memberId, @tanggal, @prinsipalId, @jenisTransaksi, @customerId, 0, @actor, GETDATE());
		 SELECT id FROM @out;`,
		{ memberId, actor, ...h }
	);
	return String(rows[0].id);
}

/** Edit — Jenis P.O. and Prinsipal are fixed once saved (static on the old edit form). */
export async function updatePink(memberId: number, id: number, h: Pick<PinkHeader, 'tanggal' | 'customerId'>, actor: string): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.tPraPurchaseOrder1 SET Tanggal = @tanggal, CustomerID = @customerId, UserEdit = @actor, DateEdit = GETDATE()
		 WHERE MemberID = @memberId AND PraPOID1 = @id AND StatusProses = 0;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, id, actor, ...h }
	);
	return n(rows[0]?.affected) > 0;
}

export async function deletePink(memberId: number, id: number): Promise<boolean> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('id', sql.BigInt, id);
		const own = await req().query(`SELECT 1 AS ok FROM dbo.tPraPurchaseOrder1 WITH (UPDLOCK) WHERE MemberID = @memberId AND PraPOID1 = @id AND StatusProses = 0`);
		if (own.recordset.length === 0) return false;
		await req().query(`DELETE FROM dbo.tPraPurchaseOrder2 WHERE PraPOID1 = @id`);
		const r = await req().query(`DELETE FROM dbo.tPraPurchaseOrder1 WHERE MemberID = @memberId AND PraPOID1 = @id`);
		return (r.rowsAffected[0] ?? 0) > 0;
	});
}

/**
 * "Proses" — sp_Approved_PO_Pink: number <Initial>/<yyyy of its date>/<principal's KodePO>/nnnn,
 * counting on from the highest so far (under a lock), then StatusProses 1.
 */
export async function prosesPink(memberId: number, id: number, actor: string): Promise<{ ok: true; orderId: string } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('id', sql.BigInt, id).input('actor', sql.VarChar(50), actor);
		const head = (
			await req().query(
				`SELECT a.Tanggal, m.InitialMember, p.KodePO, (SELECT COUNT(*) FROM dbo.tPraPurchaseOrder2 x WHERE x.PraPOID1 = a.PraPOID1) AS Lines
				 FROM dbo.tPraPurchaseOrder1 a WITH (UPDLOCK)
				 LEFT JOIN dbo.mMember m ON m.MemberID = a.MemberID
				 LEFT JOIN dbo.mPrinsipal p ON p.MemberID = a.MemberID AND p.PrinsipalID = a.PrinsipalID
				 WHERE a.MemberID = @memberId AND a.PraPOID1 = @id AND a.StatusProses = 0`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!head) return { ok: false, error: 'PO Pink tidak ditemukan atau sudah diproses.' };
		if (n(head.Lines) <= 0) return { ok: false, error: 'Detail barang belum ada, periksa kembali.' };
		const initial = s(head.InitialMember);
		if (!initial) return { ok: false, error: 'Initial Member belum diisi, nomor PO Pink tidak bisa dibuat.' };
		const kode = s(head.KodePO);
		if (!kode) return { ok: false, error: 'Kode PO prinsipal ini belum diisi (Purchase › Master › Prinsipal).' };
		const tgl = head.Tanggal instanceof Date ? head.Tanggal : new Date();
		const key = `${initial}/${tgl.getUTCFullYear()}/${kode}/`;
		const last = (
			await req()
				.input('key', sql.VarChar(25), key)
				.query(`SELECT MAX(OrderID) AS last FROM dbo.tPraPurchaseOrder1 WITH (UPDLOCK, HOLDLOCK) WHERE MemberID = @memberId AND LEFT(OrderID, LEN(@key)) = @key`)
		).recordset[0]?.last as string | null;
		const orderId = key + String(((last ? Number(String(last).slice(-4)) || 0 : 0) + 1) % 10000).padStart(4, '0');
		const r = await req()
			.input('orderId', sql.VarChar(25), orderId)
			.query(`UPDATE dbo.tPraPurchaseOrder1 SET StatusProses = 1, UserEdit = @actor, DateEdit = GETDATE(), OrderID = @orderId WHERE MemberID = @memberId AND PraPOID1 = @id AND StatusProses = 0`);
		if ((r.rowsAffected[0] ?? 0) !== 1) return { ok: false, error: 'Gagal proses PO Pink, periksa kembali.' };
		return { ok: true, orderId };
	});
}

/** "Batal" — sp_utilities_PraPO_Cancel: back to draft, unless Purchase already made a PO of it. */
export async function batalPink(memberId: number, id: number, actor: string): Promise<{ ok: true } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('id', sql.BigInt, id).input('actor', sql.VarChar(50), actor);
		const own = await req().query(`SELECT 1 AS ok FROM dbo.tPraPurchaseOrder1 WITH (UPDLOCK) WHERE MemberID = @memberId AND PraPOID1 = @id AND StatusProses = 1`);
		if (own.recordset.length === 0) return { ok: false, error: 'PO Pink tidak ditemukan atau belum diproses.' };
		const po = await req().query(`SELECT COUNT(*) AS n FROM dbo.tPurchaseOrder1 WITH (UPDLOCK, HOLDLOCK) WHERE Link_PraPOID1 = @id`);
		if (n(po.recordset[0]?.n) > 0) return { ok: false, error: 'PO Pink tidak bisa dibatalkan, karena sudah dalam PO.' };
		await req().query(`UPDATE dbo.tPraPurchaseOrder1 SET StatusProses = 0, UserEdit = @actor, DateEdit = GETDATE() WHERE MemberID = @memberId AND PraPOID1 = @id`);
		return { ok: true };
	});
}

/**
 * Save an item (tPraPurchaseOrder2 createForm1 / editForm1). The quantities follow computePink
 * with the product's stock in G01 read now; a PO-Stok needs a Qty above 0, a PO-Sales a Qty Sales.
 */
export async function savePinkLine(
	memberId: number,
	id: number,
	lineId: number | null,
	v: { idProduk: number; qty: number; qtySo: number },
	actor: string
): Promise<{ ok: true } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('id', sql.BigInt, id).input('actor', sql.VarChar(25), actor.slice(0, 25));
		const head = (await req().query(`SELECT JenisTransaksi FROM dbo.tPraPurchaseOrder1 WITH (UPDLOCK) WHERE MemberID = @memberId AND PraPOID1 = @id AND StatusProses = 0`))
			.recordset[0] as { JenisTransaksi: string } | undefined;
		if (!head) return { ok: false, error: 'PO Pink tidak ditemukan atau sudah diproses.' };
		const jenis = s(head.JenisTransaksi);
		let idProduk = v.idProduk;
		if (lineId) {
			const cur = (await req().input('lineId', sql.BigInt, lineId).query(`SELECT IDProduk FROM dbo.tPraPurchaseOrder2 WITH (UPDLOCK) WHERE PraPOID2 = @lineId AND PraPOID1 = @id`))
				.recordset[0] as { IDProduk: number } | undefined;
			if (!cur) return { ok: false, error: 'Item tidak ditemukan.' };
			idProduk = Number(cur.IDProduk);
		}
		const p = (
			await req()
				.input('idProduk', sql.BigInt, idProduk)
				.query(`SELECT a.IDProduk, a.ProdukID, a.SatKecil, ISNULL(g.QtyAkhir, 0) AS QtyAkhir ${PRODUK_FROM} AND a.IDProduk = @idProduk`)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!p) return { ok: false, error: 'Produk tidak ada pada prinsipal PO Pink ini.' };
		const t = computePink(jenis, { qty: v.qty, qtySo: v.qtySo, qtyAkhir: n(p.QtyAkhir) });
		if (jenis === 'Sales' ? t.qtySo <= 0 : t.qty <= 0) return { ok: false, error: jenis === 'Sales' ? 'Qty Sales harus lebih dari 0.' : 'Qty P.O. Pink harus lebih dari 0.' };
		const common = (r: sql.Request) =>
			r.input('qty', sql.Decimal(18, 2), t.qty).input('qtySo', sql.Decimal(18, 2), t.qtySo).input('qtyAv', sql.Decimal(18, 2), t.qtyAvailable);
		if (lineId) {
			await common(req())
				.input('lineId', sql.BigInt, lineId)
				.query(`UPDATE dbo.tPraPurchaseOrder2 SET Qty = @qty, Qty_SO = @qtySo, Qty_Available = @qtyAv WHERE PraPOID2 = @lineId AND PraPOID1 = @id`);
		} else {
			await common(req())
				.input('idProduk', sql.BigInt, Number(p.IDProduk))
				.input('stokId', sql.VarChar(50), s(p.ProdukID))
				.input('satuan', sql.VarChar(25), s(p.SatKecil))
				.query(
					`INSERT INTO dbo.tPraPurchaseOrder2 (PraPOID1, MemberID, IDProduk, StokID, Qty, Qty_SO, Qty_Available, Satuan, UserCreate, DateCreate)
					 VALUES (@id, @memberId, @idProduk, @stokId, @qty, @qtySo, @qtyAv, @satuan, @actor, GETDATE())`
				);
		}
		return { ok: true };
	});
}

export async function deletePinkLine(memberId: number, id: number, lineId: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`DELETE x FROM dbo.tPraPurchaseOrder2 x INNER JOIN dbo.tPraPurchaseOrder1 a ON a.PraPOID1 = x.PraPOID1
		 WHERE a.MemberID = @memberId AND a.PraPOID1 = @id AND a.StatusProses = 0 AND x.PraPOID2 = @lineId;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, id, lineId }
	);
	return n(rows[0]?.affected) > 0;
}

/** sp_rpt_sales_CetakPO_Pink for one processed request. */
export async function getPinkCetak(memberId: number, id: number): Promise<PinkCetak | undefined> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.OrderID, dbo.uf_tanggal_indo(a.Tanggal) AS Tanggal, c.CustomerName, b.NamaPrinsipal, d.OrderID AS NoPO,
		        p.ProdukID, p.NamaProduk, x.Qty, x.Qty_Available, x.PraPOID2
		 FROM dbo.tPraPurchaseOrder1 a
		 LEFT JOIN dbo.mPrinsipal b ON b.MemberID = a.MemberID AND b.PrinsipalID = a.PrinsipalID
		 LEFT JOIN dbo.mCustomer c ON c.MemberID = a.MemberID AND c.CustomerID = a.CustomerID
		 OUTER APPLY (SELECT TOP 1 d.OrderID FROM dbo.tPurchaseOrder1 d WHERE d.Link_PraPOID1 = a.PraPOID1 ORDER BY d.PurchaseOrderID1) d
		 LEFT JOIN dbo.tPraPurchaseOrder2 x ON x.PraPOID1 = a.PraPOID1
		 LEFT JOIN dbo.mProduk p ON p.MemberID = a.MemberID AND p.IDProduk = x.IDProduk
		 WHERE a.MemberID = @memberId AND a.PraPOID1 = @id AND a.StatusProses = 1
		 ORDER BY x.PraPOID2`,
		{ memberId, id }
	);
	const h = rows[0];
	if (!h) return undefined;
	return {
		orderId: s(h.OrderID),
		tanggal: s(h.Tanggal),
		customerName: s(h.CustomerName),
		namaPrinsipal: s(h.NamaPrinsipal),
		noPo: s(h.NoPO),
		lines: rows
			.filter((r) => r.PraPOID2 != null)
			.map((r) => ({ produkId: s(r.ProdukID), namaProduk: s(r.NamaProduk), qty: n(r.Qty), qtyAvailable: n(r.Qty_Available) }))
	};
}
