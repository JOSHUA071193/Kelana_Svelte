import { queryWith, runTx, sql } from '$lib/server/db';
import { trialBalanceSql } from '$lib/server/repositories/report-gl';
import type { GlClosingInfo, GlClosingRl, GlClosingSetting } from '$lib/types/gl-closing';

/**
 * Closing G/L — see $lib/types/gl-closing. sp_proses_closing_gl in one transaction, on the same
 * Rupiah trial balance as Neraca Percobaan. Fixed from the procedure:
 *   - all of it commits or none (it ran four transactions, so a failure half-way left the journal
 *     booked and the month open, or the new year's balances in place and the month open);
 *   - the two journal lines are LineID 1 and 2 (both were 1) and the header id comes from OUTPUT
 *     (IDENT_CURRENT could pick up another session's journal);
 *   - December takes RL1 + RL2 from December's closing balances (it read the new January's, which
 *     already counts January's journals) and resets RL1-RL3 in the new year only (it rewrote their
 *     opening balance in every year);
 *   - refused when the month has not ended, when its CLOSING R/L journal already exists, when RL1-RL3
 *     are no active detail perkiraan, and in December when the new year already has opening
 *     balances (they would have been doubled).
 */

const s = (v: unknown) => (v == null ? '' : String(v).trim());
const n = (v: unknown) => (v == null ? 0 : Number(v));
const monthOf = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 7) : '');

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** FORMAT(@d, 'MMM-yyyy') upper-cased, as the procedure wrote it. */
const mmmYyyy = (periode: string) => `${MONTHS[Number(periode.slice(5, 7)) - 1]}-${periode.slice(0, 4)}`;

const RL: GlClosingRl[] = ['rl1', 'rl2', 'rl3'];

/** Proses_CLosingGL1: the member's closing month and its accounts. */
export async function getGlClosing(memberId: number): Promise<GlClosingInfo | null> {
	const rows = await queryWith<Record<string, unknown>>(
		`SELECT m.ClosingGL, m.BS1, m.BS2, m.IS1, m.IS2, m.RL1, m.RL2, m.RL3,
		        a1.AccountName AS RL1Name, a2.AccountName AS RL2Name, a3.AccountName AS RL3Name
		 FROM dbo.mMember m
		 ${RL.map(
				(k, i) =>
					`LEFT JOIN dbo.mAccount a${i + 1} ON a${i + 1}.MemberID = m.MemberID AND a${i + 1}.AccountTipe = 'GL' AND a${i + 1}.TipePosted = 1
		        AND a${i + 1}.StatusAktif = 1 AND a${i + 1}.AccountNo = m.${k.toUpperCase()}`
			).join('\n\t\t ')}
		 WHERE m.MemberID = @memberId`,
		{ memberId }
	);
	const r = rows[0];
	if (!r) return null;
	return {
		setting: {
			periode: monthOf(r.ClosingGL),
			bs1: s(r.BS1),
			bs2: s(r.BS2),
			is1: s(r.IS1),
			is2: s(r.IS2),
			rl1: s(r.RL1),
			rl2: s(r.RL2),
			rl3: s(r.RL3)
		},
		rlName: { rl1: s(r.RL1Name), rl2: s(r.RL2Name), rl3: s(r.RL3Name) }
	};
}

/** The setting dialog (not in COT, where these columns were set in the database). */
export async function saveGlClosingSetting(memberId: number, v: GlClosingSetting): Promise<boolean> {
	const rows = await queryWith<{ MemberID: number }>(
		`UPDATE dbo.mMember SET ClosingGL = @periode, BS1 = @bs1, BS2 = @bs2, IS1 = @is1, IS2 = @is2, RL1 = @rl1, RL2 = @rl2, RL3 = @rl3
		 OUTPUT INSERTED.MemberID
		 WHERE MemberID = @memberId`,
		{ memberId, ...v, periode: `${v.periode}-01` }
	);
	return rows.length > 0;
}

export type ClosingResult = { ok: true; message: string } | { ok: false; error: string };

/** "CLOSING G/L" ("Yakin data ini mau diproses ?"). */
export async function prosesGlClosing(memberId: number, actor: string): Promise<ClosingResult> {
	return runTx(async (tx) => {
		const q = async <T = Record<string, unknown>>(text: string, params: Record<string, unknown> = {}) => {
			const req = new sql.Request(tx).input('memberId', sql.Int, memberId);
			for (const [k, v] of Object.entries(params)) req.input(k, v);
			return (await req.query<T>(text)).recordset;
		};
		const fail = (error: string): ClosingResult => ({ ok: false, error });

		// The member row locked for the whole closing, so two closings cannot run at once.
		const m = (
			await q(
				`SELECT DATEFROMPARTS(YEAR(ClosingGL), MONTH(ClosingGL), 1) AS Periode, ISNULL(InitialMember, '0000') AS Seri,
				        BS1, BS2, IS1, IS2, RL1, RL2, RL3,
				        CASE WHEN CONVERT(date, GETDATE()) >= EOMONTH(ClosingGL) THEN 1 ELSE 0 END AS Ended
				 FROM dbo.mMember WITH (UPDLOCK, HOLDLOCK) WHERE MemberID = @memberId`
			)
		)[0];
		if (!m || !(m.Periode instanceof Date)) return fail('Periode Terakhir belum diisi. Isi lewat Setting.');
		const periode = monthOf(m.Periode);
		const label = mmmYyyy(periode);
		if (!n(m.Ended)) return fail(`Bulan ${label} belum berakhir; closing baru bisa sejak tanggal terakhirnya.`);
		const acc = { bs1: s(m.BS1), bs2: s(m.BS2), is1: s(m.IS1), is2: s(m.IS2), rl1: s(m.RL1), rl2: s(m.RL2), rl3: s(m.RL3) };
		if (!acc.bs1 || !acc.bs2 || !acc.is1 || !acc.is2) return fail('Rentang akun Neraca (BS) dan Rugi/Laba (IS) belum diisi. Isi lewat Setting.');
		const valid = await q<{ n: number }>(
			`SELECT COUNT(DISTINCT AccountNo) AS n FROM dbo.mAccount
			 WHERE MemberID = @memberId AND AccountTipe = 'GL' AND TipePosted = 1 AND StatusAktif = 1 AND AccountNo IN (@rl1, @rl2, @rl3)`,
			acc
		);
		if (n(valid[0]?.n) < 3) return fail('RL1, RL2 dan RL3 harus perkiraan detail yang aktif dan berbeda. Perbaiki lewat Setting.');

		const params = { ...acc, periode: `${periode}-01` };
		const dup = await q(
			`SELECT TOP 1 NoVoucher FROM dbo.GLJurnal1
			 WHERE MemberID = @memberId AND JenisTransaksi = 'CLOSING R/L' AND Tgl >= @periode AND Tgl <= EOMONTH(@periode)`,
			params
		);
		if (dup.length) return fail(`Jurnal closing ${label} sudah ada (${s(dup[0].NoVoucher)}). Periksa Periode Terakhir.`);

		const december = periode.endsWith('-12');
		if (december) {
			const next = await q<{ n: number }>(`SELECT COUNT(*) AS n FROM dbo.GLBalance WHERE MemberID = @memberId AND YEAR(Periode) = YEAR(@periode) + 1`, params);
			if (n(next[0]?.n) > 0)
				return fail(`Saldo Awal tahun ${Number(periode.slice(0, 4)) + 1} sudah ada; closing Desember tidak menimpanya. Periksa Saldo Awal G/L.`);
		}

		const tb = trialBalanceSql('periode');
		const sums = (
			await q(
				`SELECT ISNULL(SUM(t.MutasiDebet), 0) AS D, ISNULL(SUM(t.MutasiKredit), 0) AS K,
				        ISNULL(SUM(CASE WHEN t.AccountNo BETWEEN @is1 AND @is2 THEN t.MutasiKredit - t.MutasiDebet END), 0) AS RL
				 FROM (${tb}) t`,
				params
			)
		)[0];
		if (Math.round(n(sums.D) * 100) !== Math.round(n(sums.K) * 100)) return fail('Mutasi Debet/Kredit tidak balance, periksa kembali');

		// The month's profit (+) or loss (−): RL3 against RL2, dated the month's last day.
		const rl = Math.round(n(sums.RL) * 100) / 100;
		let voucher = '';
		if (rl !== 0) {
			const ket = `JURNAL CLOSING RUGI/LABA BULAN ${label}`;
			voucher = `${s(m.Seri)}/${periode.slice(2, 4)}${periode.slice(5, 7)}/0001`;
			const [debit, credit] = rl > 0 ? [acc.rl3, acc.rl2] : [acc.rl2, acc.rl3];
			await q(
				`DECLARE @tgl date = EOMONTH(@periode);
				 DECLARE @out TABLE (id bigint);
				 INSERT INTO dbo.GLJurnal1 (MemberID, Tgl, NoVoucher, TipeDokumen, JenisTransaksi, Keterangan, StatusPosted, Debet, Kredit,
				                            CreatedUser, CreatedDate, CurrID, RateRp, DebetRp, KreditRp)
				 OUTPUT INSERTED.JurnalID1 INTO @out
				 VALUES (@memberId, @tgl, @voucher, 'MEMORIAL', 'CLOSING R/L', @ket, 1, 0, 0, @actor, GETDATE(), 'RP', 1, 0, 0);
				 DECLARE @id bigint = (SELECT id FROM @out);
				 INSERT INTO dbo.GLJurnal2 (MemberID, JurnalID1, LineID, AccountID, Debet, Kredit, Keterangan, CreatedUser, CreatedDate, CurrID, RateRp, DebetRp, KreditRp)
				 VALUES (@memberId, @id, 1, @debit, @nilai, 0, @ket, @actor, GETDATE(), 'RP', 1, @nilai, 0),
				        (@memberId, @id, 2, @credit, 0, @nilai, @ket, @actor, GETDATE(), 'RP', 1, 0, @nilai);`,
				{ periode: `${periode}-01`, voucher, ket, actor, debit, credit, nilai: Math.abs(rl) }
			);
		}

		// December: the balance sheet opens the new year; RL1 takes RL1 + RL2, RL2 and RL3 start at 0.
		if (december) {
			await q(
				`DECLARE @next date = DATEADD(month, 1, @periode);
				 DECLARE @tb TABLE (AccountNo varchar(25), SaldoAkhir decimal(18,2));
				 INSERT INTO @tb SELECT t.AccountNo, t.SaldoAkhir FROM (${tb}) t;
				 DECLARE @rlAwal decimal(18,2) = (SELECT ISNULL(SUM(SaldoAkhir), 0) FROM @tb WHERE AccountNo IN (@rl1, @rl2));
				 INSERT INTO dbo.GLBalance (MemberID, Periode, AccountNo, SaldoAwal, CreatedUser, CreatedDate, CurrID, RateRp, SaldoAwalRp)
				 SELECT @memberId, @next, x.AccountNo, x.Saldo, @actor, GETDATE(), 'RP', 1, x.Saldo
				 FROM (SELECT AccountNo,
				              CASE WHEN AccountNo = @rl1 THEN @rlAwal WHEN AccountNo IN (@rl2, @rl3) THEN 0 ELSE SaldoAkhir END AS Saldo
				       FROM @tb WHERE AccountNo BETWEEN @bs1 AND @bs2) x;`,
				{ ...params, actor }
			);
		}

		await q(`UPDATE dbo.mMember SET ClosingGL = DATEADD(month, 1, @periode) WHERE MemberID = @memberId`, params);
		const hasil = rl > 0 ? 'laba' : rl < 0 ? 'rugi' : 'tanpa rugi/laba';
		const rp = Math.abs(rl).toLocaleString('id-ID', { maximumFractionDigits: 2 });
		return {
			ok: true,
			message: `Proses closing G/L ${label} berhasil (${hasil}${rl ? ` ${rp}, jurnal ${voucher}` : ''}${december ? '; saldo awal tahun baru dibuat' : ''}).`
		};
	});
}
