import { queryWith, runTx, sql } from '$lib/server/db';
import { buildFilterSql, buildOrderBy, type SqlColumnMap } from '$lib/server/services/sql-filter';
import type { PaginatedResult, PaginationParams } from '$lib/types';
import {
	BAYAR,
	lineRp,
	TIPE_UM,
	type Bayar,
	type BayarAccount,
	type BayarInvoice,
	type BayarKasBank,
	type BayarLine,
	type BayarParty,
	type BayarSide,
	type BayarTab,
	type BayarTotals
} from '$lib/types/bayar';

/** Pembayaran Piutang / Hutang — see $lib/types/bayar. Every statement is scoped to the member. */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const escapeLike = (v: string) => v.replace(/[\\%_[\]]/g, (ch) => '\\' + ch);
const isoDate = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : '');
const num = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Table and column names are fixed here, never taken from input. */
const SIDE = {
	ar: {
		head: 'tARBayar1',
		hid: 'ARBayar1',
		line: 'tARBayar2',
		lid: 'ARBayar2',
		trans: 'tAR_TRANS',
		doc: 'ARID',
		party: 'CustomerID',
		master: 'mCustomer',
		name: 'CustomerName',
		docRp: 'NilaiPembayaranARRp',
		asli: 'NilaiAsliAR',
		bayar: 'NilaiPembayaranAR',
		approve: 'sp_Approved_Pembayaran_piutang',
		unapprove: 'sp_Approved_Pembayaran_piutang2',
		/** sp_retrieve_ar_4_pembayaran: approved sales invoices; Uang Muka only the down-payment ones. */
		invoice: { tipe: '02', dagang: '', um: ' AND StatusDP = 1' }
	},
	ap: {
		head: 'tAPBayar1',
		hid: 'APBayar1',
		line: 'tAPBayar2',
		lid: 'APBayar2',
		trans: 'tAP_TRANS',
		doc: 'APID',
		party: 'SupplierID',
		master: 'mSupplier',
		name: 'NamaSupplier',
		docRp: 'NilaiPembayaranAPRp',
		asli: 'NilaiAsliAP',
		bayar: 'NilaiPembayaranAP',
		approve: 'sp_Approved_Pembayaran_hutang',
		unapprove: 'sp_Approved_Pembayaran_hutang2',
		/** sp_retrieve_ap_4_pembayaran: approved purchase invoices; Hutang Dagang leaves the down payments out. */
		invoice: { tipe: '01', dagang: " AND StatusDP <> '1'", um: ' AND StatusDP = 1' }
	}
} as const;

const from = (side: BayarSide) => {
	const t = SIDE[side];
	return `FROM dbo.${t.head} a
	INNER JOIN dbo.${t.master} b ON b.MemberID = a.MemberID AND b.${t.party} = a.${t.party}
	INNER JOIN dbo.mAccount c ON c.MemberID = a.MemberID AND c.AccountTipe = 'GL' AND c.AccountNo = a.AccountKasBank
	WHERE a.MemberID = @memberId`;
};
const STATUS: Record<BayarTab, string> = { draft: 'ISNULL(a.StatusProses, 0) = 0', history: 'ISNULL(a.StatusProses, 0) = 1' };

const columnMap = (side: BayarSide): SqlColumnMap => ({
	buktiId: 'a.BuktiID',
	tipeDokumen: 'a.TipeDokumen',
	tgl: 'a.Tgl',
	kasBank: 'a.AccountKasBank',
	kasBankName: 'c.AccountName',
	partyId: `a.${SIDE[side].party}`,
	partyName: `b.${SIDE[side].name}`,
	nilaiPembayaran: 'a.NilaiPembayaranRp',
	nilaiDoc: `a.${SIDE[side].docRp}`,
	nilaiLain: 'a.NilaiPembayaranLainRp',
	nilaiSelisih: 'a.NilaiSelisihKursRp',
	keterangan: 'a.Keterangan'
});
const select = (side: BayarSide) => {
	const t = SIDE[side];
	return `a.${t.hid} AS ID, a.BuktiID, a.TipeDokumen, a.Tgl, a.AccountKasBank, c.AccountName AS KasBankName, a.${t.party} AS PartyID, b.${t.name} AS PartyName,
	a.NilaiPembayaranRp, a.${t.docRp} AS NilaiDoc, a.NilaiPembayaranLainRp, a.NilaiSelisihKursRp, a.Keterangan,
	(SELECT COUNT(*) FROM dbo.${t.line} x WHERE x.${t.hid} = a.${t.hid}) AS LineCount`;
};

const mapBayar = (r: Record<string, unknown>): Bayar => ({
	id: String(r.ID),
	buktiId: s(r.BuktiID),
	tipeDokumen: s(r.TipeDokumen),
	tgl: isoDate(r.Tgl),
	kasBank: s(r.AccountKasBank),
	kasBankName: s(r.KasBankName),
	partyId: s(r.PartyID),
	partyName: s(r.PartyName),
	nilaiPembayaran: n(r.NilaiPembayaranRp),
	nilaiDoc: n(r.NilaiDoc),
	nilaiLain: n(r.NilaiPembayaranLainRp),
	nilaiSelisih: n(r.NilaiSelisihKursRp),
	keterangan: s(r.Keterangan),
	lineCount: n(r.LineCount)
});

/** grid1 of tAR_Bayar1 / tAP_Bayar1 (old order id asc) and their _History (id desc). */
export async function listBayar(
	memberId: number,
	side: BayarSide,
	tab: BayarTab,
	params: PaginationParams
): Promise<PaginatedResult<Bayar> & { totals: BayarTotals }> {
	const map = columnMap(side);
	const filter = buildFilterSql(params.filters, map);
	const clauses = [STATUS[tab], ...filter.clauses];
	const bound: Record<string, unknown> = { memberId, ...filter.params };
	const search = params.search?.trim();
	if (search) {
		bound.search = `%${escapeLike(search)}%`;
		const cols = ['a.BuktiID', 'a.TipeDokumen', 'a.AccountKasBank', 'c.AccountName', map.partyId, map.partyName, 'a.Keterangan'];
		clauses.push(`(${cols.map((c) => `ISNULL(${c}, '') LIKE @search ESCAPE '\\'`).join(' OR ')})`);
	}
	const FROM = from(side);
	const where = clauses.map((c) => ` AND ${c}`).join('');
	const idCol = `a.${SIDE[side].hid}`;
	const order = buildOrderBy({ map, sortBy: params.sortBy, sortDir: params.sortDir, tieBreakers: [tab === 'draft' ? `${idCol} ASC` : `${idCol} DESC`] });
	const head = (
		await queryWith<Record<string, unknown>>(
			`SELECT COUNT(*) AS n, SUM(ISNULL(a.NilaiPembayaranRp, 0)) AS p, SUM(ISNULL(${map.nilaiDoc}, 0)) AS d,
			        SUM(ISNULL(a.NilaiPembayaranLainRp, 0)) AS l, SUM(ISNULL(a.NilaiSelisihKursRp, 0)) AS x
			 ${FROM}${where}`,
			bound
		)
	)[0];
	const total = n(head?.n);
	const pageSize = Math.min(5000, Math.max(1, params.pageSize || 10));
	const totalPages = Math.max(1, Math.ceil(total / pageSize));
	const page = Math.min(Math.max(1, params.page || 1), totalPages);
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT ${select(side)} ${FROM}${where} ORDER BY ${order} OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY`,
		{ ...bound, offset: (page - 1) * pageSize, limit: pageSize }
	);
	return {
		rows: rows.map(mapBayar),
		total,
		page,
		pageSize,
		totalPages,
		totals: { nilaiPembayaran: n(head?.p), nilaiDoc: n(head?.d), nilaiLain: n(head?.l), nilaiSelisih: n(head?.x) }
	};
}

export async function getBayar(memberId: number, side: BayarSide, tab: BayarTab, id: number): Promise<Bayar | undefined> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT ${select(side)} ${from(side)} AND ${STATUS[tab]} AND a.${SIDE[side].hid} = @id`, { memberId, id });
	return rows[0] ? mapBayar(rows[0]) : undefined;
}

/** tAR_Bayar2 / tAP_Bayar2 grid1: the lines of a payment (call after getBayar has checked the member). */
export async function listBayarLines(memberId: number, side: BayarSide, id: number): Promise<BayarLine[]> {
	const t = SIDE[side];
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT a.${t.lid} AS ID, a.JenisDokumen, a.AccountID, d.AccountName, a.${t.doc} AS DocID, c.BuktiID, a.StatusDP, a.CurrID,
		        a.${t.asli} AS NilaiAsli, a.${t.bayar} AS NilaiBayar, a.CurrRate, a.${t.docRp} AS NilaiDocRp, a.NilaiPembayaranLainRp
		 FROM dbo.${t.line} a
		 INNER JOIN dbo.${t.head} h ON h.${t.hid} = a.${t.hid} AND h.MemberID = @memberId
		 LEFT JOIN dbo.${t.trans} c ON c.${t.doc} = a.${t.doc}
		 LEFT JOIN dbo.mAccount d ON d.MemberID = h.MemberID AND d.AccountTipe = 'GL' AND d.AccountNo = a.AccountID
		 WHERE a.${t.hid} = @id
		 ORDER BY a.${t.lid}`,
		{ memberId, id }
	);
	return rows.map((r) => ({
		id: String(r.ID),
		jenisDokumen: s(r.JenisDokumen),
		accountId: s(r.AccountID),
		accountName: s(r.AccountName),
		docId: n(r.DocID) > 0 ? String(r.DocID) : '',
		buktiId: s(r.BuktiID),
		statusDP: s(r.StatusDP),
		currId: s(r.CurrID),
		nilaiAsli: n(r.NilaiAsli),
		nilaiPembayaran: n(r.NilaiBayar),
		currRate: n(r.CurrRate),
		nilaiDocRp: n(r.NilaiDocRp),
		nilaiLainRp: n(r.NilaiPembayaranLainRp)
	}));
}

/* ---- Lookups -------------------------------------------------------------------------------- */

/** view_kasbank: the member's posted GL accounts of type KAS / BANK. */
export async function listKasBank(memberId: number): Promise<BayarKasBank[]> {
	const rows = await queryWith<Record<string, unknown>>(`SELECT AccountNo, AccountName, CurrID FROM dbo.view_kasbank WHERE MemberID = @memberId ORDER BY AccountNo`, {
		memberId
	});
	return rows.map((r) => ({ accountNo: s(r.AccountNo), accountName: s(r.AccountName), currId: s(r.CurrID) }));
}

/** ddw_mCustomer / ddw_mSupplier: all of the member's customers / suppliers, as the old lookups. */
export async function listBayarParties(memberId: number, side: BayarSide): Promise<BayarParty[]> {
	const rows =
		side === 'ar'
			? await queryWith<Record<string, unknown>>(
					`SELECT CustomerID AS ID, CustomerName AS Name, CustomerAddress AS Info FROM dbo.mCustomer WHERE MemberID = @memberId ORDER BY CustomerID`,
					{ memberId }
				)
			: await queryWith<Record<string, unknown>>(
					`SELECT a.SupplierID AS ID, a.NamaSupplier AS Name, b.NamaPrinsipal AS Info
					 FROM dbo.mSupplier a LEFT JOIN dbo.mPrinsipal b ON b.MemberID = a.MemberID AND b.PrinsipalID = a.PrinsipalID
					 WHERE a.MemberID = @memberId ORDER BY a.SupplierID`,
					{ memberId }
				);
	return rows.map((r) => ({ partyId: s(r.ID), partyName: s(r.Name), info: s(r.Info) }));
}

const GL_QUERY = `SELECT AccountNo, AccountName, TipeAccount, CurrID FROM dbo.mAccount
	WHERE MemberID = @memberId AND AccountTipe = 'GL' AND TipePosted = 1 AND StatusAktif = 1`;

/** dropdown_GL_Perkiraan (sp_retrieve_daftar_perkiraan). */
export async function listBayarAccounts(memberId: number): Promise<BayarAccount[]> {
	const rows = await queryWith<Record<string, unknown>>(`${GL_QUERY} ORDER BY AccountNo`, { memberId });
	return rows.map((r) => ({ accountNo: s(r.AccountNo), accountName: s(r.AccountName), tipeAccount: s(r.TipeAccount), currId: s(r.CurrID) }));
}

const invoiceQuery = (side: BayarSide, tipeDokumen: string) => {
	const t = SIDE[side];
	return `SELECT ${t.doc} AS DocID, BuktiID, Tgl, OrderReff, BuktiReff, CurrID, TotalNetto, ISNULL(StatusDP, '${tipeDokumen === TIPE_UM ? '1' : '0'}') AS StatusDP
		FROM dbo.${t.trans}
		WHERE TipeTrans = '${t.invoice.tipe}' AND StatusProses = 1${tipeDokumen === TIPE_UM ? t.invoice.um : t.invoice.dagang}
		  AND MemberID = @memberId AND ${t.party} = @partyId`;
};
const mapInvoice = (r: Record<string, unknown>): BayarInvoice => ({
	docId: String(r.DocID),
	buktiId: s(r.BuktiID),
	tgl: isoDate(r.Tgl),
	orderReff: s(r.OrderReff),
	buktiReff: s(r.BuktiReff),
	currId: s(r.CurrID) || 'RP',
	totalNetto: num(n(r.TotalNetto)),
	statusDP: s(r.StatusDP)
});

/** dropdown_AR_4_Pembayaran / dropdown_AP_4_Pembayaran for a draft payment: its party's invoices. */
export async function listBayarInvoices(memberId: number, side: BayarSide, id: number): Promise<BayarInvoice[] | undefined> {
	const head = await getBayar(memberId, side, 'draft', id);
	if (!head) return undefined;
	const rows = await queryWith<Record<string, unknown>>(`${invoiceQuery(side, head.tipeDokumen)} ORDER BY ${SIDE[side].doc}`, { memberId, partyId: head.partyId });
	return rows.map(mapInvoice);
}

/* ---- Header writes -------------------------------------------------------------------------- */

export interface BayarValues {
	tgl: string;
	nilaiPembayaran: number;
	keterangan: string;
}

/** sp_hitung_ulang_pembayaran_ar / _ap: the header's totals from its lines. */
const recalc = (side: BayarSide) => {
	const t = SIDE[side];
	return `UPDATE h SET ${t.docRp} = ISNULL(x.d, 0), NilaiPembayaranLainRp = ISNULL(x.l, 0),
	        NilaiSelisihKursRp = ISNULL(h.NilaiPembayaranRp, 0) - (ISNULL(x.d, 0) + ISNULL(x.l, 0))
	 FROM dbo.${t.head} h
	 OUTER APPLY (SELECT SUM(${t.docRp}) AS d, SUM(NilaiPembayaranLainRp) AS l FROM dbo.${t.line} WHERE ${t.hid} = h.${t.hid}) x
	 WHERE h.${t.hid} = @id;`;
};

export async function bayarPartyExists(memberId: number, side: BayarSide, partyId: string): Promise<boolean> {
	const t = SIDE[side];
	const rows = await queryWith<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.${t.master} WHERE MemberID = @memberId AND ${t.party} = @partyId`, { memberId, partyId });
	return n(rows[0]?.n) > 0;
}

export async function kasBankExists(memberId: number, accountNo: string): Promise<boolean> {
	return (await queryWith(`SELECT 1 FROM dbo.view_kasbank WHERE MemberID = @memberId AND AccountNo = @accountNo`, { memberId, accountNo })).length > 0;
}

/** New / Insert: BuktiID '-', StatusProses 0; the totals start from no lines (Selisih = Nilai Pembayaran). */
export async function insertBayar(
	memberId: number,
	side: BayarSide,
	h: { tipeDokumen: string; kasBank: string; partyId: string },
	v: BayarValues,
	actor: string
): Promise<string> {
	const t = SIDE[side];
	const rows = await queryWith<{ id: number }>(
		`DECLARE @out TABLE (id bigint);
		 INSERT INTO dbo.${t.head} (MemberID, TipeDokumen, BuktiID, Tgl, AccountKasBank, ${t.party}, NilaiPembayaranRp, ${t.docRp}, NilaiPembayaranLainRp,
		                            NilaiSelisihKursRp, Keterangan, StatusProses, UserCreated, DateCreated)
		 OUTPUT INSERTED.${t.hid} INTO @out
		 VALUES (@memberId, @tipeDokumen, '-', @tgl, @kasBank, @partyId, @nilai, 0, 0, @nilai, @keterangan, 0, @actor, GETDATE());
		 SELECT id FROM @out;`,
		{ memberId, ...h, tgl: v.tgl, nilai: v.nilaiPembayaran, keterangan: v.keterangan, actor }
	);
	return String(rows[0].id);
}

/** Edit / Update: Tipe, kas/bank and the party stay (static on the old edit form). */
export async function updateBayar(memberId: number, side: BayarSide, id: number, v: BayarValues, actor: string): Promise<boolean> {
	const t = SIDE[side];
	const rows = await queryWith<{ affected: number }>(
		`UPDATE dbo.${t.head} SET Tgl = @tgl, NilaiPembayaranRp = @nilai, Keterangan = @keterangan, StatusProses = 0, UserUpdated = @actor, DateUpdated = GETDATE()
		 WHERE MemberID = @memberId AND ${t.hid} = @id AND ISNULL(StatusProses, 0) = 0;
		 DECLARE @affected int = @@ROWCOUNT;
		 IF @affected > 0 ${recalc(side)}
		 SELECT @affected AS affected;`,
		{ memberId, id, tgl: v.tgl, nilai: v.nilaiPembayaran, keterangan: v.keterangan, actor }
	);
	return n(rows[0]?.affected) > 0;
}

/**
 * Delete: the old grid deleted only the header, which the lines' foreign key refuses once there
 * are lines; here the lines go first.
 */
export async function deleteBayar(memberId: number, side: BayarSide, id: number): Promise<boolean> {
	const t = SIDE[side];
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('id', sql.BigInt, id);
		const own = await req().query(`SELECT 1 AS x FROM dbo.${t.head} WITH (UPDLOCK) WHERE MemberID = @memberId AND ${t.hid} = @id AND ISNULL(StatusProses, 0) = 0`);
		if (own.recordset.length === 0) return false;
		await req().query(`DELETE FROM dbo.${t.line} WHERE ${t.hid} = @id; DELETE FROM dbo.${t.head} WHERE ${t.hid} = @id;`);
		return true;
	});
}

/* ---- Line writes ---------------------------------------------------------------------------- */

export type LineInput =
	| { jenis: 'doc'; docId: number; nilaiPembayaran: number; currRate: number }
	| { jenis: 'ACCOUNT'; accountId: string; nilaiLain: number };

export type LineResult = 'ok' | 'gone' | 'invoice' | 'account' | 'rate';

/**
 * New / Edit of a line (tAR_Bayar2 / tAP_Bayar2 Insert|Update), then the header's totals.
 * A PIUTANG / HUTANG line copies the invoice's number, currency, value and Status DP; RP lines
 * have rate 1, other currencies need a rate other than 1. An ACCOUNT line is always RP.
 */
export async function saveBayarLine(memberId: number, side: BayarSide, id: number, lineId: number | null, input: LineInput): Promise<LineResult> {
	const t = SIDE[side];
	return runTx(async (tx) => {
		const req = () => new sql.Request(tx).input('memberId', sql.Int, memberId).input('id', sql.BigInt, id);
		const head = (
			await req().query(
				`SELECT TipeDokumen, ${t.party} AS PartyID FROM dbo.${t.head} WITH (UPDLOCK) WHERE MemberID = @memberId AND ${t.hid} = @id AND ISNULL(StatusProses, 0) = 0`
			)
		).recordset[0] as { TipeDokumen: string | null; PartyID: string | null } | undefined;
		if (!head) return 'gone';
		const cur = lineId
			? ((
					await req()
						.input('lineId', sql.BigInt, lineId)
						.query(`SELECT JenisDokumen, ${t.doc} AS DocID, AccountID, CurrID FROM dbo.${t.line} WHERE ${t.hid} = @id AND ${t.lid} = @lineId`)
				).recordset[0] as { JenisDokumen: string; DocID: number; AccountID: string; CurrID: string } | undefined)
			: undefined;
		if (lineId && !cur) return 'gone';

		let v: { jenis: string; docId: number; accountId: string; statusDP: string; currId: string; asli: number; bayar: number; rate: number; docRp: number; lain: number };
		if (input.jenis === 'doc') {
			// On Edit the line keeps its invoice (static on the old edit form).
			const docId = cur ? n(cur.DocID) : input.docId;
			if (cur && s(cur.JenisDokumen) !== BAYAR[side].jenisDoc) return 'gone';
			const inv = (
				await req()
					.input('partyId', sql.VarChar(25), s(head.PartyID))
					.input('docId', sql.BigInt, docId)
					.query(`${invoiceQuery(side, s(head.TipeDokumen))} AND ${t.doc} = @docId`)
			).recordset[0] as Record<string, unknown> | undefined;
			if (!inv) return 'invoice';
			const currId = s(inv.CurrID) || 'RP';
			const rate = currId === 'RP' ? 1 : input.currRate;
			if (currId !== 'RP' && rate === 1) return 'rate';
			v = {
				jenis: BAYAR[side].jenisDoc,
				docId,
				accountId: '-',
				statusDP: s(inv.StatusDP),
				currId,
				asli: n(inv.TotalNetto),
				bayar: input.nilaiPembayaran,
				rate,
				docRp: lineRp(currId, input.nilaiPembayaran, rate),
				lain: 0
			};
		} else {
			if (cur && s(cur.JenisDokumen) !== 'ACCOUNT') return 'gone';
			const accountId = cur ? s(cur.AccountID) : input.accountId;
			const ok = (await req().input('accountNo', sql.VarChar(25), accountId).query(`${GL_QUERY} AND AccountNo = @accountNo`)).recordset.length > 0;
			if (!ok) return 'account';
			v = { jenis: 'ACCOUNT', docId: 0, accountId, statusDP: '', currId: 'RP', asli: 0, bayar: 0, rate: 1, docRp: 0, lain: input.nilaiLain };
		}
		const w = req()
			.input('jenis', sql.VarChar(25), v.jenis)
			.input('docId', sql.BigInt, v.docId)
			.input('accountId', sql.VarChar(25), v.accountId)
			.input('statusDP', sql.VarChar(1), v.statusDP)
			.input('currId', sql.VarChar(6), v.currId)
			.input('asli', sql.Decimal(18, 2), v.asli)
			.input('bayar', sql.Decimal(18, 2), v.bayar)
			.input('rate', sql.Decimal(18, 2), v.rate)
			.input('docRp', sql.Decimal(18, 2), v.docRp)
			.input('lain', sql.Decimal(18, 2), v.lain);
		if (lineId) {
			await w
				.input('lineId', sql.BigInt, lineId)
				.query(
					`UPDATE dbo.${t.line} SET StatusDP = @statusDP, CurrID = @currId, ${t.asli} = @asli, ${t.bayar} = @bayar, CurrRate = @rate, ${t.docRp} = @docRp,
					        NilaiPembayaranLainRp = @lain
					 WHERE ${t.hid} = @id AND ${t.lid} = @lineId;
					 ${recalc(side)}`
				);
		} else {
			await w.query(
				`INSERT INTO dbo.${t.line} (${t.hid}, JenisDokumen, AccountID, ${t.doc}, StatusDP, CurrID, ${t.asli}, ${t.bayar}, CurrRate, ${t.docRp}, NilaiPembayaranLainRp)
				 VALUES (@id, @jenis, @accountId, @docId, @statusDP, @currId, @asli, @bayar, @rate, @docRp, @lain);
				 ${recalc(side)}`
			);
		}
		return 'ok';
	});
}

/** The line's Delete (then sp_hitung_ulang_pembayaran_*). */
export async function deleteBayarLine(memberId: number, side: BayarSide, id: number, lineId: number): Promise<boolean> {
	const t = SIDE[side];
	const rows = await queryWith<{ affected: number }>(
		`DELETE l FROM dbo.${t.line} l
		 INNER JOIN dbo.${t.head} h ON h.${t.hid} = l.${t.hid} AND h.MemberID = @memberId AND ISNULL(h.StatusProses, 0) = 0
		 WHERE l.${t.hid} = @id AND l.${t.lid} = @lineId;
		 DECLARE @affected int = @@ROWCOUNT;
		 IF @affected > 0 ${recalc(side)}
		 SELECT @affected AS affected;`,
		{ memberId, id, lineId }
	);
	return n(rows[0]?.affected) > 0;
}

/* ---- Approve / Un-Approve ------------------------------------------------------------------- */

type ProcResult = { ok: boolean; pesan: string };

const pesanOf = (r: { Found: number; Params: number; Pesan: string | null } | undefined, empty: string): ProcResult => {
	if (!r || n(r.Found) !== 1) return { ok: false, pesan: 'Dokumen tidak ditemukan, periksa kembali.' };
	if (n(r.Params) !== 1) return { ok: false, pesan: 'Parameter user tidak ditemukan. Hubungi Administrator.' };
	const pesan = s(r.Pesan);
	if (!pesan) return { ok: false, pesan: empty };
	return { ok: /berhasil/i.test(pesan) && !/^gagal/i.test(pesan), pesan };
};

/**
 * "Approved Dokumen Pembayaran Piutang / Hutang": the old procedure (it checks the totals and the
 * member's link accounts, posts the BANKIN / BANKOUT journal and numbers the payment), for a draft
 * of this member only. Without an Initial the procedure would return inside its own open
 * transaction, so that case is refused before it runs.
 */
export async function approveBayar(memberId: number, side: BayarSide, id: number, user: string): Promise<ProcResult> {
	const t = SIDE[side];
	const rows = await queryWith<{ Found: number; Params: number; Pesan: string | null; Initial: string | null }>(
		`DECLARE @found int = CASE WHEN EXISTS (SELECT 1 FROM dbo.${t.head} a WHERE a.MemberID = @memberId AND a.${t.hid} = @id AND ${STATUS.draft}) THEN 1 ELSE 0 END;
		 DECLARE @initial varchar(4) = (SELECT LTRIM(RTRIM(ISNULL(InitialMember, ''))) FROM dbo.mMember WHERE MemberID = @memberId);
		 DECLARE @params int = 0;
		 IF @found = 1 AND ISNULL(@initial, '') <> ''
		 BEGIN
		   UPDATE dbo.aspnet_Users_Parameters SET Pesan = NULL WHERE UserName = @user;
		   SET @params = @@ROWCOUNT;
		   IF @params = 1 EXEC dbo.${t.approve} @user, @id;
		 END
		 SELECT @found AS Found, @params AS Params, @initial AS Initial, (SELECT Pesan FROM dbo.aspnet_Users_Parameters WHERE UserName = @user) AS Pesan;`,
		{ memberId, id, user }
	);
	const r = rows[0];
	if (r && n(r.Found) === 1 && !s(r.Initial)) return { ok: false, pesan: 'Initial Member belum diisi, nomor dokumen tidak bisa dibuat.' };
	return pesanOf(r, 'Gagal proses, periksa kembali.');
}

/**
 * "Un-Approved Dokumen Pembayaran Piutang / Hutang" (Administrators): the old procedure deletes the
 * journal it finds by voucher number and returns the payment to the draft tab. It runs only when
 * that voucher is exactly one journal of this member.
 */
export async function unapproveBayar(memberId: number, side: BayarSide, id: number, user: string): Promise<ProcResult> {
	const t = SIDE[side];
	const rows = await queryWith<{ Found: number; Params: number; Pesan: string | null }>(
		`DECLARE @bukti varchar(25) = (SELECT a.BuktiID FROM dbo.${t.head} a WHERE a.MemberID = @memberId AND a.${t.hid} = @id AND ${STATUS.history});
		 DECLARE @found int = CASE WHEN @bukti IS NOT NULL
		   AND (SELECT COUNT(*) FROM dbo.GLJurnal1 WHERE NoVoucher = @bukti) = 1
		   AND EXISTS (SELECT 1 FROM dbo.GLJurnal1 WHERE NoVoucher = @bukti AND MemberID = @memberId) THEN 1 ELSE 0 END;
		 UPDATE dbo.aspnet_Users_Parameters SET Pesan = NULL WHERE UserName = @user;
		 DECLARE @params int = @@ROWCOUNT;
		 IF @found = 1 AND @params = 1 EXEC dbo.${t.unapprove} @user, @id;
		 SELECT @found AS Found, @params AS Params, (SELECT Pesan FROM dbo.aspnet_Users_Parameters WHERE UserName = @user) AS Pesan;`,
		{ memberId, id, user }
	);
	return pesanOf(rows[0], 'Gagal proses, periksa kembali.');
}
