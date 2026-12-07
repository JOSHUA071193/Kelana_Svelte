/**
 * Report › Sales › Customer Kontak Person: each salesman's customers (mCustomerBySalesman) with
 * their active contact persons (mCustomer_CP); a customer without one shows once, blank.
 */
export interface KontakPersonRow {
	/** Unique per row: MasterListID1 + LineID. */
	id: string;
	salesmanId: string;
	namaSalesman: string;
	customerId: string;
	customerName: string;
	kontakPerson: string;
	jabatan: string;
	email: string;
	phone: string;
}

export interface KontakPersonSalesman {
	id: string;
	nama: string;
	customers: number;
}
