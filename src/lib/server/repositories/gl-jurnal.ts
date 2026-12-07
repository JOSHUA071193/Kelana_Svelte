import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import {
	GL,
	PEMINDAHBUKUAN,
	toRp,
	type GlAccount,
	type GlCostAccount,
	type GlFlags,
	type GlJurnal,
	type GlKind,
	type GlLine,
	type GlParty,
	type GlSisa,
	type GlTab,
	type GlTotals
} from '$lib/types/gl-jurnal';

/** Jurnal G/L — see $lib/types/gl-jurnal. Every statement is scoped to the member and the journal's TipeDokumen. */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const num = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Fixed per kind, never taken from input. */
const KIND = {
	memorial: { prefix: 'GLM1', approve: '' },
	kasin: { prefix: 'KI', approve: 'sp_approved_kasin' },
	kasout: { prefix: 'KO', approve: 'sp_approved_kasout' },
	bankin: { prefix: 'BI', approve: 'sp_approved_bankin' },
	bankout: { prefix: 'BO', approve: 'sp_approved_bankout' }
} as const;

/** The header's own scope: member, TipeDokumen and (Memorial) JenisTransaksi. */
const scope = (kind: GlKind, alias = 'a') =>
	`${alias}.MemberID = @memberId AND ${alias}.TipeDokumen = '${GL[kind].tipeDokumen}'${kind === 'memorial' ? ` AND ${alias}.JenisTransaksi = 'MEMORIAL'` : ''}`;
const STATUS: Record<GlTab, string> = { draft: 'ISNULL(a.StatusPosted, 0) = 0', history: 'a.StatusPosted = 1' };

const from = (kind: GlKind) => `FROM dbo.GLJurnal1 a
	OUTER APPLY (SELECT SUM(Debet) AS d, SUM(Kredit) AS k, SUM(DebetRp) AS dr, SUM(KreditRp) AS kr, COUNT(*) AS c FROM dbo.GLJurnal2 WHERE JurnalID1 = a.JurnalID1) b
	LEFT JOIN dbo.mAccount c ON c.MemberID = a.MemberID AND c.AccountTipe = 'GL' AND c.AccountNo = a.AccountID
	WHERE ${scope(kind)}`;

/**
 * The old grids' totals: Memorial sums its lines' Debet / Kredit; a Kas / Bank journal adds the
 * header's own side (DebetRp on IN, KreditRp on OUT) to its lines' Rp.
 */
function exprs(kind: GlKind) {
	const dir = GL[kind].dir;
	if (!dir) return { td: 'ISNULL(b.d, 0)', tk: 'ISNULL(b.k, 0)', rp: 'CAST(0 AS decimal(18, 2))', pid: "''", pname: "''" };
	if (dir === 'in') return { td: '(ISNULL(a.DebetRp, 0) + ISNULL(b.dr, 0))', tk: 'ISNULL(b.kr, 0)', rp: 'ISNULL(a.DebetRp, 0)', pid: 'a.CustomerID', pname: 'a.NamaCustomer' };
	return { td: 'ISNULL(b.dr, 0)', tk: '(ISNULL(a.KreditRp, 0) + ISNULL(b.kr, 0))', rp: 'ISNULL(a.KreditRp, 0)', pid: 'a.SupplierID', pname: 'a.NamaSupplier' };
}

const columnMap = (kind: GlKind): SqlColumnMap => {
	const e = exprs(kind);
	return {
		tgl: 'a.Tgl',
		noVoucher: 'a.NoVoucher',
		jenisTransaksi: 'a.JenisTransaksi',
		accountId: 'a.AccountID',
		accountName: 'c.AccountName',
		currId: 'a.CurrID',
		rateRp: 'a.RateRp',
		partyName: e.pname,
		nilai: 'a.Nilai',
		nilaiRp: e.rp,
		keterangan: 'a.Keterangan',
		totalDebet: e.td,
		totalKredit: e.tk,
		totalBalance: `(${e.td} - ${e.tk})`
	};
};

const select = (kind: GlKind) => {
	const e = exprs(kind);
	return `a.JurnalID1 AS ID, a.Tgl, a.NoVoucher, a.JenisTransaksi, a.AccountID, c.AccountName, a.CurrID, a.RateRp, ${e.pid} AS PartyID, ${e.pname} AS PartyName,
	a.AccountIDLawan, a.NamaAccountLawan, a.Nilai, ${e.rp} AS NilaiRp, a.Keterangan, ${e.td} AS TD, ${e.tk} AS TK, ISNULL(b.c, 0) AS LineCount`;
};

const mapJurnal = (r: Record<string, unknown>): GlJurnal => ({
	id: String(r.ID),
	tgl: isoDate(r.Tgl),
	noVoucher: s(r.NoVoucher),
	jenisTransaksi: s(r.JenisTransaksi),
	accountId: s(r.AccountID),
	accountName: s(r.AccountName),
	currId: s(r.CurrID) || 'RP',
	rateRp: n(r.RateRp) || 1,
	partyId: s(r.PartyID),
	partyName: s(r.PartyName),
	lawanId: s(r.AccountIDLawan),
	lawanName: s(r.NamaAccountLawan),
	nilai: n(r.Nilai),
	nilaiRp: n(r.NilaiRp),
	keterangan: s(r.Keterangan),
	totalDebet: n(r.TD),
	totalKredit: n(r.TK),
	totalBalance: n(r.TD) - n(r.TK),
	lineCount: n(r.LineCount)
});

/** grid1 of the draft (StatusPosted 0) and History (1) controllers, newest first as the old sortExpression. */
export async function listGl(memberId: number, kind: GlKind, tab: GlTab, params: PaginationParams): Promise<PaginatedResult<GlJurnal> & { totals: GlTotals }> {
	const map = columnMap(kind);
	const filter = buildFilterSql(params.filters, map);
	const clauses = [STATUS[tab], ...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		const cols = ['a.NoVoucher', 'a.JenisTransaksi', 'a.AccountID', 'c.AccountName', 'a.Keterangan', ...(GL[kind].dir ? [map.partyName, 'a.AccountIDLawan'] : [])];
		clauses.push(`(${cols.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const FROM = from(kind);
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const order = buildOrderBy({ map, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: ['a.JurnalID1 DESC'] });
	const head = (
		await queryWith<Record<string, unknown>>(
			`SELECT COUNT(*) AS n, SUM(${map.nilaiRp}) AS r, SUM(${map.totalDebet}) AS d, SUM(${map.totalKredit}) AS k ${FROM}${where}`,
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
		rows: rows.map(mapJurnal),
		total,
		page,
		pageSize,
		totalPages,
		totals: { nilaiRp: n(head?.r), totalDebet: n(head?.d), totalKredit: n(head?.k), totalBalance: n(head?.d) - n(head?.k) }
	};
}

export async function getGl(memberId: number, kind: GlKind, tab: GlTab, id: number): Promise<GlJurnal | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${select(kind)} ${from(kind)} AND ${STATUS[tab]} AND a.JurnalID1 = @id`, { memberId, id });
	return rows[0] ? mapJurnal(rows[0]) : undefined;
}

/**
 * The *_Detail grids: a journal's lines (call after getGl has checked the member). The old History
 * detail of Memorial filtered StatusPosted = 0 and so always came out empty; here every tab shows
 * the journal's own lines.
 */
export async function listGlLines(memberId: number, kind: GlKind, id: number): Promise<GlLine[]> {
	const docCol = GL[kind].dir === 'out' ? 'APID' : 'ARID';
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT l.JurnalID2, l.LineID, l.AccountID, ac.AccountName, ISNULL(NULLIF(l.TipeAccount, ''), ac.TipeAccount) AS TipeAccount, l.CurrID, l.RateRp,
		        l.Debet, l.DebetRp, l.Kredit, l.KreditRp, l.Keterangan, l.${docCol} AS DocID, l.StatusDokumen, l.NoFaktur, l.NilaiTagihan, l.NilaiPembayaran,
		        l.CC, cc.AccountName AS CCName, l.CF, cf.AccountName AS CFName
		 FROM dbo.GLJurnal2 l
		 INNER JOIN dbo.GLJurnal1 a ON a.JurnalID1 = l.JurnalID1 AND ${scope(kind)}
		 LEFT JOIN dbo.mAccount ac ON ac.MemberID = a.MemberID AND ac.AccountTipe = 'GL' AND ac.AccountNo = l.AccountID
		 LEFT JOIN dbo.mAccount cc ON cc.MemberID = a.MemberID AND cc.AccountTipe = 'CC' AND cc.AccountNo = l.CC
		 LEFT JOIN dbo.mAccount cf ON cf.MemberID = a.MemberID AND cf.AccountTipe = 'CF' AND cf.AccountNo = l.CF
		 WHERE l.JurnalID1 = @id
		 ORDER BY l.LineID, l.JurnalID2`,
		{ memberId, id }
	);
	return rows.map((r) => ({
		id: String(r.JurnalID2),
		lineNo: n(r.LineID),
		accountId: s(r.AccountID),
		accountName: s(r.AccountName),
		tipeAccount: s(r.TipeAccount),
		currId: s(r.CurrID) || 'RP',
		rateRp: n(r.RateRp) || 1,
		debet: n(r.Debet),
		debetRp: n(r.DebetRp),
		kredit: n(r.Kredit),
		kreditRp: n(r.KreditRp),
		keterangan: s(r.Keterangan),
		docId: n(r.DocID) > 0 ? String(r.DocID) : '',
		statusDokumen: s(r.StatusDokumen),
		noFaktur: s(r.NoFaktur),
		nilaiTagihan: n(r.NilaiTagihan),
		nilaiPembayaran: n(r.NilaiPembayaran),
		cc: s(r.CC) === '-' ? '' : s(r.CC),
		ccName: s(r.CCName),
		cf: s(r.CF) === '-' ? '' : s(r.CF),
		cfName: s(r.CFName)
	}));
}

/* ---- Lookups -------------------------------------------------------------------------------- */

const GL_QUERY = `SELECT AccountNo, AccountName, TipeAccount, CurrID FROM dbo.mAccount
	WHERE MemberID = @memberId AND AccountTipe = 'GL' AND TipePosted = 1 AND StatusAktif = 1`;
const mapAccount = (r: Record<string, unknown>): GlAccount => ({
	accountNo: s(r.AccountNo),
	accountName: s(r.AccountName),
	tipeAccount: s(r.TipeAccount),
	currId: s(r.CurrID) || 'RP'
});

/**
 * dropdown_GL_Perkiraan (sp_retrieve_daftar_perkiraan); Memorial's lookup was limited to RP
 * accounts (contextFields CurrID = 'RP').
 */
export async function listGlAccounts(memberId: number, kind: GlKind): Promise<GlAccount[]> {
	const rp = kind === 'memorial' ? ` AND ISNULL(CurrID, 'RP') = 'RP'` : '';
	return (await queryWith<Record<string, unknown>>(`${GL_QUERY}${rp} ORDER BY AccountNo`, { memberId })).map(mapAccount);
}

/** dropdown_KAS_Perkiraan / dropdown_BANK_Perkiraan (sp_retrieve_daftar_kas / _bank). */
export async function listKasBankAccounts(memberId: number, kind: GlKind): Promise<GlAccount[]> {
	const type = GL[kind].accountType;
	if (!type) return [];
	return (await queryWith<Record<string, unknown>>(`${GL_QUERY} AND TipeAccount = @type ORDER BY AccountNo`, { memberId, type })).map(mapAccount);
}

/** dropdown_kasbank (view_kasbank) for the lawan of a Pemindahbukuan, in the header's currency. */
export async function listLawan(memberId: number, currId: string): Promise<GlAccount[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT AccountNo, AccountName, '' AS TipeAccount, CurrID FROM dbo.view_kasbank WHERE MemberID = @memberId AND ISNULL(CurrID, 'RP') = @currId ORDER BY AccountNo`,
		{ memberId, currId }
	);
	return rows.map(mapAccount);
}

/**
 * dropdown_AR_Customer (sp_retrieve_daftar_customer: active AR accounts) / dropdown_AP_Supplier.
 * sp_retrieve_daftar_supplier first copied every mSupplier missing from mAccount into it; the
 * lookup here lists those suppliers too without writing anything.
 */
export async function listGlParties(memberId: number, kind: GlKind): Promise<GlParty[]> {
	const dir = GL[kind].dir;
	if (!dir) return [];
	const rows =
		dir === 'in'
			? await queryWith<Record<string, unknown>>(
					`SELECT AccountNo AS ID, AccountName AS Name, Address, City FROM dbo.mAccount WHERE MemberID = @memberId AND AccountTipe = 'AR' AND StatusAktif = 1 ORDER BY AccountNo`,
					{ memberId }
				)
			: await queryWith<Record<string, unknown>>(
					`SELECT ID, Name, Address, City FROM (
					   SELECT AccountNo AS ID, AccountName AS Name, Address, City FROM dbo.mAccount WHERE MemberID = @memberId AND AccountTipe = 'AP' AND StatusAktif = 1
					   UNION ALL
					   SELECT s.SupplierID, s.NamaSupplier, s.Alamat1, s.Kota FROM dbo.mSupplier s
					   WHERE s.MemberID = @memberId AND NOT EXISTS (SELECT 1 FROM dbo.mAccount m WHERE m.MemberID = @memberId AND m.AccountTipe = 'AP' AND m.AccountNo = s.SupplierID)
					 ) x ORDER BY ID`,
					{ memberId }
				);
	return rows.map((r) => ({ partyId: s(r.ID), partyName: s(r.Name), address: [s(r.Address), s(r.City)].filter(Boolean).join(', ') }));
}

/** dropdown_CC / dropdown_CF (sp_retrieve_daftar_cc / _cf). */
export async function listCostAccounts(memberId: number, type: 'CC' | 'CF'): Promise<GlCostAccount[]> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT AccountNo, AccountName FROM dbo.mAccount WHERE MemberID = @memberId AND AccountTipe = @type AND StatusAktif = 1 ORDER BY AccountNo`,
		{ memberId, type }
	);
	return rows.map((r) => ({ accountNo: s(r.AccountNo), accountName: s(r.AccountName) }));
}

/** uf_ambil_FlagCC / uf_ambil_FlagCF: whether the member has any CC / CF account at all. */
export async function getGlFlags(memberId: number): Promise<GlFlags> {
	const r = (await queryWith<{ cc: number; cf: number }>(`SELECT dbo.uf_ambil_FlagCC(@memberId) AS cc, dbo.uf_ambil_FlagCF(@memberId) AS cf`, { memberId }))[0];
	return { flagCC: n(r?.cc) > 0, flagCF: n(r?.cf) > 0 };
}

/**
 * sp_retrive_sisa_ar / _ap: an invoice's open amount = TotalNetto less what Pembayaran
 * (tARBayar2 / tAPBayar2) and earlier journal lines settled. The old procedures were fixed to
 * member 1 and listed draft invoices too; here only the member's approved ones (StatusProses 1),
 * and `exceptLine` leaves out the line being edited.
 */
function sisaQuery(kind: GlKind) {
	const ar = GL[kind].dir === 'in';
	const t = ar
		? { trans: 'tAR_TRANS', id: 'ARID', party: 'CustomerID', bayar: 'tARBayar2', nilai: 'NilaiPembayaranAR', tipe: "CASE WHEN a.TipeTrans = '02' THEN 'SALES' ELSE 'OTHERS' END", only: '' }
		: { trans: 'tAP_TRANS', id: 'APID', party: 'SupplierID', bayar: 'tAPBayar2', nilai: 'NilaiPembayaranAP', tipe: "'PURCHASE'", only: " AND a.TipeTrans = '01'" };
	return `SELECT a.${t.id} AS DocID, a.BuktiID, ${t.tipe} AS TipeDokumen, a.Keterangan, a.CurrID, a.CurrRate,
	        ISNULL(a.TotalNetto, 0) - ISNULL(b.p, 0) - ISNULL(c.p, 0) AS Sisa
	 FROM dbo.${t.trans} a
	 OUTER APPLY (SELECT SUM(${t.nilai}) AS p FROM dbo.${t.bayar} WHERE ${t.id} = a.${t.id}) b
	 OUTER APPLY (SELECT SUM(NilaiPembayaran) AS p FROM dbo.GLJurnal2 WHERE ${t.id} = a.${t.id} AND JurnalID2 <> @exceptLine) c
	 WHERE a.MemberID = @memberId AND a.StatusProses = 1${t.only} AND a.${t.party} = @partyId`;
}

/** The draft journal's open invoices (its customer / supplier). */
export async function listGlSisa(memberId: number, kind: GlKind, id: number): Promise<GlSisa[] | undefined> {
	const head = await getGl(memberId, kind, 'draft', id);
	if (!head || !GL[kind].dir) return undefined;
	const rows = await queryWith<Record<string, unknown>>(`SELECT * FROM (${sisaQuery(kind)}) x WHERE Sisa <> 0 ORDER BY DocID`, {
		memberId,
		partyId: head.partyId,
		exceptLine: 0
	});
	return rows.map((r) => ({ docId: String(r.DocID), noBukti: s(r.BuktiID), tipeDokumen: s(r.TipeDokumen), keterangan: s(r.Keterangan), sisa: num(n(r.Sisa)) }));
}

/** The New rule: the first active KAS / BANK account (MIN(AccountNo)) with its name and currency. */
export async function defaultKasBank(memberId: number, kind: GlKind): Promise<GlAccount | null> {
	return (await listKasBankAccounts(memberId, kind))[0] ?? null;
}

/* ---- Header writes -------------------------------------------------------------------------- */

export interface GlValues {
	tgl: string;
	keterangan: string;
	/** Kas / Bank only. */
	nilai: number;
	rateRp: number;
	lawanId: string;
}

export interface GlNew {
	jenisTransaksi: string;
	accountId: string;
	partyId: string;
}

/** A Kas / Bank header resolved against the master lists, or the old rules' message. */
type Resolved = { currId: string; partyName: string; lawanName: string; rateRp: number };

/**
 * The Insert / Update rules of a Kas / Bank header: the party is needed on Piutang / Hutang
 * ("Jangan lupa masukkan kode …"), the lawan on a Pemindahbukuan (a kas / bank account in the
 * same currency, not the journal's own), and Bank needs a rate above 1 for a foreign currency.
 */
async function resolveHeader(memberId: number, kind: GlKind, jenis: string, accountId: string, currId: string, partyId: string, v: GlValues): Promise<Resolved | string> {
	const meta = GL[kind];
	let partyName = '';
	if (jenis === meta.settleJenis) {
		const party = partyId ? (await listGlParties(memberId, kind)).find((p) => p.partyId === partyId) : undefined;
		if (!party) return `Jangan lupa masukkan kode ${meta.party} ID`;
		partyName = party.partyName;
	}
	let lawanName = '-';
	if (jenis === PEMINDAHBUKUAN) {
		const lawan = v.lawanId ? (await listLawan(memberId, currId)).find((a) => a.accountNo === v.lawanId) : undefined;
		if (!lawan) return 'Account ID Lawan wajib dipilih dari daftar kas/bank.';
		if (lawan.accountNo === accountId) return 'Account ID Lawan tidak boleh sama dengan account jurnal ini.';
		lawanName = lawan.accountName;
	}
	const rateRp = currId === 'RP' ? 1 : v.rateRp;
	if (meta.accountType === 'BANK' && currId !== 'RP' && rateRp <= 1) return 'Jangan lupa masukkan Currency Rate Rp.';
	if (rateRp <= 0) return 'Rate Rp. harus lebih dari 0.';
	return { currId, partyName, lawanName, rateRp };
}

/** The header's own side: Debet = Nilai on IN, Kredit = Nilai on OUT, each × rate in Rp. */
function sides(kind: GlKind, nilai: number, currId: string, rate: number) {
	const rp = toRp(currId, nilai, rate);
	return GL[kind].dir === 'in' ? { debet: nilai, kredit: 0, debetRp: rp, kreditRp: 0 } : { debet: 0, kredit: nilai, debetRp: 0, kreditRp: rp };
}

/**
 * The voucher number of the old Insert rules: Initial (4) / GLM1 (Memorial) or KI / KO / BI / BO
 * + the kas / bank account's City (its series, '0000' without one) / yyMM / the next 4 digits
 * among the member's vouchers with that prefix. Runs inside the insert's transaction.
 */
const NUMBER_SQL = (kind: GlKind) => `
	DECLARE @d date = @tgl;
	DECLARE @initial varchar(4) = LEFT(ISNULL((SELECT InitialMember FROM dbo.mMember WHERE MemberID = @memberId), '0000') + '0000', 4);
	DECLARE @periode varchar(25) = @initial + '/${KIND[kind].prefix}' + ${
		kind === 'memorial'
			? "''"
			: "LEFT(ISNULL((SELECT TOP 1 City FROM dbo.mAccount WHERE MemberID = @memberId AND AccountTipe = 'GL' AND AccountNo = @accountId), '0000'), 4)"
	} + '/' + FORMAT(@d, 'yyMM') + '/';
	DECLARE @max varchar(25) = (SELECT MAX(NoVoucher) FROM dbo.GLJurnal1 WITH (UPDLOCK, HOLDLOCK) WHERE MemberID = @memberId AND LEFT(NoVoucher, LEN(@periode)) = @periode);
	DECLARE @no varchar(25) = @periode + RIGHT(FORMAT(CONVERT(int, RIGHT(ISNULL(@max, @periode + '0000'), 4)) + 10001, '00000'), 4);`;

/** New / Insert of a journal (StatusPosted 0, TipeTransaksi BLUD); returns the id or the rules' message. */
export async function insertGl(memberId: number, kind: GlKind, h: GlNew, v: GlValues, actor: string): Promise<{ id: string } | { error: string }> {
	const meta = GL[kind];
	let row: Record<string, unknown>;
	if (!meta.dir) {
		row = {
			jenis: 'MEMORIAL',
			accountId: null,
			nilai: 0,
			currId: 'RP',
			rateRp: 1,
			debet: 0,
			kredit: 0,
			debetRp: 0,
			kreditRp: 0,
			customerId: null,
			namaCustomer: null,
			supplierId: null,
			namaSupplier: null,
			lawanId: null,
			lawanName: null
		};
	} else {
		if (!meta.jenisOptions.includes(h.jenisTransaksi)) return { error: 'Jenis Transaksi wajib dipilih.' };
		const account = (await listKasBankAccounts(memberId, kind)).find((a) => a.accountNo === h.accountId);
		if (!account) return { error: `${meta.accountLabel} wajib dipilih.` };
		const r = await resolveHeader(memberId, kind, h.jenisTransaksi, account.accountNo, account.currId, h.partyId, v);
		if (typeof r === 'string') return { error: r };
		const party = h.jenisTransaksi === meta.settleJenis ? { id: h.partyId, name: r.partyName } : { id: '', name: '' };
		row = {
			jenis: h.jenisTransaksi,
			accountId: account.accountNo,
			nilai: v.nilai,
			currId: r.currId,
			rateRp: r.rateRp,
			...sides(kind, v.nilai, r.currId, r.rateRp),
			customerId: meta.dir === 'in' ? party.id : null,
			namaCustomer: meta.dir === 'in' ? party.name : null,
			supplierId: meta.dir === 'out' ? party.id : null,
			namaSupplier: meta.dir === 'out' ? party.name : null,
			lawanId: h.jenisTransaksi === PEMINDAHBUKUAN ? v.lawanId : '-',
			lawanName: r.lawanName
		};
	}
	const rows = await queryWith<{ id: number }>(
		`SET XACT_ABORT ON;
		 BEGIN TRAN;
		 ${NUMBER_SQL(kind)}
		 DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.GLJurnal1 (MemberID, Tgl, NoVoucher, TipeDokumen, JenisTransaksi, AccountID, TipeTransaksi, Nilai, Keterangan, SupplierID, CustomerID,
		                            NamaSupplier, NamaCustomer, StatusPosted, Debet, Kredit, AccountIDLawan, NamaAccountLawan, BuktiID1_FakturBeli, BuktiID1_FakturJual,
		                            CreatedUser, CreatedDate, CurrID, RateRp, DebetRp, KreditRp)
		 OUTPUT INSERTED.JurnalID1 INTO @out
		 VALUES (@memberId, @d, @no, '${meta.tipeDokumen}', @jenis, @accountId, 'BLUD', @nilai, @keterangan, @supplierId, @customerId,
		         @namaSupplier, @namaCustomer, 0, @debet, @kredit, @lawanId, @lawanName, 0, 0,
		         @actor, GETDATE(), @currId, @rateRp, @debetRp, @kreditRp);
		 COMMIT;
		 SELECT id FROM @out;`,
		{ memberId, tgl: v.tgl, keterangan: v.keterangan, actor, ...row }
	);
	return { id: String(rows[0].id) };
}

/**
 * Edit / Update of a draft. Jenis Transaksi, the kas / bank account and the party are static on
 * the old edit form; Tanggal, Nilai, Rate, the lawan and Keterangan change. The voucher keeps its
 * number, as before.
 */
export async function updateGl(memberId: number, kind: GlKind, id: number, v: GlValues, actor: string): Promise<'ok' | 'gone' | { error: string }> {
	const cur = await getGl(memberId, kind, 'draft', id);
	if (!cur) return 'gone';
	let set: Record<string, unknown> = {};
	let cols = '';
	if (GL[kind].dir) {
		const r = await resolveHeader(memberId, kind, cur.jenisTransaksi, cur.accountId, cur.currId, cur.partyId, v);
		if (typeof r === 'string') return { error: r };
		set = {
			nilai: v.nilai,
			rateRp: r.rateRp,
			...sides(kind, v.nilai, r.currId, r.rateRp),
			lawanId: cur.jenisTransaksi === PEMINDAHBUKUAN ? v.lawanId : '-',
			lawanName: r.lawanName
		};
		cols = `, Nilai = @nilai, RateRp = @rateRp, Debet = @debet, Kredit = @kredit, DebetRp = @debetRp, KreditRp = @kreditRp,
		        AccountIDLawan = @lawanId, NamaAccountLawan = @lawanName`;
	}
	const rows = await queryWith<{ affected: number }>(
		`UPDATE a SET Tgl = @tgl, Keterangan = @keterangan${cols}, UpdatedUser = @actor, UpdatedDate = GETDATE()
		 FROM dbo.GLJurnal1 a WHERE ${scope(kind)} AND a.JurnalID1 = @id AND ISNULL(a.StatusPosted, 0) = 0;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, id, tgl: v.tgl, keterangan: v.keterangan, actor, ...set }
	);
	return n(rows[0]?.affected) > 0 ? 'ok' : 'gone';
}

/** Delete of a draft: the old grid deleted only the header, which GLJurnal2's foreign key refuses once there are lines. */
export async function deleteGl(memberId: number, kind: GlKind, id: number): Promise<boolean> {
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('id', sql.BigInt, id);
		const own = await req().query(`SELECT 1 AS x FROM dbo.GLJurnal1 a WITH (UPDLOCK) WHERE ${scope(kind)} AND a.JurnalID1 = @id AND ISNULL(a.StatusPosted, 0) = 0`);
		if (own.recordset.length === 0) return false;
		await req().query(`DELETE FROM dbo.GLJurnal2 WHERE JurnalID1 = @id; DELETE FROM dbo.GLJurnal1 WHERE JurnalID1 = @id;`);
		return true;
	});
}

/* ---- Line writes ---------------------------------------------------------------------------- */

export interface GlLineInput {
	accountId: string;
	debet: number;
	kredit: number;
	rateRp: number;
	keterangan: string;
	cc: string;
	cf: string;
	/** The settled invoice (Piutang / Hutang lines). */
	docId: number;
	nilaiPembayaran: number;
}

/**
 * New / Edit of a line (the *_Detail Insert / Update rules). LineID is the next one (Kas / Bank
 * start at 2: line 1 is the header's own side). On a "2. PENERIMAAN PIUTANG" journal a PIUTANG
 * DAGANG line settles one of the customer's invoices: Nilai Penyelesaian goes to Kredit (or Debet
 * when negative); "2. PEMBAYARAN HUTANG" with HUTANG DAGANG is the mirror, in the invoice's
 * currency and rate. Every other line needs a Debet or a Kredit.
 *
 * The old Pengeluaran rule put a negative Nilai Penyelesaian in DebetRp while Kredit held it;
 * here DebetRp / KreditRp always follow Debet / Kredit.
 */
export async function saveGlLine(
	memberId: number,
	kind: GlKind,
	id: number,
	lineId: number | null,
	input: GlLineInput,
	actor: string
): Promise<'ok' | 'gone' | { error: string }> {
	const meta = GL[kind];
	const flags = await getGlFlags(memberId);
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('id', sql.BigInt, id);
		const head = (
			await req().query(
				`SELECT a.JenisTransaksi, a.CustomerID, a.SupplierID, a.Keterangan FROM dbo.GLJurnal1 a WITH (UPDLOCK)
				 WHERE ${scope(kind)} AND a.JurnalID1 = @id AND ISNULL(a.StatusPosted, 0) = 0`
			)
		).recordset[0] as Record<string, unknown> | undefined;
		if (!head) return 'gone';
		if (lineId) {
			const own = await req().input('lineId', sql.BigInt, lineId).query(`SELECT 1 AS x FROM dbo.GLJurnal2 WHERE JurnalID1 = @id AND JurnalID2 = @lineId`);
			if (own.recordset.length === 0) return 'gone';
		}
		const rp = kind === 'memorial' ? ` AND ISNULL(CurrID, 'RP') = 'RP'` : '';
		const acc = (await req().input('accountNo', sql.VarChar(25), input.accountId).query(`${GL_QUERY}${rp} AND AccountNo = @accountNo`)).recordset[0] as
			| Record<string, unknown>
			| undefined;
		if (!acc) return { error: 'Account# wajib dipilih dari daftar perkiraan.' };
		const tipeAccount = s(acc.TipeAccount);
		const partyId = s(meta.dir === 'out' ? head.SupplierID : head.CustomerID);
		const settle = meta.dir !== null && s(head.JenisTransaksi) === meta.settleJenis && tipeAccount === meta.settleAccount;

		let currId = kind === 'memorial' ? 'RP' : s(acc.CurrID) || 'RP';
		let rate = currId === 'RP' ? 1 : input.rateRp;
		let debet = input.debet;
		let kredit = input.kredit;
		let doc = { id: 0, noFaktur: '', tagihan: 0, bayar: 0, status: '' };
		if (settle) {
			if (!input.docId) return { error: 'Link ID# (faktur) wajib dipilih.' };
			const inv = (
				await req()
					.input('partyId', sql.VarChar(25), partyId)
					.input('exceptLine', sql.BigInt, lineId ?? 0)
					.input('docId', sql.BigInt, input.docId)
					.query(`SELECT * FROM (${sisaQuery(kind)}) x WHERE DocID = @docId`)
			).recordset[0] as Record<string, unknown> | undefined;
			if (!inv) return { error: `Faktur tidak ada di daftar ${meta.party?.toLowerCase()} ini.` };
			if (input.nilaiPembayaran === 0) return { error: 'Nilai Penyelesaian tidak boleh nihil, periksa kembali' };
			if (!s(inv.BuktiID)) return { error: 'No.Faktur tidak boleh nihil, periksa kembali' };
			const v = Math.abs(input.nilaiPembayaran);
			const positive = input.nilaiPembayaran > 0;
			if (meta.dir === 'in') {
				debet = positive ? 0 : v;
				kredit = positive ? v : 0;
			} else {
				debet = positive ? v : 0;
				kredit = positive ? 0 : v;
				currId = s(inv.CurrID) || 'RP';
				rate = currId === 'RP' ? 1 : n(inv.CurrRate);
			}
			doc = { id: input.docId, noFaktur: s(inv.BuktiID), tagihan: n(inv.Sisa), bayar: input.nilaiPembayaran, status: s(inv.TipeDokumen) };
		} else {
			if (debet === 0 && kredit === 0) return { error: 'Debet/Kredit tidak boleh nihil, periksa kembali' };
			if (debet !== 0 && kredit !== 0) return { error: 'Isi Debet atau Kredit saja, tidak keduanya.' };
		}
		if (rate <= 0) return { error: 'Rate Rp. harus lebih dari 0.' };

		let cc = '-';
		let cf = '-';
		if (flags.flagCC && input.cc) {
			const ok = (await listCostAccounts(memberId, 'CC')).some((a) => a.accountNo === input.cc);
			if (!ok) return { error: 'Cost Center wajib dipilih dari daftar.' };
			cc = input.cc;
		}
		if (flags.flagCF && input.cf) {
			const ok = (await listCostAccounts(memberId, 'CF')).some((a) => a.accountNo === input.cf);
			if (!ok) return { error: 'Cash Flow wajib dipilih dari daftar.' };
			cf = input.cf;
		}

		const w = req()
			.input('accountId', sql.VarChar(25), s(acc.AccountNo))
			.input('tipeAccount', sql.VarChar(50), tipeAccount)
			.input('debet', sql.Decimal(18, 2), debet)
			.input('kredit', sql.Decimal(18, 2), kredit)
			.input('keterangan', sql.VarChar(250), input.keterangan || s(head.Keterangan))
			.input('arid', sql.BigInt, settle && meta.dir === 'in' ? doc.id : null)
			.input('apid', sql.BigInt, settle && meta.dir === 'out' ? doc.id : null)
			.input('customerId', sql.VarChar(25), meta.dir === 'in' ? partyId : null)
			.input('supplierId', sql.VarChar(25), meta.dir === 'out' ? partyId : null)
			.input('noFaktur', sql.VarChar(25), doc.noFaktur)
			.input('tagihan', sql.Decimal(18, 2), doc.tagihan)
			.input('bayar', sql.Decimal(18, 2), doc.bayar)
			.input('status', sql.VarChar(25), doc.status)
			.input('flagCC', sql.Int, flags.flagCC ? 1 : 0)
			.input('flagCF', sql.Int, flags.flagCF ? 1 : 0)
			.input('cc', sql.VarChar(25), cc)
			.input('cf', sql.VarChar(25), cf)
			.input('currId', sql.VarChar(25), currId)
			.input('rate', sql.Decimal(18, 2), rate)
			.input('debetRp', sql.Decimal(18, 2), toRp(currId, debet, rate))
			.input('kreditRp', sql.Decimal(18, 2), toRp(currId, kredit, rate))
			.input('actor', sql.VarChar(50), actor);
		if (lineId) {
			await w.input('lineId', sql.BigInt, lineId).query(
				`UPDATE dbo.GLJurnal2 SET AccountID = @accountId, TipeAccount = @tipeAccount, Debet = @debet, Kredit = @kredit, Keterangan = @keterangan,
				        ARID = @arid, APID = @apid, CustomerID = @customerId, SupplierID = @supplierId, NoFaktur = @noFaktur, NilaiTagihan = @tagihan,
				        NilaiPembayaran = @bayar, StatusDokumen = @status, FlagCC = @flagCC, FlagCF = @flagCF, CC = @cc, CF = @cf,
				        CurrID = @currId, RateRp = @rate, DebetRp = @debetRp, KreditRp = @kreditRp, UpdatedUser = @actor, UpdatedDate = GETDATE()
				 WHERE JurnalID1 = @id AND JurnalID2 = @lineId`
			);
		} else {
			await w.query(
				`DECLARE @line int = ISNULL((SELECT MAX(LineID) FROM dbo.GLJurnal2 WHERE JurnalID1 = @id), 0) + 1;
				 ${kind === 'memorial' ? '' : 'IF @line = 1 SET @line = 2;'}
				 INSERT INTO dbo.GLJurnal2 (JurnalID1, MemberID, LineID, AccountID, Debet, Kredit, Keterangan, TipeAccount, APID, ARID, SupplierID, CustomerID,
				                            NoFaktur, NilaiTagihan, NilaiPembayaran, StatusDokumen, CreatedUser, CreatedDate, FlagCC, FlagCF, CC, CF,
				                            CurrID, RateRp, DebetRp, KreditRp)
				 VALUES (@id, @memberId, @line, @accountId, @debet, @kredit, @keterangan, @tipeAccount, @apid, @arid, @supplierId, @customerId,
				         @noFaktur, @tagihan, @bayar, @status, @actor, GETDATE(), @flagCC, @flagCF, @cc, @cf,
				         @currId, @rate, @debetRp, @kreditRp);`
			);
		}
		return 'ok';
	});
}

/** The line's Delete, on a draft of this member only. */
export async function deleteGlLine(memberId: number, kind: GlKind, id: number, lineId: number): Promise<boolean> {
	const rows = await queryWith<{ affected: number }>(
		`DELETE l FROM dbo.GLJurnal2 l
		 INNER JOIN dbo.GLJurnal1 a ON a.JurnalID1 = l.JurnalID1 AND ${scope(kind)} AND ISNULL(a.StatusPosted, 0) = 0
		 WHERE l.JurnalID1 = @id AND l.JurnalID2 = @lineId;
		 SELECT @@ROWCOUNT AS affected;`,
		{ memberId, id, lineId }
	);
	return n(rows[0]?.affected) > 0;
}

/* ---- Approved ------------------------------------------------------------------------------- */

/**
 * The balance check of the old "Approved" action. Memorial: the lines' Debet = Kredit. Pengeluaran
 * in Rp: the lines' DebetRp = the header's KreditRp + the lines' KreditRp. A Pemindahbukuan is not
 * checked (its other side is posted by the procedure).
 *
 * The old Penerimaan check compared the header's Debet in its own currency with the lines' Debet /
 * Kredit, so a foreign-currency receipt (100 USD against 1.600.000 Rp of income) could never be
 * approved; here it is the mirror of Pengeluaran, in Rp, which is the same for RP journals.
 */
const BALANCE: Record<GlKind, string> = {
	memorial: `(SELECT ISNULL(SUM(Debet), 0) FROM dbo.GLJurnal2 WHERE JurnalID1 = @id) - (SELECT ISNULL(SUM(Kredit), 0) FROM dbo.GLJurnal2 WHERE JurnalID1 = @id)`,
	kasin: `(SELECT ISNULL(SUM(DebetRp), 0) FROM dbo.GLJurnal2 WHERE JurnalID1 = @id) + ISNULL(a.DebetRp, 0) - (SELECT ISNULL(SUM(KreditRp), 0) FROM dbo.GLJurnal2 WHERE JurnalID1 = @id)`,
	bankin: `(SELECT ISNULL(SUM(DebetRp), 0) FROM dbo.GLJurnal2 WHERE JurnalID1 = @id) + ISNULL(a.DebetRp, 0) - (SELECT ISNULL(SUM(KreditRp), 0) FROM dbo.GLJurnal2 WHERE JurnalID1 = @id)`,
	kasout: `(SELECT ISNULL(SUM(DebetRp), 0) FROM dbo.GLJurnal2 WHERE JurnalID1 = @id) - ISNULL(a.KreditRp, 0) - (SELECT ISNULL(SUM(KreditRp), 0) FROM dbo.GLJurnal2 WHERE JurnalID1 = @id)`,
	bankout: `(SELECT ISNULL(SUM(DebetRp), 0) FROM dbo.GLJurnal2 WHERE JurnalID1 = @id) - ISNULL(a.KreditRp, 0) - (SELECT ISNULL(SUM(KreditRp), 0) FROM dbo.GLJurnal2 WHERE JurnalID1 = @id)`
};

/**
 * "Approved" (confirm "Yakin data ini mau di-proses ?"): Memorial is posted by setting StatusPosted;
 * Kas / Bank run sp_approved_kasin / _kasout / _bankin / _bankout through aspnet_Users_Parameters
 * (JurnalID1, then Pesan), which on a Pemindahbukuan adds the ayat-silang line (110109) and the
 * lawan's posted journal.
 */
export async function approveGl(memberId: number, kind: GlKind, id: number, user: string): Promise<{ ok: boolean; pesan: string }> {
	const sp = KIND[kind].approve;
	const rows = await queryWith<{ Found: number; Balance: number; Params: number; Pesan: string | null }>(
		`DECLARE @found int = 0, @balance decimal(18, 2) = 0, @params int = 0, @pesan varchar(250) = NULL;
		 SELECT @found = 1, @balance = CASE WHEN ISNULL(a.JenisTransaksi, '') = '${PEMINDAHBUKUAN}' THEN 0 ELSE ${BALANCE[kind]} END
		 FROM dbo.GLJurnal1 a WHERE ${scope(kind)} AND a.JurnalID1 = @id AND ISNULL(a.StatusPosted, 0) = 0;
		 IF @found = 1 AND @balance = 0
		 BEGIN
		   ${
				sp
					? `UPDATE dbo.aspnet_Users_Parameters SET JurnalID1 = @id, Pesan = NULL WHERE UserName = @user;
		   SET @params = @@ROWCOUNT;
		   IF @params = 1 EXEC dbo.${sp} @user;
		   SET @pesan = (SELECT Pesan FROM dbo.aspnet_Users_Parameters WHERE UserName = @user);`
					: `UPDATE dbo.GLJurnal1 SET StatusPosted = 1, UpdatedUser = @user, UpdatedDate = GETDATE() WHERE JurnalID1 = @id AND ISNULL(StatusPosted, 0) = 0;
		   SET @pesan = CASE WHEN @@ROWCOUNT = 1 THEN 'Proses transaksi berhasil' ELSE NULL END;
		   SET @params = 1;`
			}
		 END
		 SELECT @found AS Found, @balance AS Balance, @params AS Params, @pesan AS Pesan;`,
		{ memberId, id, user }
	);
	const r = rows[0];
	if (!r || n(r.Found) !== 1) return { ok: false, pesan: 'Jurnal tidak ditemukan atau sudah di-approve.' };
	if (n(r.Balance) !== 0) return { ok: false, pesan: 'Jurnal belum balance, periksa kembali' };
	if (n(r.Params) !== 1) return { ok: false, pesan: 'Parameter user tidak ditemukan. Hubungi Administrator.' };
	const pesan = s(r.Pesan);
	if (!pesan) return { ok: false, pesan: 'Gagal proses, periksa kembali.' };
	return { ok: /berhasil/i.test(pesan) && !/gagal/i.test(pesan), pesan };
}
