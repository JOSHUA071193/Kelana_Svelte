/**
 * Closing G/L (COT Utilities1: Proses_ClosingGL0 → Proses_CLosingGL1 / Proses_ClosingGL2,
 * sp_proses_closing_gl). The member's ClosingGL ("Periode Terakhir") is the month the next closing
 * closes. Closing it:
 *   - refuses when that month's posted debits and credits differ;
 *   - books the month's profit or loss (the IS1..IS2 accounts) as a posted memorial journal
 *     "CLOSING R/L" between RL3 and RL2;
 *   - in December, carries the balance-sheet accounts (BS1..BS2) into GLBalance for the new year,
 *     RL1 taking RL1 + RL2 and RL2 / RL3 starting at 0;
 *   - moves ClosingGL to the next month.
 * The account ranges compare as text, as the procedure did ('4'..'9' takes 4104 but not 9999).
 */

export interface GlClosingSetting {
	/** yyyy-MM: the month the next closing closes. */
	periode: string;
	bs1: string;
	bs2: string;
	is1: string;
	is2: string;
	/** Laba ditahan (laba s/d tahun lalu). */
	rl1: string;
	/** Laba tahun berjalan. */
	rl2: string;
	/** Akun closing R/L bulanan. */
	rl3: string;
}

export type GlClosingRl = 'rl1' | 'rl2' | 'rl3';

export const RL_LABEL: Record<GlClosingRl, string> = {
	rl1: 'RL1 — Laba Ditahan',
	rl2: 'RL2 — Laba Tahun Berjalan',
	rl3: 'RL3 — Closing R/L Bulanan'
};

export interface GlClosingInfo {
	setting: GlClosingSetting;
	/** Names of RL1-RL3; '' when the code is no active detail perkiraan of the member. */
	rlName: Record<GlClosingRl, string>;
}

/** The validated form of the setting dialog. */
export function checkClosingSetting(v: GlClosingSetting, isAccount: (no: string) => boolean): string | null {
	if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v.periode)) return 'Periode Terakhir wajib diisi.';
	for (const [a, b, label] of [
		[v.bs1, v.bs2, 'Neraca (BS)'],
		[v.is1, v.is2, 'Rugi/Laba (IS)']
	] as const) {
		if (!a || !b) return `Rentang akun ${label} wajib diisi.`;
		if (a.length > 25 || b.length > 25) return `Rentang akun ${label} maksimal 25 karakter.`;
		if (a > b) return `Rentang akun ${label}: awal tidak boleh lebih besar dari akhir.`;
	}
	const rl = [v.rl1, v.rl2, v.rl3];
	if (rl.some((x) => !isAccount(x))) return 'RL1, RL2 dan RL3 wajib dipilih dari perkiraan detail yang aktif.';
	if (new Set(rl).size < 3) return 'RL1, RL2 dan RL3 harus akun yang berbeda.';
	return null;
}
