import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { computeFaktur, type AfDetail, type AfPo, type AfTab, type AkuisisiFaktur } from '$lib/types/akuisisi-faktur';

/**
 * Akuisisi Faktur Pembelian — see $lib/types/akuisisi-faktur. Every statement is scoped to the
 * member (the old P.O lookup and "Generate Detail LBM" read every member's documents).
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const num = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 });

/** The P.O has an approved PIB Import. */
const PIB_OK = (po: string) => `EXISTS (SELECT 1 FROM dbo.tPIB_Import pib WHERE pib.PurchaseOrderID1 = ${po} AND ISNULL(pib.StatusApproved, 0) = 1)`;
/** The PIB's rate (the old Calculate rule read it for a currency other than RP). */
const PIB_RATE = (po: string) => `ISNULL((SELECT MAX(pib.RateRp) FROM dbo.tPIB_Import pib WHERE pib.PurchaseOrderID1 = ${po}), 0)`;

/* ---- Purchase Order lookup (sp_retrieve_dropdown_akuisisi_ap_faktur) ------------------------- */

const PO_QUERY = `SELECT a.PurchaseOrderID1, a.OrderID, a.Tgl, a.OrderReff, a.PPN, a.CurrID, ISNULL(a.BiayaImpor, 0) AS BiayaImpor, ${PIB_RATE('a.PurchaseOrderID1')} AS RateRp,
	ISNULL((SELECT SUM(ISNULL(x.Netto, 0)) FROM dbo.tPurchaseOrder2 x WHERE x.PurchaseOrderID1 = a.PurchaseOrderID1), 0) AS TotalKontrak,
	c.TotalNilaiLBM, c.TotalNilaiLBK, c.TotalNilaiUMB
	FROM dbo.tPurchaseOrder1 a
	CROSS APPLY (SELECT SUM(CASE WHEN c1.TipeTrans = '02' THEN ISNULL(c1.TotalNetto, 0) ELSE 0 END) AS TotalNilaiLBM,
	                    SUM(CASE WHEN c1.TipeTrans = '52' THEN ISNULL(c1.TotalNetto, 0) ELSE 0 END) AS TotalNilaiLBK,
	                    SUM(CASE WHEN c1.TipeTrans = '53' THEN ISNULL(c1.TotalNetto, 0) ELSE 0 END) AS TotalNilaiUMB,
	                    COUNT(*) AS Docs
	             FROM dbo.tAP_TRANS c1 WHERE c1.MemberID = a.MemberID AND c1.Link_PurchaseOrderID1 = a.PurchaseOrderID1 AND c1.TipeTrans IN ('02', '52', '53')) c
	WHERE a.MemberID = @memberId AND a.SupplierID = @supplierId AND a.StatusProses = 1 AND c.Docs > 0 AND ${PIB_OK('a.PurchaseOrderID1')}`;

const mapPo = (r: Record<string, unknown>): AfPo => ({
	purchaseOrderId1: String(r.PurchaseOrderID1),
	orderId: s(r.OrderID),
	tgl: isoDate(r.Tgl),
	orderReff: s(r.OrderReff),
	ppn: String(n(r.PPN)),
	currId: s(r.CurrID) || 'RP',
	biayaImpor: String(n(r.BiayaImpor)),
	rateRp: String(n(r.RateRp)),
	totalKontrak: String(n(r.TotalKontrak)),
	totalNilaiLBM: String(n(r.TotalNilaiLBM)),
	totalNilaiLBK: String(n(r.TotalNilaiLBK)),
	totalNilaiUMB: String(n(r.TotalNilaiUMB)),
	kontrakText: num(n(r.TotalKontrak)),
	lbmText: num(n(r.TotalNilaiLBM)),
	lbkText: num(n(r.TotalNilaiLBK)),
	umbText: num(n(r.TotalNilaiUMB))
});

export async function listAfPo(memberId: number, supplierId: string): Promise<AfPo[]> {
	const rows = await queryWith<Record<string, unknown>>(`${PO_QUERY} ORDER BY a.PurchaseOrderID1 DESC`, { memberId, supplierId });
	return rows.map(mapPo);
}

/* ---- List ----------------------------------------------------------------------------------- */

const SCOPE: Record<AfTab, string> = {
	draft: `a.TipeTrans = '01' AND a.StatusDP = '0' AND a.StatusProses = 0 AND ${PIB_OK('a.Link_PurchaseOrderID1')}`,
	history: `a.TipeTrans = '01' AND a.StatusDP = '0' AND a.StatusProses = 1`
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
	currRate: 'a.CurrRate',
	totalKotor: 'a.TotalKotor',
	biayaImpor: 'a.BiayaImpor',
	totalPotongan: 'a.TotalPotongan',
	totalPotonganUM: 'a.TotalPotonganUM',
	totalPPN: 'a.TotalPPN',
	totalNetto: 'a.TotalNetto',
	keterangan: 'a.Keterangan'
};
const SEARCH = ['a.BuktiID', 'a.SupplierID', 'b.NamaSupplier', 'a.OrderReff', 'a.BuktiReff', 'a.Keterangan'];

const SELECT = `a.APID, a.BuktiID, a.Tgl, a.TglJthTempo, a.SupplierID, b.NamaSupplier, a.Link_PurchaseOrderID1, a.OrderReff, a.BuktiReff, a.CurrID, a.CurrRate, a.PPN,
	a.TotalKotor, a.BiayaImpor, a.TotalPotongan, a.TotalPotonganUM, a.TotalPPN, a.TotalNetto, a.Keterangan`;

function mapAf(r: Record<string, unknown>): AkuisisiFaktur {
	return {
		id: String(r.APID),
		buktiId: s(r.BuktiID),
		tgl: isoDate(r.Tgl),
		tglJthTempo: isoDate(r.TglJthTempo),
		supplierId: s(r.SupplierID),
		namaSupplier: s(r.NamaSupplier),
		purchaseOrderId1: r.Link_PurchaseOrderID1 == null ? '' : String(r.Link_PurchaseOrderID1),
		orderReff: s(r.OrderReff),
		buktiReff: s(r.BuktiReff),
		currId: s(r.CurrID),
		currRate: n(r.CurrRate),
		ppn: n(r.PPN),
		totalKotor: n(r.TotalKotor),
		biayaImpor: n(r.BiayaImpor),
		totalPotongan: n(r.TotalPotongan),
		totalPotonganUM: n(r.TotalPotonganUM),
		totalPPN: n(r.TotalPPN),
		totalNetto: n(r.TotalNetto),
		keterangan: s(r.Keterangan)
	};
}

/** tAP_AkuisisiFaktur1 / _History grid1 (old order APID desc). */
export async function listAf(memberId: number, tab: AfTab, params: PaginationParams): Promise<PaginatedResult<AkuisisiFaktur>> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [SCOPE[tab], ...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.APID DESC'] });
	const pageSize = Math.min(500, Math.max(1, params.pageSize || 10));
	const total = n((await queryWith<{ n: number }>(`SELECT COUNT(*) AS n ${FROM}${where}`, bound))[0]?.n);
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapAf), total, page, pageSize, totalPages };
}

export async function getAf(memberId: number, tab: AfTab, apId: number): Promise<AkuisisiFaktur | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} AND ${SCOPE[tab]} AND a.APID = @apId`, { memberId, apId });
	return rows[0] ? mapAf(rows[0]) : undefined;
}

/* ---- Header --------------------------------------------------------------------------------- */

export interface AfValues {
	buktiId: string;
	tgl: string;
	tglJthTempo: string;
	totalKotor: number;
	keterangan: string;
}

const money = (r: sql.Request, t: ReturnType<typeof computeFaktur>) =>
	r
		.input('currRate', sql.Decimal(18, 2), t.currRate)
		.input('totalPPN', sql.Decimal(18, 2), t.totalPPN)
		.input('totalNetto', sql.Decimal(18, 2), t.totalNetto)
		.input('kotorRp', sql.Decimal(18, 2), t.totalKotorRp)
		.input('potRp', sql.Decimal(18, 2), t.totalPotonganRp)
		.input('dppRp', sql.Decimal(18, 2), t.totalDPPRp)
		.input('ratePPN', sql.Decimal(18, 2), t.currRatePPN)
		.input('ppnRp', sql.Decimal(18, 2), t.totalPPNRp)
		.input('nettoRp', sql.Decimal(18, 2), t.totalNettoRp);

/**
 * Create — the old `New` rule (ReffDokumen FK, StatusDP 0, rate 1) and the P.O lookup's copy: its
 * number, PO Pink, PPN, currency, Biaya Impor and the LBM / UM totals as Kotor / Potongan UM.
 */
export async function insertAf(
	memberId: number,
	user: string,
	supplierId: string,
	poId: number,
	v: AfValues & { totalPotongan: number }
): Promise<{ ok: true; apId: string } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('user', sql.VarChar(50), user);
		const po = (await req().input('supplierId', sql.VarChar(25), supplierId).input('poId', sql.BigInt, poId).query(`${PO_QUERY} AND a.PurchaseOrderID1 = @poId`))
			.recordset[0] as Record<string, unknown> | undefined;
		if (!po) return { ok: false, error: 'Purchase Order tidak tersedia untuk supplier ini (PIB belum di-approve atau belum ada LBM / UM).' };
		const p = mapPo(po);
		const potonganUM = Number(p.totalNilaiUMB);
		const t = computeFaktur({
			currId: p.currId,
			rate: Number(p.rateRp),
			ppn: Number(p.ppn),
			kotor: v.totalKotor,
			biayaImpor: Number(p.biayaImpor),
			potongan: v.totalPotongan,
			potonganUM
		});
		const r = await money(req(), t)
			.input('buktiId', sql.VarChar(25), v.buktiId)
			.input('tgl', sql.Date, v.tgl)
			.input('tglJthTempo', sql.Date, v.tglJthTempo)
			.input('orderReff', sql.VarChar(25), p.orderId.slice(0, 25))
			.input('buktiReff', sql.VarChar(25), p.orderReff.slice(0, 25))
			.input('kotor', sql.Decimal(18, 2), v.totalKotor)
			.input('pot', sql.Decimal(18, 2), v.totalPotongan)
			.input('potUM', sql.Decimal(18, 2), potonganUM)
			.input('biayaImpor', sql.Decimal(18, 2), Number(p.biayaImpor))
			.input('keterangan', sql.VarChar(100), v.keterangan)
			.input('ppn', sql.Decimal(6, 2), Number(p.ppn))
			.input('supplierId', sql.VarChar(25), supplierId)
			.input('currId', sql.VarChar(6), p.currId)
			.input('poId', sql.BigInt, poId)
			.query(
				`DECLARE @out TABLE (id bigint);
				 INSERT INTO dbo.tAP_TRANS (MemberID, BuktiID, TipeTrans, Tgl, OrderReff, BuktiReff, TotalKotor, TotalPotongan, TotalPotonganUM, TotalPPN, TotalNetto,
				                            BiayaImpor, Keterangan, PPN, TglJthTempo, SupplierID, Berat, Volume, Ongkos, StatusDokumen, ReffDokumen, StatusDP,
				                            StatusProses, NoFakturPajak, CurrID, CurrRate, CurrRateNew, UserCreate, DateCreate, Link_PurchaseOrderID1,
				                            TotalKotorRp, TotalPotonganRp, TotalDPPRp, CurrRatePPN, TotalPPNRp, TotalNettoRp)
				 OUTPUT INSERTED.APID INTO @out
				 VALUES (@memberId, @buktiId, '01', @tgl, @orderReff, @buktiReff, @kotor, @pot, @potUM, @totalPPN, @totalNetto,
				         @biayaImpor, @keterangan, @ppn, @tglJthTempo, @supplierId, 0, 0, 0, '', 'FK', '0',
				         0, '', @currId, @currRate, @currRate, @user, GETDATE(), @poId,
				         @kotorRp, @potRp, @dppRp, @ratePPN, @ppnRp, @nettoRp);
				 SELECT id FROM @out;`
			);
		return { ok: true, apId: String(r.recordset[0].id) };
	});
}

/** Edit — supplier, P.O, Potongan and the copied values stay; the Calculate rule runs again. */
export async function updateAf(memberId: number, user: string, apId: number, v: AfValues): Promise<boolean> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('user', sql.VarChar(50), user).input('apId', sql.BigInt, apId);
		const cur = (
			await req().query(
				`SELECT a.CurrID, a.PPN, a.BiayaImpor, a.TotalPotongan, a.TotalPotonganUM, ${PIB_RATE('a.Link_PurchaseOrderID1')} AS RateRp
				 FROM dbo.tAP_TRANS a WITH (UPDLOCK) WHERE a.MemberID = @memberId AND a.APID = @apId AND ${SCOPE.draft}`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!cur) return false;
		const t = computeFaktur({
			currId: s(cur.CurrID),
			rate: n(cur.RateRp),
			ppn: n(cur.PPN),
			kotor: v.totalKotor,
			biayaImpor: n(cur.BiayaImpor),
			potongan: n(cur.TotalPotongan),
			potonganUM: n(cur.TotalPotonganUM)
		});
		const r = await money(req(), t)
			.input('buktiId', sql.VarChar(25), v.buktiId)
			.input('tgl', sql.Date, v.tgl)
			.input('tglJthTempo', sql.Date, v.tglJthTempo)
			.input('kotor', sql.Decimal(18, 2), v.totalKotor)
			.input('keterangan', sql.VarChar(100), v.keterangan)
			.query(
				`UPDATE dbo.tAP_TRANS SET BuktiID = @buktiId, Tgl = @tgl, TglJthTempo = @tglJthTempo, TotalKotor = @kotor, Keterangan = @keterangan,
				        CurrRate = @currRate, CurrRateNew = @currRate, TotalPPN = @totalPPN, TotalNetto = @totalNetto, TotalKotorRp = @kotorRp,
				        TotalPotonganRp = @potRp, TotalDPPRp = @dppRp, CurrRatePPN = @ratePPN, TotalPPNRp = @ppnRp, TotalNettoRp = @nettoRp,
				        UserEdit = @user, DateEdit = GETDATE()
				 WHERE MemberID = @memberId AND APID = @apId AND StatusProses = 0;
				 SELECT @@ROWCOUNT AS affected;`
			);
		return n(r.recordset[0]?.affected) > 0;
	});
}

/** Delete a draft invoice and its detail (the old Delete left the detail behind, which kept its LBMs out of the next Generate). */
export async function deleteAf(memberId: number, apId: number): Promise<boolean> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('apId', sql.BigInt, apId);
		const own = await req().query(`SELECT 1 AS ok FROM dbo.tAP_TRANS a WITH (UPDLOCK) WHERE a.MemberID = @memberId AND a.APID = @apId AND ${SCOPE.draft}`);
		if (own.recordset.length === 0) return false;
		await req().query(`DELETE FROM dbo.tAP_TRANS_Detail WHERE APID = @apId`);
		const r = await req().query(`DELETE FROM dbo.tAP_TRANS WHERE MemberID = @memberId AND APID = @apId`);
		return (r.rowsAffected[0] ?? 0) > 0;
	});
}

/* ---- Detail --------------------------------------------------------------------------------- */

/** tAP_AkuisisiFaktur2 / _History grid1 (old order APID2 asc). */
export async function listAfDetail(memberId: number, apId: number, tab: AfTab): Promise<AfDetail[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT d.APID2, d.Pilih, d.NilaiKotorLBM, d.NilaiPotLBM, d.NilaiNettoLBM, d.NilaiUM, b.BuktiID, b.TipeTrans, b.Tgl, b.BuktiReff,
		        CASE WHEN b.TipeTrans = '02' THEN c.SJSupplier WHEN b.TipeTrans = '52' THEN c.OrderID ELSE b.OrderReff END AS OrderReff
		 FROM dbo.tAP_TRANS_Detail d
		 INNER JOIN dbo.tAP_TRANS h ON h.APID = d.APID
		 INNER JOIN dbo.tAP_TRANS b ON b.APID = d.Link_APID
		 OUTER APPLY (SELECT TOP 1 c.SJSupplier, c.OrderID FROM dbo.tStok1 c WHERE c.MemberID = b.MemberID AND c.OrderID = b.BuktiID) c
		 WHERE h.MemberID = @memberId AND d.APID = @apId
		 ORDER BY d.APID2`,
		{ memberId, apId }
	);
	return rows.map((r) => {
		const pilih = r.Pilih === true || r.Pilih === 1;
		const tipe = s(r.TipeTrans);
		const netto = n(r.NilaiNettoLBM);
		const um = n(r.NilaiUM);
		return {
			id: String(r.APID2),
			pilih,
			buktiId: s(r.BuktiID),
			tgl: isoDate(r.Tgl),
			tipeTrans: tipe,
			orderReff: s(r.OrderReff),
			buktiReff: s(r.BuktiReff),
			nilaiKotor: n(r.NilaiKotorLBM),
			nilaiPot: n(r.NilaiPotLBM),
			nilaiNetto: netto,
			nilaiUM: um,
			totalNilai: tab === 'history' ? (tipe === '53' ? um : netto) : pilih ? netto : 0
		};
	});
}

/**
 * sp_hitung_ulang_akuisisi_fakturpembelian(2): the invoice from its ticked rows — Kotor the LBM / LBK
 * netto, no Potongan, Potongan UM the UM, PPN = round((Kotor − UM) × %PPN), Netto = (Kotor − UM +
 * Biaya Impor) + round((Kotor − UM + Biaya Impor) × %PPN).
 */
const RETOTAL = `DECLARE @lbm decimal(18, 2), @um decimal(18, 2);
	SELECT @lbm = ISNULL(SUM(NilaiNettoLBM), 0), @um = ABS(ISNULL(SUM(NilaiUM), 0)) FROM dbo.tAP_TRANS_Detail WHERE APID = @apId AND Pilih = 1;
	UPDATE dbo.tAP_TRANS
	   SET TotalKotor = @lbm, TotalPotongan = 0, TotalPotonganUM = @um,
	       TotalPPN = ROUND((@lbm - @um) * 0.01 * PPN, 0),
	       TotalNetto = (@lbm - @um + ISNULL(BiayaImpor, 0)) + ROUND((@lbm - @um + ISNULL(BiayaImpor, 0)) * 0.01 * PPN, 0)
	 WHERE APID = @apId;`;

const draftReq = async (tx: sql.Transaction, memberId: number, apId: number) => {
	const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('apId', sql.BigInt, apId);
	const head = (
		await req().query(`SELECT a.SupplierID, a.Link_PurchaseOrderID1 FROM dbo.tAP_TRANS a WITH (UPDLOCK) WHERE a.MemberID = @memberId AND a.APID = @apId AND ${SCOPE.draft}`)
	).recordset[0] as { SupplierID: string; Link_PurchaseOrderID1: number | null } | undefined;
	return { req, head };
};

/**
 * "Generate Detail LBM" — sp_generate_tAP_TRANS_Detail: the supplier's LBM (02) and LBK (52) of the
 * P.O as Kotor / Potongan / Netto (LBK negative), and its UM (53) as a negative Nilai UM, that no
 * invoice lists yet; all unticked. Refused when the invoice has a detail already.
 */
export async function generateAfDetail(memberId: number, apId: number): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const { req, head } = await draftReq(tx, memberId, apId);
		if (!head) return { ok: false, error: 'Faktur tidak ditemukan atau sudah diproses.' };
		const has = n((await req().query(`SELECT COUNT(*) AS n FROM dbo.tAP_TRANS_Detail WHERE APID = @apId`)).recordset[0]?.n);
		if (has > 0) return { ok: false, error: 'Dokumen sudah pernah digenerate, hapuskan detail terlebih dahulu.' };
		const r = await req()
			.input('supplierId', sql.VarChar(25), s(head.SupplierID))
			.input('poId', sql.BigInt, head.Link_PurchaseOrderID1 ?? 0)
			.query(
				`INSERT INTO dbo.tAP_TRANS_Detail (APID, Link_APID, NilaiKotorLBM, NilaiPotLBM, NilaiNettoLBM, NilaiUM, Pilih)
				 SELECT @apId, a.APID,
				        CASE WHEN a.TipeTrans = '53' THEN 0 ELSE a.TotalKotor * CASE WHEN a.TipeTrans = '02' THEN 1 ELSE -1 END END,
				        CASE WHEN a.TipeTrans = '53' THEN 0 ELSE a.TotalPotongan * CASE WHEN a.TipeTrans = '02' THEN 1 ELSE -1 END END,
				        CASE WHEN a.TipeTrans = '53' THEN 0 ELSE a.TotalNetto * CASE WHEN a.TipeTrans = '02' THEN 1 ELSE -1 END END,
				        CASE WHEN a.TipeTrans = '53' THEN a.TotalNetto * -1 ELSE 0 END,
				        0
				 FROM dbo.tAP_TRANS a
				 WHERE a.MemberID = @memberId AND a.SupplierID = @supplierId AND a.Link_PurchaseOrderID1 = @poId AND a.TipeTrans IN ('02', '52', '53')
				   AND NOT EXISTS (SELECT 1 FROM dbo.tAP_TRANS_Detail d WHERE d.Link_APID = a.APID)
				 ORDER BY CASE WHEN a.TipeTrans = '53' THEN 1 ELSE 0 END, a.APID;
				 SELECT @@ROWCOUNT AS n;`
			);
		return { ok: true, count: n(r.recordset[0]?.n) };
	});
}

/** "Select/Unselect" a detail row, then re-total the invoice. */
export async function toggleAfDetail(memberId: number, apId: number, detailId: number): Promise<boolean> {
	return runTx(async (tx) => {
		const { req, head } = await draftReq(tx, memberId, apId);
		if (!head) return false;
		const r = await req()
			.input('detailId', sql.BigInt, detailId)
			.query(`UPDATE dbo.tAP_TRANS_Detail SET Pilih = CASE WHEN Pilih = 1 THEN 0 ELSE 1 END WHERE APID2 = @detailId AND APID = @apId; SELECT @@ROWCOUNT AS n;`);
		if (n(r.recordset[0]?.n) === 0) return false;
		await req().query(RETOTAL);
		return true;
	});
}

/** Delete a detail row, then re-total the invoice. */
export async function deleteAfDetail(memberId: number, apId: number, detailId: number): Promise<boolean> {
	return runTx(async (tx) => {
		const { req, head } = await draftReq(tx, memberId, apId);
		if (!head) return false;
		const r = await req().input('detailId', sql.BigInt, detailId).query(`DELETE FROM dbo.tAP_TRANS_Detail WHERE APID2 = @detailId AND APID = @apId; SELECT @@ROWCOUNT AS n;`);
		if (n(r.recordset[0]?.n) === 0) return false;
		await req().query(RETOTAL);
		return true;
	});
}

/**
 * "Approved Dokumen" — sp_approved_tAP_TRANS_AkuisisiFaktur: needs a ticked row and the invoice's
 * Kotor, Potongan UM and Kotor + Biaya Impor − UM equal to the ticked rows'; then closes the invoice
 * (StatusProses 1) and drops the unticked rows.
 */
export async function approveAf(memberId: number, user: string, apId: number): Promise<{ ok: true } | { ok: false; error: string }> {
	return runTx(async (tx) => {
		const { req, head } = await draftReq(tx, memberId, apId);
		if (!head) return { ok: false, error: 'Faktur tidak ditemukan atau sudah diproses.' };
		const t = (
			await req().query(
				`SELECT a.TotalKotor AS k1, a.TotalPotonganUM AS u1, ISNULL(a.BiayaImpor, 0) AS bi,
				        (SELECT COUNT(*) FROM dbo.tAP_TRANS_Detail WHERE APID = @apId AND Pilih = 1) AS picked,
				        (SELECT ISNULL(SUM(NilaiKotorLBM), 0) FROM dbo.tAP_TRANS_Detail WHERE APID = @apId AND Pilih = 1) AS k2,
				        (SELECT ISNULL(SUM(ABS(NilaiUM)), 0) FROM dbo.tAP_TRANS_Detail WHERE APID = @apId AND Pilih = 1) AS u2
				 FROM dbo.tAP_TRANS a WHERE a.APID = @apId`
			)
		).recordset[0] as Record<string, unknown>;
		if (n(t.picked) <= 0) return { ok: false, error: 'Belum ada detail transaksi, periksa kembali.' };
		const k1 = n(t.k1);
		const u1 = n(t.u1);
		const k2 = n(t.k2);
		const u2 = n(t.u2);
		const bi = n(t.bi);
		const eq = (a: number, b: number) => Math.abs(a - b) < 0.005;
		if (!eq(k1, k2) || !eq(u1, u2) || !eq(k1 + bi - u1, k2 + bi - u2)) {
			return { ok: false, error: 'Nilai Faktur tidak sesuai dengan Total Detail Transaksi, periksa kembali.' };
		}
		await req()
			.input('user', sql.VarChar(50), user)
			.query(`UPDATE dbo.tAP_TRANS SET StatusProses = 1, UserEdit = @user, DateEdit = GETDATE() WHERE APID = @apId AND StatusProses = 0`);
		await req().query(`DELETE FROM dbo.tAP_TRANS_Detail WHERE APID = @apId AND Pilih = 0`);
		return { ok: true };
	});
}
