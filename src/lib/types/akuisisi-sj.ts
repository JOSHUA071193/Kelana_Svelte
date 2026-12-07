/**
 * Akuisisi Surat Jalan (COT Inventory26: tSJAkuisisi0 → tSJAkuisisi1 / tSJAkuisisi2 /
 * tSJAkuisisi2_Sebagian) — the delivery notes still waiting to come back (tSJ1 StatusProses 0),
 * and what to do with each once it does:
 *   - Terima Full: the customer kept everything; the sales invoice <Initial>/yyMM/FKP/nnnn is
 *     booked (tAR_TRANS TipeTrans '02') and the SJ is marked F.
 *   - Batal Semua: everything came back; the SJ is marked B and a return note RT… copies its items
 *     back into stock (TipeTrans '+').
 *   - Kembali Sebagian: part came back. Each returned quantity is first listed per item
 *     ("Retur Sebagian" → tSJ2_Sebagian); processing books the invoice for what stayed, marks the SJ
 *     S and makes the RT note for what came back.
 */

export interface AkuisisiSj {
	/** SJID1. */
	id: string;
	orderId: string;
	/** yyyy-MM-dd */
	tgl: string;
	orderReff: string;
	customerName: string;
	namaSalesman: string;
	namaEkspedisi: string;
	keterangan: string;
	totalItem: number;
	totalQty: number;
	statusByPass: boolean;
	/** Items already listed under Item Kembali. */
	itemKembali: number;
}

export type AkuisisiTotals = { totalItem: number; totalQty: number };

export interface AkuisisiLine {
	/** SJID2. */
	id: string;
	stokId: string;
	namaProduk: string;
	namaPrinsipal: string;
	namaGudang: string;
	qty: number;
	/** Quantity of this item listed under Item Kembali (0 when none). */
	qtyKembali: number;
}

export interface ItemKembali {
	/** SJID2 of the item it returns. */
	id: string;
	stokId: string;
	namaProduk: string;
	namaPrinsipal: string;
	namaGudang: string;
	qty: number;
}

export type AkuisisiAksi = 'terimaFull' | 'batalSemua' | 'kembaliSebagian';
