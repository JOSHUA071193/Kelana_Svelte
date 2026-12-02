/**
 * Closing Purchase Order (COT Purchase26, controllers tPurchaseOrder_Closing1 / _Closing2).
 *
 * Lists the user's processed P.O's that are not finished yet and still have a line left to
 * receive; "Closing P.O." marks one finished (StatusSelesai), so Penerimaan stops offering it.
 */

export interface ClosingPo {
	id: string;
	orderId: string;
	tgl: string;
	orderReff: string;
	supplierId: string;
	namaSupplier: string;
	namaPrinsipal: string;
	currId: string;
	keterangan: string;
	totalQty: number;
	totalKotor: number;
	totalPotongan: number;
	totalNetto: number;
	totalSisa: number;
}

/** tPurchaseOrder_Closing2: a P.O line, what was received of it and what is left. */
export interface ClosingPoLine {
	id: string;
	stokId: string;
	namaProduk: string;
	qty: number;
	qtyTerima: number;
	sisa: number;
}
