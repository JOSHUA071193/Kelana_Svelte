import type { PageServerLoad } from './$types';
import type { SalesOrder } from '$lib/types';

/**
 * Dashboard summary.
 *
 * The mock data layer has been removed; these figures will be recomputed from
 * SQL once the Produk / Customer / Supplier / SO / PO repositories exist. Until
 * then the dashboard renders zeros and an empty "Sales Order Terbaru" table.
 */
export const load: PageServerLoad = async () => {
	return {
		stats: {
			totalProducts: 0,
			totalCustomers: 0,
			totalSuppliers: 0,
			lowStockCount: 0,
			openSalesOrders: 0,
			openPurchaseOrders: 0,
			totalSalesValue: 0
		},
		recentSalesOrders: [] as SalesOrder[]
	};
};
