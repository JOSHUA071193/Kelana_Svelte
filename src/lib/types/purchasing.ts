export type PurchaseOrderStatus = 'Draft' | 'Confirmed' | 'Diterima Sebagian' | 'Selesai' | 'Batal';

export interface PurchaseOrderItem {
	id: string;
	productId: string;
	productName: string;
	productSku: string;
	unit: string;
	qty: number;
	price: number;
	subtotal: number;
}

export interface PurchaseOrder {
	id: string;
	poNumber: string;
	poDate: string;
	supplierId: string;
	supplierName: string;
	expectedDate: string;
	status: PurchaseOrderStatus;
	notes: string;
	items: PurchaseOrderItem[];
	total: number;
	createdAt: string;
	createdBy: string;
}
