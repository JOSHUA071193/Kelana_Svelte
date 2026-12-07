import { getReportPool, queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { SO_STAGE, type SoLine, type SoLookups, type SoStage, type SoTab, type SoTotals, type StokOpname } from '$lib/types/stok-opname';

/**
 * Stok Opname — see $lib/types/stok-opname. The header grids are tOpname11 / 21 / 31 and their
 * _History, the lines tOpname12 / 22 / 32. The old pages' actions were stored procedures and are
 * still run as such (they number the form and book the adjustment documents); since they take
 * any id, each call here first checks that the document is the user's own, in their member and at
 * the stage's status. Everything else (the form, Delete, Delete All Data Detail, the counted
 * stock) is plain SQL limited the same way.
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');

const status = (stage: SoStage, tab: SoTab) => SO_STAGE[stage].status + (tab === 'draft' ? 0 : 1);
/** The user's own documents of the member (grid1 filter="UserCreate = @BusinessRules_UserName"). */
const OWN = `a.MemberID = @memberId AND a.UserCreate = @user`;

const from = (stage: SoStage, tab: SoTab) => `FROM dbo.tStokOpname1 a
	INNER JOIN dbo.mGudang b ON b.MemberID = a.MemberID AND b.GudangID = a.GudangID
	LEFT JOIN dbo.mPrinsipal c ON c.MemberID = a.MemberID AND c.PrinsipalID = a.PrinsipalID
	LEFT JOIN dbo.mDivisi f ON f.MemberID = a.MemberID AND f.DivisiID = a.DivisiID
	OUTER APPLY (SELECT COUNT(*) AS TotalItem, SUM(ISNULL(x.QtyStokOpname, 0)) AS TotalOpname, SUM(ISNULL(x.QtyStokFisik, 0)) AS TotalFisik,
	                    SUM(ISNULL(x.QtyStokSelisih, 0)) AS TotalSelisih
	             FROM dbo.tStokOpname2 x WHERE x.StokOpnameID1 = a.StokOpnameID1) t
	WHERE ${OWN} AND a.StatusProses = ${status(stage, tab)}`;

const COLUMN_MAP: SqlColumnMap = {
	orderId: 'a.OrderID',
	tgl: 'a.Tgl',
	orderReff: 'a.OrderReff',
	prinsipalId: 'a.PrinsipalID',
	namaPrinsipal: 'c.NamaPrinsipal',
	gudangId: 'a.GudangID',
	namaGudang: 'b.NamaGudang',
	keterangan: 'a.Keterangan',
	totalItem: 'ISNULL(t.TotalItem, 0)',
	totalOpname: 'ISNULL(t.TotalOpname, 0)',
	totalFisik: 'ISNULL(t.TotalFisik, 0)',
	totalSelisih: 'ISNULL(t.TotalSelisih, 0)'
};
const SEARCH = ['a.OrderID', 'a.OrderReff', 'a.PrinsipalID', 'c.NamaPrinsipal', 'a.GudangID', 'b.NamaGudang', 'a.Keterangan'];

const SELECT = `a.StokOpnameID1, a.OrderID, a.Tgl, a.OrderReff, a.DivisiID, f.NamaDivisi, a.PrinsipalID, c.NamaPrinsipal, a.GudangID, b.NamaGudang,
	a.Keterangan, ISNULL(t.TotalItem, 0) AS TotalItem, ISNULL(t.TotalOpname, 0) AS TotalOpname, ISNULL(t.TotalFisik, 0) AS TotalFisik,
	ISNULL(t.TotalSelisih, 0) AS TotalSelisih`;

function mapRow(r: Record<string, unknown>): StokOpname {
	return {
		id: String(r.StokOpnameID1),
		orderId: s(r.OrderID),
		tgl: isoDate(r.Tgl),
		orderReff: s(r.OrderReff),
		divisiId: s(r.DivisiID),
		namaDivisi: s(r.NamaDivisi),
		prinsipalId: s(r.PrinsipalID),
		namaPrinsipal: s(r.NamaPrinsipal),
		gudangId: s(r.GudangID),
		namaGudang: s(r.NamaGudang),
		keterangan: s(r.Keterangan),
		totalItem: n(r.TotalItem),
		totalOpname: n(r.TotalOpname),
		totalFisik: n(r.TotalFisik),
		totalSelisih: n(r.TotalSelisih)
	};
}

/** grid1 of the stage's header controller (old order StokOpnameID1 desc). */
export async function listStokOpname(
	memberId: number,
	user: string,
	stage: SoStage,
	tab: SoTab,
	params: PaginationParams
): Promise<PaginatedResult<StokOpname> & { totals: SoTotals }> {
	const filter = buildFilterSql(params.filters, COLUMN_MAP);
	const clauses = [...filter.clauses];
	const bound: Record<string, unknown> = { memberId, user, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		clauses.push(`(${SEARCH.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map: COLUMN_MAP, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.StokOpnameID1 DESC'] });
	const sum = (
		await queryWith<Record<string, unknown>>(
			`SELECT COUNT(*) AS n, SUM(ISNULL(t.TotalItem, 0)) AS i, SUM(ISNULL(t.TotalOpname, 0)) AS o, SUM(ISNULL(t.TotalFisik, 0)) AS f,
			        SUM(ISNULL(t.TotalSelisih, 0)) AS d ${from(stage, tab)}${where}`,
			bound
		)
	)[0];
	const total = n(sum?.n);
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 10));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${SELECT} ${from(stage, tab)}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map(mapRow),
		total,
		page,
		pageSize,
		totalPages,
		totals: { totalItem: n(sum?.i), totalOpname: n(sum?.o), totalFisik: n(sum?.f), totalSelisih: n(sum?.d) }
	};
}

export async function getStokOpname(memberId: number, user: string, stage: SoStage, tab: SoTab, id: number): Promise<StokOpname | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${SELECT} ${from(stage, tab)} AND a.StokOpnameID1 = @id`, { memberId, user, id });
	return rows[0] ? mapRow(rows[0]) : undefined;
}

/** tOpname12 / 22 / 32 grid1 (old order StokID asc). */
export async function listSoLines(memberId: number, user: string, id: number): Promise<SoLine[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT x.StokOpnameID2, x.StokID, p.NamaProduk, x.SatBesar, x.SatKecil, x.IsiBesar, x.HrgBesar, x.HrgKecil,
		        x.QtyStokOpname, x.QtyStokFisik, x.QtyStokSelisih
		 FROM dbo.tStokOpname2 x
		 INNER JOIN dbo.tStokOpname1 a ON a.StokOpnameID1 = x.StokOpnameID1
		 LEFT JOIN dbo.mProduk p ON p.MemberID = x.MemberID AND p.IDProduk = x.IDProduk
		 WHERE ${OWN} AND x.StokOpnameID1 = @id
		 ORDER BY x.StokID, x.StokOpnameID2`,
		{ memberId, user, id }
	);
	return rows.map((r) => ({
		id: String(r.StokOpnameID2),
		produkId: s(r.StokID),
		namaProduk: s(r.NamaProduk),
		satBesar: s(r.SatBesar),
		satKecil: s(r.SatKecil),
		isiBesar: n(r.IsiBesar),
		hrgBesar: n(r.HrgBesar),
		hrgKecil: n(r.HrgKecil),
		qtyOpname: n(r.QtyStokOpname),
		qtyFisik: n(r.QtyStokFisik),
		qtySelisih: n(r.QtyStokSelisih)
	}));
}

export async function getSoLookups(memberId: number): Promise<SoLookups> {
	const [divisi, prinsipal, gudang] = await Promise.all([
		queryWith<Record<string, unknown>>(`SELECT DivisiID, NamaDivisi FROM dbo.mDivisi WHERE MemberID = @memberId ORDER BY DivisiID`, { memberId }),
		queryWith<Record<string, unknown>>(`SELECT PrinsipalID, NamaPrinsipal FROM dbo.mPrinsipal WHERE MemberID = @memberId ORDER BY PrinsipalID`, { memberId }),
		queryWith<Record<string, unknown>>(
			`SELECT GudangID, NamaGudang FROM dbo.mGudang WHERE MemberID = @memberId AND StatusAktif = 1 AND TipeGudang LIKE '%-BJ' ORDER BY GudangID`,
			{ memberId }
		)
	]);
	return {
		divisi: divisi.map((r) => ({ value: s(r.DivisiID), label: `${s(r.DivisiID)} -> ${s(r.NamaDivisi)}` })),
		prinsipal: prinsipal.map((r) => ({ value: s(r.PrinsipalID), label: `${s(r.PrinsipalID)} — ${s(r.NamaPrinsipal)}` })),
		gudang: gudang.map((r) => ({ value: s(r.GudangID), label: `${s(r.GudangID)} — ${s(r.NamaGudang)}` }))
	};
}

/* --------------------------------------------------------------------------------------------- */
/* Form (Generate, StatusProses 0)                                                               */
/* --------------------------------------------------------------------------------------------- */

export interface SoForm {
	tgl: string;
	divisiId: string;
	prinsipalId: string;
	gudangId: string;
	orderReff: string;
	keterangan: string;
}

/** createForm1 with the New / Insert rules: a '-' document of the member, created by the user. */
export async function insertStokOpname(memberId: number, user: string, f: SoForm): Promise<string> {
	const rows = await queryWith<{ id: number }>(
		`DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.tStokOpname1 (OrderID, Tgl, OrderReff, MemberID, DivisiID, GudangID, PrinsipalID, Keterangan, StatusProses,
		                               UserCreate, DateCreate, UserEdit, DateEdit)
		 OUTPUT INSERTED.StokOpnameID1 INTO @out
		 VALUES ('-', @tgl, @orderReff, @memberId, @divisiId, @gudangId, @prinsipalId, @keterangan, 0, @user, GETDATE(), @user, GETDATE());
		 SELECT id FROM @out;`,
		{ memberId, user, ...f }
	);
	return String(rows[0].id);
}

/**
 * The old Edit used createForm1 itself. Divisi, prinsipal and warehouse decide the generated
 * lines, so once lines exist only the date, Reff and Keterangan change ("Delete All Data Detail"
 * frees the rest again).
 */
export async function updateStokOpname(memberId: number, user: string, id: number, f: SoForm): Promise<'ok' | 'gone' | 'locked'> {
	const rows = await queryWith<{ r: string }>(
		`DECLARE @lines int = (SELECT COUNT(*) FROM dbo.tStokOpname2 WHERE StokOpnameID1 = @id);
		 IF NOT EXISTS (SELECT 1 FROM dbo.tStokOpname1 a WHERE a.StokOpnameID1 = @id AND ${OWN} AND a.StatusProses = 0)
		     SELECT 'gone' AS r;
		 ELSE IF @lines > 0 AND EXISTS (SELECT 1 FROM dbo.tStokOpname1 a WHERE a.StokOpnameID1 = @id
		                                AND (a.DivisiID <> @divisiId OR a.PrinsipalID <> @prinsipalId OR a.GudangID <> @gudangId))
		     SELECT 'locked' AS r;
		 ELSE
		 BEGIN
		     UPDATE a SET Tgl = @tgl, OrderReff = @orderReff, Keterangan = @keterangan, DivisiID = @divisiId, PrinsipalID = @prinsipalId,
		                  GudangID = @gudangId, UserEdit = @user, DateEdit = GETDATE()
		     FROM dbo.tStokOpname1 a WHERE a.StokOpnameID1 = @id AND ${OWN} AND a.StatusProses = 0;
		     SELECT 'ok' AS r;
		 END`,
		{ memberId, user, id, ...f }
	);
	return (rows[0]?.r as 'ok' | 'gone' | 'locked') ?? 'gone';
}

/** Delete a form with its lines (the old grid's Delete left them to the foreign key). */
export async function deleteStokOpname(memberId: number, user: string, id: number): Promise<boolean> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('user', sql.VarChar(50), user).input('id', sql.BigInt, id);
		const head = await req().query(`SELECT 1 AS ok FROM dbo.tStokOpname1 a WITH (UPDLOCK) WHERE a.StokOpnameID1 = @id AND ${OWN} AND a.StatusProses = 0`);
		if (head.recordset.length === 0) return false;
		await req().query(`DELETE FROM dbo.tStokOpname2 WHERE StokOpnameID1 = @id`);
		const r = await req().query(`DELETE FROM dbo.tStokOpname1 WHERE StokOpnameID1 = @id AND MemberID = @memberId AND StatusProses = 0`);
		return (r.rowsAffected[0] ?? 0) > 0;
	});
}

/** tOpname12 "Delete All Data Detail". */
export async function clearSoLines(memberId: number, user: string, id: number): Promise<number | null> {
	const rows = await queryWith<{ n: number | null }>(
		`IF EXISTS (SELECT 1 FROM dbo.tStokOpname1 a WHERE a.StokOpnameID1 = @id AND ${OWN} AND a.StatusProses = 0)
		 BEGIN
		     DELETE FROM dbo.tStokOpname2 WHERE StokOpnameID1 = @id;
		     SELECT @@ROWCOUNT AS n;
		 END
		 ELSE SELECT CAST(NULL AS int) AS n;`,
		{ memberId, user, id }
	);
	return rows[0]?.n ?? null;
}

/* --------------------------------------------------------------------------------------------- */
/* Entry Fisik (StatusProses 1)                                                                  */
/* --------------------------------------------------------------------------------------------- */

/** tOpname22's inline Edit of Qty Stok Fisik, for every changed line at once. */
export async function saveSoFisik(memberId: number, user: string, id: number, entries: { lineId: number; qty: number }[]): Promise<number | null> {
	return runTx(async (tx) => {
		const head = await new sql.Request(tx)
			.input('memberId', sql.Int, memberId)
			.input('user', sql.VarChar(50), user)
			.input('id', sql.BigInt, id)
			.query(`SELECT 1 AS ok FROM dbo.tStokOpname1 a WITH (UPDLOCK) WHERE a.StokOpnameID1 = @id AND ${OWN} AND a.StatusProses = 1`);
		if (head.recordset.length === 0) return null;
		let changed = 0;
		for (const e of entries) {
			const r = await new sql.Request(tx)
				.input('id', sql.BigInt, id)
				.input('lineId', sql.BigInt, e.lineId)
				.input('qty', sql.Decimal(14, 2), e.qty)
				.input('user', sql.VarChar(50), user)
				.query(
					`UPDATE dbo.tStokOpname2 SET QtyStokFisik = @qty, UserEdit = @user, DateEdit = GETDATE()
					 WHERE StokOpnameID1 = @id AND StokOpnameID2 = @lineId`
				);
			if ((r.rowsAffected[0] ?? 0) !== 1) throw new Error(`stok opname ${id}: line ${e.lineId} not found`);
			changed++;
		}
		return changed;
	});
}

/* --------------------------------------------------------------------------------------------- */
/* The old actions (stored procedures)                                                           */
/* --------------------------------------------------------------------------------------------- */

export type SoProcess = 'generateForm' | 'approveForm' | 'approveFisik' | 'stokAkhir' | 'approveAdjustment';

const PROCESS: Record<SoProcess, { sp: string; status: number }> = {
	generateForm: { sp: 'sp_generate_stokopname1', status: 0 },
	approveForm: { sp: 'sp_approved_stokopname1', status: 0 },
	approveFisik: { sp: 'sp_approved_stokopname2', status: 1 },
	stokAkhir: { sp: 'sp_generate_stokakhir_stokopname3', status: 2 },
	approveAdjustment: { sp: 'sp_approved_stokopname3', status: 2 }
};

export const processStage = (p: SoProcess): SoStage => (PROCESS[p].status === 0 ? 'generate' : PROCESS[p].status === 1 ? 'entry' : 'proses');

/**
 * Runs the action's procedure for one of the user's documents at the right status and returns
 * the Pesan it leaves ("… berhasil" / "… Berhasil" on success). On the report pool: the stock
 * functions they call can take longer than an ordinary request's timeout.
 */
export async function runSoProcess(memberId: number, user: string, id: number, p: SoProcess): Promise<{ ok: boolean; pesan: string }> {
	const pool = await getReportPool();
	const res = await new sql.Request(pool)
		.input('memberId', sql.Int, memberId)
		.input('user', sql.VarChar(50), user)
		.input('id', sql.BigInt, id)
		.input('status', sql.Int, PROCESS[p].status)
		.query<{ Found: number; Params: number; Pesan: string | null }>(
			`DECLARE @found int = CASE WHEN EXISTS (SELECT 1 FROM dbo.tStokOpname1 a WHERE a.StokOpnameID1 = @id AND ${OWN} AND a.StatusProses = @status)
			                           THEN 1 ELSE 0 END;
			 UPDATE dbo.aspnet_Users_Parameters SET Pesan = NULL WHERE UserName = @user;
			 DECLARE @params int = @@ROWCOUNT;
			 IF @found = 1 AND @params = 1 EXEC dbo.${PROCESS[p].sp} @user, @id;
			 SELECT @found AS Found, @params AS Params, (SELECT Pesan FROM dbo.aspnet_Users_Parameters WHERE UserName = @user) AS Pesan;`
		);
	const r = res.recordset[0];
	if (!r || Number(r.Found) !== 1) return { ok: false, pesan: 'Dokumen ini tidak diketemukan, periksa kembali' };
	if (Number(r.Params) !== 1) return { ok: false, pesan: 'Parameter user tidak ditemukan. Hubungi Administrator.' };
	const pesan = s(r.Pesan);
	// sp_approved_stokopname1 returns without a message when the member has no Initial.
	if (!pesan) return { ok: false, pesan: p === 'approveForm' ? 'Initial Member belum diisi, nomor dokumen tidak bisa dibuat.' : 'Gagal proses, periksa kembali.' };
	return { ok: /berhasil/i.test(pesan) && !/^gagal/i.test(pesan), pesan };
}
