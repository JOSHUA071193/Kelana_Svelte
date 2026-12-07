/**
 * Invoice (COT TransaksiACC1: tInvoice0 → tInvoice1 / tInvoice1_Cetak / tInvoice2, dialog_Invoice).
 * A sales invoice in tAR_TRANS whose Total Netto and Total PPN are both still 0 (Kembali Sebagian
 * books it that way) waits on the "Proses Invoice" tab: its Total Ongkir is entered and Total DPP,
 * Total PPN and Total Netto are worked out from it. Once processed it moves to "Cetak Invoice",
 * where rpt_fin_CetakInvoice prints it.
 */

export type GlInvoiceTab = 'proses' | 'cetak';

export interface GlInvoice {
	/** ARID. */
	id: string;
	buktiId: string;
	/** No. Surat Jalan. */
	buktiReff: string;
	/** yyyy-MM-dd */
	tgl: string;
	customerName: string;
	totalKotor: number;
	totalPotongan: number;
	totalOngkir: number;
	/** % PPN. */
	ppn: number;
	totalDpp: number;
	totalPpn: number;
	totalNetto: number;
}

export type GlInvoiceTotals = Pick<GlInvoice, 'totalKotor' | 'totalPotongan' | 'totalOngkir' | 'totalDpp' | 'totalPpn' | 'totalNetto'>;

/** tInvoice2 grid1. */
export interface GlInvoiceLine {
	/** ARID2. */
	id: string;
	stokId: string;
	namaProduk: string;
	qty: number;
	hrgKecil: number;
	pot: number;
	netto: number;
}

/** SQL Server ROUND(x, 0): halves away from zero. */
const round0 = (v: number) => Math.sign(v) * Math.round(Math.abs(v));

/**
 * dialog_Invoice's Calculate: Total Netto = Kotor − Potongan + Ongkir (prices include PPN),
 * Total DPP = that over (1 + PPN %) rounded to the rupiah, Total PPN = Netto − DPP.
 */
export function hitungInvoice(totalKotor: number, totalPotongan: number, totalOngkir: number, ppn: number) {
	const totalNetto = totalKotor - totalPotongan + totalOngkir;
	const totalDpp = round0(totalNetto / (1 + ppn / 100));
	return { totalDpp, totalPpn: totalNetto - totalDpp, totalNetto };
}

/** One printed item line of rpt_fin_CetakInvoice. */
export interface GlInvoiceCetakLine {
	produkId: string;
	namaProduk: string;
	qty: number;
	/** Harga satuan before PPN. */
	hrg: number;
}

/** sp_rpt_fin_CetakInvoice, one invoice. Amounts are before PPN except Total PPN and Total Netto. */
export interface GlInvoiceCetak {
	buktiId: string;
	tgl: string;
	customerName: string;
	customerAddress: string;
	ppn: number;
	totalKotor: number;
	totalPotongan: number;
	ongkir: number;
	totalDpp: number;
	totalPpn: number;
	totalNetto: number;
	terbilang: string;
	rekeningNama: string;
	rekeningNo: string;
	bank: string;
	lines: GlInvoiceCetakLine[];
}
