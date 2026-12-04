import { queryWith } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import { NOTA_KIND, type Nota, type NotaAccount, type NotaKind, type NotaLookups, type NotaParty, type NotaTab, type NotaTotals } from '$lib/types/nota';

/** Nota Debet / Kredit, AR and AP — see $lib/types/nota. Every statement is scoped to the member. */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');

/** Table and column names are fixed here, never taken from input. */
const SIDE = {
	AR: { table: 'tAR_TRANS', id: 'ARID', party: 'CustomerID', master: 'mCustomer', name: 'CustomerName', sp: { ND: 'sp_Approved_ar_notadebet', NK: 'sp_Approved_ar_notakredit' } },
	AP: { table: 'tAP_TRANS', id: 'APID', party: 'SupplierID', master: 'mSupplier', name: 'NamaSupplier', sp: { ND: 'sp_Approved_ap_notadebet', NK: 'sp_Approved_ap_notakredit' } }
} as const;

const side = (kind: NotaKind) => SIDE[NOTA_KIND[kind].side];

/** The old grids show only notas of active customers / suppliers, with the GL account's name. */
const from = (kind: NotaKind) => {
	const t = side(kind);
	return `FROM dbo.${t.table} a
	INNER JOIN dbo.${t.master} b ON b.MemberID = a.MemberID AND b.${t.party} = a.${t.party} AND b.StatusAktif = 1
	LEFT JOIN dbo.mAccount c ON c.MemberID = a.MemberID AND c.AccountTipe = 'GL' AND c.AccountNo = a.AccountID AND c.StatusAktif = 1
	WHERE a.MemberID = @memberId AND a.TipeTrans = '01' AND a.ReffDokumen = @reff`;
};
const STATUS: Record<NotaTab, string> = { draft: 'a.StatusProses = 0', history: 'a.StatusProses = 1' };
const scope = (kind: NotaKind, memberId: number) => ({ memberId, reff: NOTA_KIND[kind].reff });

const columnMap = (kind: NotaKind): SqlColumnMap => ({
	buktiId: 'a.BuktiID',
	tgl: 'a.Tgl',
	tglJthTempo: 'a.TglJthTempo',
	partyId: `a.${side(kind).party}`,
	partyName: `b.${side(kind).name}`,
	orderReff: 'a.OrderReff',
	buktiReff: 'a.BuktiReff',
	ppn: 'a.PPN',
	currId: 'a.CurrID',
	totalKotor: 'a.TotalKotor',
	totalPotongan: 'a.TotalPotongan',
	totalPPN: 'a.TotalPPN',
	totalNetto: 'a.TotalNetto',
	accountId: 'a.AccountID',
	accountName: 'c.AccountName',
	keterangan: 'a.Keterangan'
});
const select = (kind: NotaKind) => {
	const t = side(kind);
	return `a.${t.id} AS ID, a.BuktiID, a.Tgl, a.TglJthTempo, a.${t.party} AS PartyID, b.${t.name} AS PartyName, a.OrderReff, a.BuktiReff, a.PPN, a.CurrID,
	a.TotalKotor, a.TotalPotongan, a.TotalPPN, a.TotalNetto, a.AccountID, c.AccountName, a.Keterangan`;
};

const mapNota = (r: Record<string, unknown>): Nota => ({
	id: String(r.ID),
	buktiId: s(r.BuktiID),
	tgl: isoDate(r.Tgl),
	tglJthTempo: isoDate(r.TglJthTempo),
	partyId: s(r.PartyID),
	partyName: s(r.PartyName),
	orderReff: s(r.OrderReff),
	buktiReff: s(r.BuktiReff),
	ppn: n(r.PPN),
	currId: s(r.CurrID),
	totalKotor: n(r.TotalKotor),
	totalPotongan: n(r.TotalPotongan),
	totalPPN: n(r.TotalPPN),
	totalNetto: n(r.TotalNetto),
	accountId: s(r.AccountID),
	accountName: s(r.AccountName),
	keterangan: s(r.Keterangan)
});

/** grid1 of the draft (old order id asc) / History (id desc) controller. */
export async function listNota(
	memberId: number,
	kind: NotaKind,
	tab: NotaTab,
	params: PaginationParams
): Promise<PaginatedResult<Nota> & { totals: NotaTotals }> {
	const map = columnMap(kind);
	const filter = buildFilterSql(params.filters, map);
	const clauses = [STATUS[tab], ...filter.clauses];
	const bound: Record<string, unknown> = { ...scope(kind, memberId), ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		const cols = ['a.BuktiID', map.partyId, map.partyName, 'a.OrderReff', 'a.BuktiReff', 'a.AccountID', 'c.AccountName', 'a.Keterangan'];
		clauses.push(`(${cols.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const FROM = from(kind);
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const idCol = `a.${side(kind).id}`;
	const order = buildOrderBy({ map, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: [tab === 'draft' ? `${idCol} ASC` : `${idCol} DESC`] });
	const head = (
		await queryWith<Record<string, unknown>>(
			`SELECT COUNT(*) AS n, SUM(ISNULL(a.TotalKotor, 0)) AS k, SUM(ISNULL(a.TotalPotongan, 0)) AS p, SUM(ISNULL(a.TotalPPN, 0)) AS v, SUM(ISNULL(a.TotalNetto, 0)) AS t
			 ${FROM}${where}`,
			bound
		)
	)[0];
	const total = n(head?.n);
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 10));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${select(kind)} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map(mapNota),
		total,
		page,
		pageSize,
		totalPages,
		totals: { totalKotor: n(head?.k), totalPotongan: n(head?.p), totalPPN: n(head?.v), totalNetto: n(head?.t) }
	};
}

export async function getNota(memberId: number, kind: NotaKind, tab: NotaTab, id: number): Promise<Nota | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${select(kind)} ${from(kind)} AND ${STATUS[tab]} AND a.${side(kind).id} = @id`, {
		...scope(kind, memberId),
		id
	});
	return rows[0] ? mapNota(rows[0]) : undefined;
}

/* ---- Lookups -------------------------------------------------------------------------------- */

/** The New defaults: the member's % PPN; the currencies of the Curr. ID# radio list (global). */
export async function getNotaLookups(memberId: number): Promise<NotaLookups> {
	const [member, curr] = await Promise.all([
		queryWith<{ PPN: number | null }>(`SELECT PPN FROM dbo.mMember WHERE MemberID = @memberId`, { memberId }),
		queryWith<{ CurrID: string }>(`SELECT CurrID FROM dbo.mCurrency ORDER BY DefaultCurrency DESC, CurrID`, {})
	]);
	return { ppn: n(member[0]?.PPN), currencies: curr.map((r) => s(r.CurrID)) };
}

/** dropdown_Customer (active customers) / ddw_mSupplier (only active ones, as the grid shows no others). */
export async function listNotaParties(memberId: number, kind: NotaKind): Promise<NotaParty[]> {
	const rows =
		NOTA_KIND[kind].side === 'AR'
			? await queryWith<Record<string, unknown>>(
					`SELECT CustomerID AS ID, CustomerName AS Name, TipeHarga AS Info FROM dbo.mCustomer WHERE MemberID = @memberId AND StatusAktif = 1 ORDER BY CustomerName, CustomerID`,
					{ memberId }
				)
			: await queryWith<Record<string, unknown>>(
					`SELECT a.SupplierID AS ID, a.NamaSupplier AS Name, b.NamaPrinsipal AS Info
					 FROM dbo.mSupplier a LEFT JOIN dbo.mPrinsipal b ON b.MemberID = a.MemberID AND b.PrinsipalID = a.PrinsipalID
					 WHERE a.MemberID = @memberId AND a.StatusAktif = 1 ORDER BY a.SupplierID`,
					{ memberId }
				);
	return rows.map((r) => ({ partyId: s(r.ID), partyName: s(r.Name), info: s(r.Info) }));
}

export async function notaPartyExists(memberId: number, kind: NotaKind, partyId: string): Promise<boolean> {
	const t = side(kind);
	const rows = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.${t.master} WHERE MemberID = @memberId AND ${t.party} = @partyId AND StatusAktif = 1`, {
		memberId,
		partyId
	});
	return n(rows[0]?.n) > 0;
}

const GL_QUERY = `SELECT AccountNo, AccountName, TipeAccount, CurrID FROM dbo.mAccount
	WHERE MemberID = @memberId AND AccountTipe = 'GL' AND TipePosted = 1 AND StatusAktif = 1`;

/** sp_retrieve_daftar_perkiraan. */
export async function listNotaAccounts(memberId: number): Promise<NotaAccount[]> {
	const rows = await queryWith<Record<string, unknown>>(`${GL_QUERY} ORDER BY AccountNo`, { memberId });
	return rows.map((r) => ({ accountNo: s(r.AccountNo), accountName: s(r.AccountName), tipeAccount: s(r.TipeAccount), currId: s(r.CurrID) }));
}

export async function notaAccountExists(memberId: number, accountNo: string): Promise<boolean> {
	return (await queryWith(`${GL_QUERY} AND AccountNo = @accountNo`, { memberId, accountNo })).length > 0;
}

/* ---- Writes --------------------------------------------------------------------------------- */

export interface NotaValues {
	tgl: string;
	tglJthTempo: string;
	orderReff: string;
	buktiReff: string;
	ppn: number;
	totalKotor: number;
	totalPotongan: number;
	accountId: string;
	keterangan: string;
}

/** The Insert / Update rule, in SQL so the rounding is the old one: Kredit negates, PPN = round(…, 0). */
const TOTALS_SQL = `DECLARE @k decimal(18,2) = CASE WHEN @negative = 1 THEN -ABS(@kotor) ELSE @kotor END;
	DECLARE @p decimal(18,2) = CASE WHEN @negative = 1 THEN -ABS(@potongan) ELSE @potongan END;
	DECLARE @v decimal(18,2) = ROUND((@k - @p) * @ppn * 0.01, 0);`;

const writeParams = (kind: NotaKind, memberId: number, v: NotaValues, actor: string) => ({
	...scope(kind, memberId),
	tgl: v.tgl,
	tglJthTempo: v.tglJthTempo,
	orderReff: v.orderReff,
	buktiReff: v.buktiReff,
	ppn: v.ppn,
	kotor: v.totalKotor,
	potongan: v.totalPotongan,
	accountId: v.accountId,
	keterangan: v.keterangan,
	negative: NOTA_KIND[kind].negative ? 1 : 0,
	actor
});

/**
 * New / Insert: BuktiID '-', TipeTrans '01', StatusProses 0. tAR_TRANS has a unique index on
 * BuktiID, so — as in the old app — only one AR draft ('-') can exist at a time; see isDuplicateDraft.
 */
export async function insertNota(memberId: number, kind: NotaKind, partyId: string, currId: string, v: NotaValues, actor: string): Promise<string> {
	const t = side(kind);
	const rows = await queryWith<{ id: number }>(
		`${TOTALS_SQL}
		 DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.${t.table} (MemberID, BuktiID, TipeTrans, Tgl, TglJthTempo, ${t.party}, OrderReff, BuktiReff, PPN, StatusProses, ReffDokumen,
		                             UserCreate, DateCreate, CurrID, TotalKotor, TotalPotongan, TotalPotonganUM, TotalPPN, TotalNetto, AccountID, Keterangan)
		 OUTPUT INSERTED.${t.id} INTO @out
		 VALUES (@memberId, '-', '01', @tgl, @tglJthTempo, @partyId, @orderReff, @buktiReff, @ppn, 0, @reff,
		         @actor, GETDATE(), @currId, @k, @p, 0, @v, @k - @p + @v, @accountId, @keterangan);
		 SELECT id FROM @out;`,
		{ ...writeParams(kind, memberId, v, actor), partyId, currId }
	);
	return String(rows[0].id);
}

/** Edit / Update: the customer / supplier and the currency stay (static on the old edit form). */
export async function updateNota(memberId: number, kind: NotaKind, id: number, v: NotaValues, actor: string): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`${TOTALS_SQL}
		 UPDATE a SET Tgl = @tgl, TglJthTempo = @tglJthTempo, OrderReff = @orderReff, BuktiReff = @buktiReff, PPN = @ppn,
		        TotalKotor = @k, TotalPotongan = @p, TotalPPN = @v, TotalNetto = @k - @p + @v, AccountID = @accountId, Keterangan = @keterangan,
		        UserEdit = @actor, DateEdit = GETDATE()
		 ${from(kind)} AND ${STATUS.draft} AND a.${side(kind).id} = @id;
		 SELECT @@ROWCOUNT AS affected;`,
		{ ...writeParams(kind, memberId, v, actor), id }
	);
	return n(rows[0]?.affected) > 0;
}

export async function deleteNota(memberId: number, kind: NotaKind, id: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(`DELETE a ${from(kind)} AND ${STATUS.draft} AND a.${side(kind).id} = @id; SELECT @@ROWCOUNT AS affected;`, {
		...scope(kind, memberId),
		id
	});
	return n(rows[0]?.affected) > 0;
}

/** The insert hit tAR_TRANS's unique BuktiID index: another '-' draft already exists. */
export const isDuplicateDraft = (err: unknown) => [2601, 2627].includes(Number((err as { number?: unknown })?.number));

/**
 * "Approved Dokumen Nota Debet / Kredit": the old procedure, run only for a draft of this member
 * and kind (the procedure itself takes any id). It numbers the draft <Initial>/yyMM/NTD|NTK/nnnn
 * and returns without a message when the member has no Initial.
 */
export async function approveNota(memberId: number, kind: NotaKind, id: number, user: string): Promise<{ ok: boolean; pesan: string }> {
	const t = side(kind);
	const rows = await queryWith<{ Found: number; Params: number; Pesan: string | null }>(
		`DECLARE @found int = CASE WHEN EXISTS (SELECT 1 ${from(kind)} AND ${STATUS.draft} AND a.${t.id} = @id) THEN 1 ELSE 0 END;
		 UPDATE dbo.aspnet_Users_Parameters SET Pesan = NULL WHERE UserName = @user;
		 DECLARE @params int = @@ROWCOUNT;
		 IF @found = 1 AND @params = 1 EXEC dbo.${t.sp[NOTA_KIND[kind].reff]} @user, @id;
		 SELECT @found AS Found, @params AS Params, (SELECT Pesan FROM dbo.aspnet_Users_Parameters WHERE UserName = @user) AS Pesan;`,
		{ ...scope(kind, memberId), id, user }
	);
	const r = rows[0];
	if (!r || n(r.Found) !== 1) return { ok: false, pesan: 'Dokumen tidak ditemukan atau sudah di-approve.' };
	if (n(r.Params) !== 1) return { ok: false, pesan: 'Parameter user tidak ditemukan. Hubungi Administrator.' };
	const pesan = s(r.Pesan);
	if (!pesan) return { ok: false, pesan: 'Initial Member belum diisi, nomor dokumen tidak bisa dibuat.' };
	return { ok: /berhasil/i.test(pesan) && !/^gagal/i.test(pesan), pesan };
}
