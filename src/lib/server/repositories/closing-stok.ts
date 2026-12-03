import { getReportPool, queryWith, sql } from '$lib/server/db';

/**
 * Closing Stok Barang (COT Inventory27 → tClosingStok0 / tClosingStok1). The old page showed the
 * user's Periode (aspnet_Users_Parameters) and its one action, "Closing Stok", asked for a month
 * (dialog_periode), saved it as the user's Periode and ran sp_generate_SaldoAwal_Stok, which reads
 * that Periode and MemberID back, rebuilds every month's opening stock (mProduk_AwalGudang) from
 * the earliest one up to the month after the chosen one, recalculates the running balance and
 * moves the user's Periode on a month. The procedure runs its own transaction and leaves its
 * result in Pesan; it is called here exactly as the old action did, on the report pool, whose
 * ten-minute timeout (the old commandTimeout) a closing over many months needs.
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const ym = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 7) : '');

export interface ClosingInfo {
	/** The user's Periode, yyyy-MM ('' when none): the old grid's only column. */
	periode: string;
	/** The last month with an opening stock for the member (yyyy-MM, '' when none). */
	saldoAwalTerakhir: string;
	/** The first such month (the opening balance the closing starts from). */
	saldoAwalPertama: string;
}

export async function getClosingInfo(memberId: number, user: string): Promise<ClosingInfo> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT (SELECT Periode FROM dbo.aspnet_Users_Parameters WHERE UserName = @user) AS Periode,
		        (SELECT MAX(Periode) FROM dbo.mProduk_AwalGudang WHERE MemberID = @memberId) AS Akhir,
		        (SELECT MIN(Periode) FROM dbo.mProduk_AwalGudang WHERE MemberID = @memberId) AS Awal`,
		{ memberId, user }
	);
	const r = rows[0] ?? {};
	return { periode: ym(r.Periode), saldoAwalTerakhir: ym(r.Akhir), saldoAwalPertama: ym(r.Awal) };
}

/**
 * The old a100: Periode (the month's first day) and the user's member onto their parameters, then
 * sp_generate_SaldoAwal_Stok and its Pesan ("Sukses Closing Stok Barang s/d …" on success).
 */
export async function runClosingStok(memberId: number, user: string, periode: string): Promise<{ ok: boolean; pesan: string }> {
	const pool = await getReportPool();
	const res = await new sql.Request(pool)
		.input('memberId', sql.BigInt, memberId)
		.input('user', sql.VarChar(50), user)
		.input('periode', sql.Date, `${periode}-01`)
		.query<{ Found: number; Pesan: string | null }>(
			`DECLARE @found int;
			 UPDATE dbo.aspnet_Users_Parameters SET Periode = @periode, MemberID = @memberId, Pesan = NULL WHERE UserName = @user;
			 SET @found = @@ROWCOUNT;
			 IF @found = 1 EXEC dbo.sp_generate_SaldoAwal_Stok @user;
			 SELECT @found AS Found, (SELECT Pesan FROM dbo.aspnet_Users_Parameters WHERE UserName = @user) AS Pesan;`
		);
	const r = res.recordset[0];
	if (!r || Number(r.Found) !== 1) return { ok: false, pesan: 'Parameter user tidak ditemukan. Hubungi Administrator.' };
	const pesan = s(r.Pesan);
	return { ok: pesan.startsWith('Sukses'), pesan: pesan || 'Gagal Closing Stok Barang.' };
}
