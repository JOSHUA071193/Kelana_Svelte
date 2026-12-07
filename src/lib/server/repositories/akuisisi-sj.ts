import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import type { AkuisisiAksi, AkuisisiLine, AkuisisiSj, AkuisisiTotals, ItemKembali } from '$lib/types/akuisisi-sj';

/**
 * Akuisisi Surat Jalan — see $lib/types/akuisisi-sj. The list is sp_retrieve_sj1_Akuisisi; the
 * three processes are sp_approved_akuisisi_sj_terimafull / _batalfull / _terimasebagian and the
 * per-item return is sp_sj_retur_sebagian, each in one transaction with the same numbers and
 * amounts. Everything is limited to the user's member, and to SJ documents: a sales-return draft
 * (also StatusProses 0) is left to Retur Penjualan.
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');

const PENDING = `ISNULL(a.StatusProses, 0) = 0 AND ISNULL(a.StatusKembali, '') <> 'R'`;

const FROM = `FROM dbo.tSJ1 a
	INNER JOIN dbo.mCustomer b ON b.MemberID = a.MemberID AND b.CustomerID = a.CustomerID
	LEFT JOIN dbo.mSalesman c ON c.MemberID = a.MemberID AND c.SalesmanID = a.SalesmanID
	OUTER APPLY (SELECT COUNT(*) AS TotalItem, SUM(ISNULL(x.Qty, 0)) AS TotalQty FROM dbo.tSJ2 x WHERE x.SJID1 = a.SJID1) d
	OUTER APPLY (SELECT COUNT(*) AS ItemKembali FROM dbo.tSJ2_Sebagian y WHERE y.SJID1 = a.SJID1) k
	LEFT JOIN dbo.mEkspedisi e ON e.EkspedisiID = a.EkspedisiID
	WHERE a.MemberID = @memberId AND ${PENDING}`;

const COLUMN_MAP: SqlColumnMap = {
	orderId: 'a.OrderID',
	tgl: 'a.Tgl',
	orderReff: 'a.OrderReff',
	customerName: 'b.CustomerName',
	namaSalesman: 'c.NamaSalesman',
	namaEkspedisi: 'e.NamaEkspedisi',
	keterangan: 'a.Keterangan',
	totalItem: 'ISNULL(d.TotalItem, 0)',
	totalQty: 'ISNULL(d.TotalQty, 0)',
	statusByPass: 'ISNULL(a.StatusByPass, 0)',
	itemKembali: 'ISNULL(k.ItemKembali, 0)'
};
const SEARCH = ['a.OrderID', 'a.OrderReff', 'a.CustomerID', 'b.CustomerName', 'c.NamaSalesman', 'a.Keterangan', 'e.NamaEkspedisi'];

const SELECT = `a.SJID1, a.OrderID, a.Tgl, a.OrderReff, b.CustomerName, c.NamaSalesman, e.NamaEkspedisi, a.Keterangan, a.StatusByPass,
	ISNULL(d.TotalItem, 0) AS TotalItem, ISNULL(d.TotalQty, 0) AS TotalQty, ISNULL(k.ItemKembali, 0) AS ItemKembali`;

function mapRow(r: Record<string, unknown>): AkuisisiSj {
	return {
		id: String(r.SJID1),
		orderId: s(r.OrderID),
		tgl: isoDate(r.Tgl),
		orderReff: s(r.OrderReff),
		customerName: s(r.CustomerName),
		namaSalesman: s(r.NamaSalesman),
		namaEkspedisi: s(r.NamaEkspedisi),
		keterangan: s(r.Keterangan),
		totalItem: n(r.TotalItem),
		totalQty: n(r.TotalQty),
		statusByPass: n(r.StatusByPass) !== 0,
		itemKembali: n(r.ItemKembali)
	};
}

/** tSJAkuisisi1 grid1 (the procedure orders by Tgl desc). */
export async function listAkuisisi(memberId: number, params: PaginationParams): Promise<PaginatedResult<AkuisisiSj> & { totals: AkuisisiTotals }> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.Tgl DESC', 'a.SJID1 DESC'] });
	const sum = (
		await queryWith<Record<string, unknown>>(`SELECT COUNT(*) AS n, SUM(ISNULL(d.TotalItem, 0)) AS i, SUM(ISNULL(d.TotalQty, 0)) AS q ${FROM}${where}`, bound)
	)[0];
	const total = n(sum?.n);
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 10));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return { rows: rows.map(mapRow), total, page, pageSize, totalPages, totals: { totalItem: n(sum?.i), totalQty: n(sum?.q) } };
}

/** A note still waiting to come back, or undefined. */
export async function getAkuisisi(memberId: number, sjId: number): Promise<AkuisisiSj | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${FROM} AND a.SJID1 = @sjId`, { memberId, sjId });
	return rows[0] ? mapRow(rows[0]) : undefined;
}

/** tSJAkuisisi2 grid1 (SJID2 asc), with what of each item is listed as coming back. */
export async function listAkuisisiLines(memberId: number, sjId: number): Promise<AkuisisiLine[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT x.SJID2, x.StokID, p.NamaProduk, r.NamaPrinsipal, g.NamaGudang, x.Qty,
		        (SELECT SUM(ISNULL(y.Qty, 0)) FROM dbo.tSJ2_Sebagian y WHERE y.SJID2 = x.SJID2) AS QtyKembali
		 FROM dbo.tSJ2 x
		 INNER JOIN dbo.tSJ1 a ON a.SJID1 = x.SJID1
		 INNER JOIN dbo.mProduk p ON p.IDProduk = x.IDProduk
		 LEFT JOIN dbo.mPrinsipal r ON r.MemberID = p.MemberID AND r.PrinsipalID = p.PrinsipalID
		 LEFT JOIN dbo.mGudang g ON g.MemberID = x.MemberID AND g.GudangID = x.GudangID
		 WHERE a.MemberID = @memberId AND x.SJID1 = @sjId
		 ORDER BY x.SJID2`,
		{ memberId, sjId }
	);
	return rows.map((r) => ({
		id: String(r.SJID2),
		stokId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		namaPrinsipal: s(r.NamaPrinsipal),
		namaGudang: s(r.NamaGudang),
		qty: n(r.Qty),
		qtyKembali: n(r.QtyKembali)
	}));
}

/** tSJAkuisisi2_Sebagian grid1 (SJID2 asc). */
export async function listItemKembali(memberId: number, sjId: number): Promise<ItemKembali[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT y.SJID2, y.StokID, p.NamaProduk, r.NamaPrinsipal, g.NamaGudang, y.Qty
		 FROM dbo.tSJ2_Sebagian y
		 INNER JOIN dbo.tSJ1 a ON a.SJID1 = y.SJID1
		 INNER JOIN dbo.mProduk p ON p.IDProduk = y.IDProduk
		 LEFT JOIN dbo.mPrinsipal r ON r.MemberID = p.MemberID AND r.PrinsipalID = p.PrinsipalID
		 LEFT JOIN dbo.mGudang g ON g.MemberID = y.MemberID AND g.GudangID = y.GudangID
		 WHERE a.MemberID = @memberId AND y.SJID1 = @sjId
		 ORDER BY y.SJID2`,
		{ memberId, sjId }
	);
	return rows.map((r) => ({
		id: String(r.SJID2),
		stokId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		namaPrinsipal: s(r.NamaPrinsipal),
		namaGudang: s(r.NamaGudang),
		qty: n(r.Qty)
	}));
}

type Result = { ok: true; message: string } | { ok: false; error: string };

/**
 * "Retur Sebagian" (dialog_sj_retur_sebagian → sp_sj_retur_sebagian): list `qty` of one item as
 * coming back — a whole number above 0 and at most what was sent; Kotor, Pot and Netto pro rata,
 * rounded to whole rupiah. An item can be listed once (delete it to change the quantity).
 */
export async function addItemKembali(memberId: number, sjId2: number, qty: number): Promise<Result> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('sjId2', sql.BigInt, sjId2);
		const line = (
			await req().query(
				`SELECT x.Qty, (SELECT COUNT(*) FROM dbo.tSJ2_Sebagian y WITH (UPDLOCK, HOLDLOCK) WHERE y.SJID2 = x.SJID2) AS Ada
				 FROM dbo.tSJ2 x INNER JOIN dbo.tSJ1 a WITH (UPDLOCK) ON a.SJID1 = x.SJID1
				 WHERE x.SJID2 = @sjId2 AND a.MemberID = @memberId AND ${PENDING}`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!line) return { ok: false, error: 'Item tidak ditemukan atau surat jalan sudah diproses.' };
		if (n(line.Ada) > 0) return { ok: false, error: 'Item ini sudah ada di Item Kembali. Hapus dulu untuk mengganti Qty.' };
		const sent = Math.trunc(n(line.Qty));
		if (!Number.isInteger(qty) || qty <= 0 || qty > sent) return { ok: false, error: 'Qty Retur ada yang salah, periksa kembali' };
		const ins = await req()
			.input('qty', sql.Int, qty)
			.query(
				`DECLARE @q int, @kotor decimal(18,2), @pot decimal(18,2), @netto decimal(18,2), @ongkir decimal(18,0);
				 SELECT @q = Qty, @kotor = Kotor, @pot = Pot, @ongkir = Ongkir, @netto = Netto FROM dbo.tSJ2 WHERE SJID2 = @sjId2;
				 INSERT INTO dbo.tSJ2_Sebagian (SJID2, SJID1, MemberID, SalesOrderID2, IDProduk, StokID, Qty, Hrg, Pot, Kotor, Ongkir, Netto, TipeTrans,
				        Qty1, Qty2, Qty3, IsiSedang, IsiBesar, SatKecil, SatSedang, SatBesar, HrgKecil, HrgSedang, HrgBesar,
				        Pot1, Pot2, Pot3, Pot4, Pot5, Pot1_Netto, Pot2_Netto, Pot3_Netto, Pot4_Netto, Pot5_Netto, GudangID)
				 SELECT SJID2, SJID1, MemberID, SalesOrderID2, IDProduk, StokID, @qty, Hrg,
				        ROUND((@pot / @q) * @qty, 0), ROUND((@kotor / @q) * @qty, 0), @ongkir, ROUND((@netto / @q) * @qty, 0), '+',
				        0, 0, @qty, IsiSedang, IsiBesar, SatKecil, SatSedang, SatBesar, HrgKecil, HrgSedang, HrgBesar,
				        Pot1, Pot2, Pot3, Pot4, Pot5, Pot1_Netto, Pot2_Netto, Pot3_Netto, Pot4_Netto, Pot5_Netto, GudangID
				 FROM dbo.tSJ2 WHERE SJID2 = @sjId2;`
			);
		if ((ins.rowsAffected.at(-1) ?? 0) !== 1) throw new Error('retur sebagian: not inserted');
		return { ok: true, message: `Item kembali ${qty} ditambahkan.` };
	});
}

/** tSJAkuisisi2_Sebagian "Delete Item", while its note is still pending. */
export async function deleteItemKembali(memberId: number, sjId2: number): Promise<boolean> {
	const rows = await queryWith<{ n: number }>(
		`DELETE y FROM dbo.tSJ2_Sebagian y INNER JOIN dbo.tSJ1 a ON a.SJID1 = y.SJID1
		 WHERE y.SJID2 = @sjId2 AND a.MemberID = @memberId AND ${PENDING};
		 SELECT @@ROWCOUNT AS n;`,
		{ memberId, sjId2 }
	);
	return n(rows[0]?.n) > 0;
}

/** The next <Initial>/yyMM/FKP/nnnn of today, read under a lock. */
const FKP = `DECLARE @key varchar(25) = @initial + '/' + FORMAT(@tgl, 'yyMM') + '/FKP/';
	DECLARE @lastFk varchar(25) = (SELECT MAX(BuktiID) FROM dbo.tAR_TRANS WITH (UPDLOCK, HOLDLOCK) WHERE MemberID = @memberId AND LEFT(BuktiID, LEN(@key)) = @key);
	DECLARE @buktiId varchar(25) = @key + RIGHT('0000' + CAST((ISNULL(TRY_CONVERT(int, RIGHT(@lastFk, 4)), 0) + 1) % 10000 AS varchar(5)), 4);`;

/** The next RT<member 000><Divisi><yyMM>-nnnn of today, read under a lock. */
const RT = `DECLARE @rtKey varchar(25) = 'RT' + FORMAT(@memberId, '000') + ISNULL(@divisiId, '') + FORMAT(@today, 'yyMM') + '-';
	DECLARE @lastRt varchar(25) = (SELECT MAX(OrderID) FROM dbo.tSJ1 WITH (UPDLOCK, HOLDLOCK) WHERE MemberID = @memberId AND LEFT(OrderID, LEN(@rtKey)) = @rtKey);
	DECLARE @rtId varchar(25) = @rtKey + RIGHT('0000' + CAST((ISNULL(TRY_CONVERT(int, RIGHT(@lastRt, 4)), 0) + 1) % 10000 AS varchar(5)), 4);`;

/** The SJ's header fields every process reads (the procedures' @x… variables). */
const HEAD = `DECLARE @today datetime = GETDATE();
	DECLARE @tgl datetime = CONVERT(date, @today);
	DECLARE @salesmanId varchar(25), @orderReff varchar(25), @buktiReff varchar(25), @soId bigint, @customerId varchar(25),
	        @currId varchar(6), @ppn decimal(18,2), @divisiId varchar(25), @umur int;
	SELECT @salesmanId = SalesmanID, @orderReff = OrderReff, @buktiReff = OrderID, @soId = SalesOrderID1, @customerId = CustomerID,
	       @currId = CurrID, @ppn = PPN, @divisiId = DivisiID
	FROM dbo.tSJ1 WHERE SJID1 = @sjId;
	SELECT @umur = ISNULL((SELECT UmurFaktur FROM dbo.mCustomer WHERE MemberID = @memberId AND CustomerID = @customerId), 0);`;

/** tAR_TRANS '02' for the invoice; @arKotor, @arPot, @arDpp, @arPpn, @arNetto set by the caller. */
const AR_INSERT = `DECLARE @arOut TABLE (id bigint);
	INSERT INTO dbo.tAR_TRANS (MemberID, BuktiID, TipeTrans, Tgl, SalesmanID, OrderReff, BuktiReff, PPN,
	                           CustomerID, TotalKotor, TotalPotongan, TotalPotonganUM, TotalOngkir, TotalDPP, TotalPPN, TotalNetto,
	                           CurrID, CurrRate, CurrRateNew, UserCreate, DateCreate,
	                           Keterangan, Link_SalesOrderID1, StatusDP, StatusProses,
	                           UserDelete, DateDelete, Link_SuratJalanID1, UmurHari, TglJthTempo, ReffDokumen)
	OUTPUT INSERTED.ARID INTO @arOut
	VALUES (@memberId, @buktiId, '02', @tgl, @salesmanId, @orderReff, @buktiReff, @ppn,
	        @customerId, @arKotor, @arPot, 0.00, 0.00, @arDpp, @arPpn, @arNetto,
	        @currId, 1, 1, @actor, @today,
	        'PENJUALAN - ' + @buktiId, @soId, 0, 1,
	        @actor, @today, @sjId, @umur, DATEADD(day, @umur, @tgl), 'FK');
	DECLARE @arId bigint = (SELECT id FROM @arOut);`;

/** A return note copying the SJ header (status read after it was marked), StatusKembali @kembali. */
const RT_HEADER = `DECLARE @rtOut TABLE (id bigint);
	INSERT INTO dbo.tSJ1 (OrderID, SalesOrderID1, Tgl, OrderReff, MemberID, CustomerID, DivisiID, PPN, POT, PrinsipalID,
	                      Keterangan, GroupID, SalesmanID, StatusOrder, StatusProses, StatusByPass, CurrID,
	                      UserCreate, DateCreate, UserDelete, DateDelete, StatusKembali, Link_EX_SJID1)
	OUTPUT INSERTED.SJID1 INTO @rtOut
	SELECT @rtId, SalesOrderID1, @tgl, OrderReff, MemberID, CustomerID, DivisiID, PPN, POT, PrinsipalID,
	       Keterangan, GroupID, SalesmanID, StatusOrder, StatusProses, StatusByPass, CurrID,
	       @actor, @today, @actor, @today, @kembali, @sjId
	FROM dbo.tSJ1 WHERE SJID1 = @sjId;
	DECLARE @rtSjId bigint = (SELECT id FROM @rtOut);`;

const ITEM_COLS = `Qty1, Qty2, Qty3, IsiSedang, IsiBesar, SatKecil, SatSedang, SatBesar, HrgKecil, HrgSedang, HrgBesar,
	Pot1, Pot2, Pot3, Pot4, Pot5, Pot1_Netto, Pot2_Netto, Pot3_Netto, Pot4_Netto, Pot5_Netto`;

/**
 * Terima Full / Batal Semua / Kembali Sebagian for one pending SJ of the member. Refuses as the
 * procedures did: a processed note, Item Kembali present (Full, Batal) or absent (Sebagian), and an
 * empty Initial Member where an invoice number is needed.
 */
export async function prosesAkuisisi(memberId: number, sjId: number, aksi: AkuisisiAksi, actor: string): Promise<Result> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('sjId', sql.BigInt, sjId).input('actor', sql.VarChar(50), actor);
		const head = (
			await req().query(
				`SELECT a.OrderID, m.InitialMember,
				        (SELECT COUNT(*) FROM dbo.tSJ2 x WHERE x.SJID1 = a.SJID1) AS Lines,
				        (SELECT COUNT(*) FROM dbo.tSJ2_Sebagian y WITH (UPDLOCK, HOLDLOCK) WHERE y.SJID1 = a.SJID1) AS Kembali
				 FROM dbo.tSJ1 a WITH (UPDLOCK)
				 LEFT JOIN dbo.mMember m ON m.MemberID = a.MemberID
				 WHERE a.MemberID = @memberId AND a.SJID1 = @sjId AND ${PENDING}`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!head) return { ok: false, error: 'Tidak ada data yang akan diproses, periksa kembali' };
		const kembali = n(head.Kembali);
		if (aksi !== 'kembaliSebagian' && kembali > 0) return { ok: false, error: 'Ada data retur sebagian yang akan diproses, periksa kembali' };
		if (aksi === 'kembaliSebagian' && kembali <= 0) return { ok: false, error: 'Tidak ada data retur sebagian yang akan diproses, periksa kembali' };
		const initial = s(head.InitialMember);
		if (aksi !== 'batalSemua' && !initial) return { ok: false, error: 'Initial Member belum diisi, nomor faktur tidak bisa dibuat.' };
		const lines = n(head.Lines);
		const r = req().input('initial', sql.VarChar(4), initial).input('lines', sql.Int, lines);

		if (aksi === 'terimaFull') {
			const res = await r.query(
				`${HEAD}
				 UPDATE dbo.tSJ1 SET StatusProses = 1, StatusKembali = 'F', UserDelete = @actor, DateDelete = @today
				 WHERE SJID1 = @sjId AND ISNULL(StatusProses, 0) = 0;
				 IF @@ROWCOUNT <> 1 THROW 50001, 'akuisisi: SJ not updated', 1;
				 ${FKP}
				 DECLARE @arKotor decimal(18,2), @arNetto0 decimal(18,2), @arPpn decimal(18,2), @arPot decimal(18,2);
				 SELECT @arKotor = SUM(ISNULL(Kotor, 0.00)), @arNetto0 = SUM(ISNULL(Netto, 0.00)) FROM dbo.tSJ2 WHERE SJID1 = @sjId;
				 SELECT @arPpn = @arNetto0 - ROUND(SUM(ISNULL(Netto, 0.00)) / (1.00 + (@ppn / 100.00)), 0) FROM dbo.tSJ2 WHERE SJID1 = @sjId;
				 SET @arPot = ISNULL(@arKotor, 0.00) - ISNULL(@arNetto0, 0.00);
				 DECLARE @arDpp decimal(18,2) = @arNetto0, @arNetto decimal(18,2) = @arNetto0 + @arPpn;
				 ${AR_INSERT}
				 INSERT INTO dbo.tAR_TRANS_Detail (ARID, MemberID, SalesOrderID2, SJID2, StokID, IDProduk, Qty, Hrg, Pot, Kotor, Netto, ${ITEM_COLS},
				        GudangID, TipeTrans, UserCreate, UserEdit, StatusOrder)
				 SELECT @arId, a.MemberID, a.SalesOrderID2, a.SJID2, a.StokID, a.IDProduk, a.Qty, a.Hrg, a.Pot, a.Kotor, a.Netto,
				        a.Qty1, a.Qty2, a.Qty3, a.IsiSedang, a.IsiBesar, a.SatKecil, a.SatSedang, a.SatBesar, a.HrgKecil, a.HrgSedang, a.HrgBesar,
				        a.Pot1, a.Pot2, a.Pot3, a.Pot4, a.Pot5, a.Pot1_Netto, a.Pot2_Netto, a.Pot3_Netto, a.Pot4_Netto, a.Pot5_Netto,
				        a.GudangID, a.TipeTrans, a.UserCreate, @today, a.StatusOrder
				 FROM dbo.tSJ2 a WHERE a.SJID1 = @sjId;
				 IF @@ROWCOUNT <> @lines THROW 50002, 'akuisisi: detail count mismatch', 1;
				 SELECT @buktiId AS buktiId;`
			);
			return { ok: true, message: `Proses Approved Dokumen ${s(res.recordset[0]?.buktiId)} Berhasil` };
		}

		if (aksi === 'batalSemua') {
			const res = await r.input('kembali', sql.Char(1), 'B').query(
				`${HEAD}
				 UPDATE dbo.tSJ1 SET StatusProses = 1, StatusKembali = 'B', Link_EX_SJID1 = @sjId, UserDelete = @actor, DateDelete = @today
				 WHERE SJID1 = @sjId AND ISNULL(StatusProses, 0) = 0;
				 IF @@ROWCOUNT <> 1 THROW 50001, 'akuisisi: SJ not updated', 1;
				 ${RT}
				 ${RT_HEADER}
				 INSERT INTO dbo.tSJ2 (SJID1, MemberID, SalesOrderID2, IDProduk, StokID, Qty, Hrg, Pot, Kotor, Netto, TipeTrans, ${ITEM_COLS}, Ongkir, GudangID, UserCreate, DateCreate)
				 SELECT @rtSjId, MemberID, SalesOrderID2, IDProduk, StokID, Qty, Hrg, Pot, Kotor, Netto, '+', ${ITEM_COLS}, Ongkir, GudangID, @actor, @today
				 FROM dbo.tSJ2 WHERE SJID1 = @sjId;
				 IF @@ROWCOUNT <> @lines THROW 50002, 'akuisisi: detail count mismatch', 1;
				 SELECT @rtId AS rtId;`
			);
			return { ok: true, message: `Surat jalan dibatalkan; barang kembali dengan ${s(res.recordset[0]?.rtId)}.` };
		}

		const res = await r.input('kembali', sql.Char(1), 'S').query(
			`${HEAD}
			 DECLARE @kotor decimal(18,2), @netto decimal(18,2), @pot decimal(18,2), @kotor1 decimal(18,2), @netto1 decimal(18,2), @pot1 decimal(18,2);
			 SELECT @kotor = SUM(ISNULL(Kotor, 0.00)), @netto = SUM(ISNULL(Netto, 0.00)) FROM dbo.tSJ2 WHERE SJID1 = @sjId;
			 SET @pot = ISNULL(@kotor, 0.00) - ISNULL(@netto, 0.00);
			 SELECT @kotor1 = SUM(ISNULL(Kotor, 0.00)), @netto1 = SUM(ISNULL(Netto, 0.00)) FROM dbo.tSJ2_Sebagian WHERE SJID1 = @sjId;
			 SET @pot1 = ISNULL(@kotor1, 0.00) - ISNULL(@netto1, 0.00);
			 DECLARE @kept TABLE (SJID2 bigint, xQty decimal(18,3), xKotor decimal(18,2), xPot decimal(18,2), xNetto decimal(18,2));
			 INSERT INTO @kept
			 SELECT SJID2, SUM(Qty), SUM(Kotor), SUM(Pot), SUM(Netto) FROM (
			     SELECT SJID2, Qty, Kotor, Pot, Netto FROM dbo.tSJ2 WHERE SJID1 = @sjId
			     UNION ALL
			     SELECT SJID2, Qty * -1, Kotor * -1, Pot * -1, Netto * -1 FROM dbo.tSJ2_Sebagian WHERE SJID1 = @sjId
			 ) x GROUP BY SJID2 HAVING SUM(Qty) <> 0;
			 DECLARE @keptRows int = (SELECT COUNT(*) FROM @kept);
			 DECLARE @backRows int = (SELECT COUNT(*) FROM dbo.tSJ2_Sebagian WHERE SJID1 = @sjId);

			 UPDATE dbo.tSJ1 SET StatusProses = 1, StatusKembali = 'S', Link_EX_SJID1 = @sjId, UserDelete = @actor, DateDelete = @today
			 WHERE SJID1 = @sjId AND ISNULL(StatusProses, 0) = 0;
			 IF @@ROWCOUNT <> 1 THROW 50001, 'akuisisi: SJ not updated', 1;

			 ${FKP}
			 -- As the procedure: Kotor and Potongan of what stayed; DPP, PPN and Netto 0.
			 DECLARE @arKotor decimal(18,2) = @kotor - @kotor1, @arPot decimal(18,2) = ISNULL(@pot, 0.00) - ISNULL(@pot1, 0.00),
			         @arDpp decimal(18,2) = 0.00, @arPpn decimal(18,2) = 0.00, @arNetto decimal(18,2) = 0.00;
			 ${AR_INSERT}
			 INSERT INTO dbo.tAR_TRANS_Detail (ARID, MemberID, SalesOrderID2, SJID2, StokID, IDProduk, Qty, Hrg, Pot, Kotor, Netto, ${ITEM_COLS},
			        GudangID, TipeTrans, UserCreate, UserEdit, StatusOrder)
			 SELECT @arId, a.MemberID, a.SalesOrderID2, a.SJID2, a.StokID, a.IDProduk, b.xQty, a.Hrg, b.xPot, b.xKotor, b.xNetto,
			        0, 0, b.xQty, a.IsiSedang, a.IsiBesar, a.SatKecil, a.SatSedang, a.SatBesar, a.HrgKecil, a.HrgSedang, a.HrgBesar,
			        a.Pot1, a.Pot2, a.Pot3, a.Pot4, a.Pot5, a.Pot1_Netto, a.Pot2_Netto, a.Pot3_Netto, a.Pot4_Netto, a.Pot5_Netto,
			        a.GudangID, a.TipeTrans, a.UserCreate, @today, a.StatusOrder
			 FROM @kept b INNER JOIN dbo.tSJ2 a ON a.SJID2 = b.SJID2;
			 IF @@ROWCOUNT <> @keptRows THROW 50002, 'akuisisi: invoice detail count mismatch', 1;

			 ${RT}
			 ${RT_HEADER}
			 INSERT INTO dbo.tSJ2 (SJID1, MemberID, SalesOrderID2, IDProduk, StokID, Qty, Hrg, Pot, Kotor, Netto, TipeTrans, ${ITEM_COLS}, GudangID, UserCreate, DateCreate)
			 SELECT @rtSjId, MemberID, SalesOrderID2, IDProduk, StokID, Qty, Hrg, Pot, Kotor, Netto, '+', ${ITEM_COLS}, GudangID, @actor, @today
			 FROM dbo.tSJ2_Sebagian WHERE SJID1 = @sjId;
			 IF @@ROWCOUNT <> @backRows THROW 50003, 'akuisisi: return detail count mismatch', 1;

			 UPDATE dbo.tSJ2_Sebagian SET UserDelete = @actor, DateDelete = @today, StatusOrder = 'DONE' WHERE SJID1 = @sjId;
			 SELECT @buktiId AS buktiId, @rtId AS rtId;`
		);
		const out = res.recordset[0] as Record<string, unknown> | undefined;
		return { ok: true, message: `Proses Approved Dokumen ${s(out?.buktiId)} Berhasil (kembali: ${s(out?.rtId)}).` };
	});
}
