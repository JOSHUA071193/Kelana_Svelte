/** Customer — dbo.mCustomer, the old Sales › Customer page (COT mCustomerSales0/1). */
export interface Customer {
	/** CustomerID — the key within the member. */
	id: string;
	prefixName: string;
	customerName: string;
	customerAddress: string;
	customerPostCode: string;
	kota: string;
	phone: string;
	fax: string;
	latitude: string;
	longitude: string;
	aktif: boolean;
	kodeFaktur: string;
	umurFaktur: number;
	toleransiUmurFaktur: number;
	statusBlok: boolean;
	kontrolDueDate: boolean;
	kontrolKreditLimit: boolean;
	totalKreditLimit: number;
	tipePembayaran: string;
	bankId1: string;
	bankAc1: string;
	bankId2: string;
	bankAc2: string;
	custGroup: string;
	namaCustGroup: string;
	custTipe: string;
	areaSales: string;
	areaKirim: string;
	custSegment: string;
	customerTaxName: string;
	customerTaxAddress: string;
	customerTaxPostCode: string;
	npwp: string;
	noKtp: string;
	tipeHarga: string;
	namaTipeHarga: string;
	customerGroup: string;
	customerEmail: string;
	kontakPerson1: string;
	kontakPerson2: string;
	keterangan1: string;
	keterangan2: string;
	keterangan3: string;
	namaSalesman: string;
}

export type Option = { value: string; label: string };

export interface CustomerLookups {
	areaSales: Option[];
	areaKirim: Option[];
	custSegment: Option[];
	custGroup: Option[];
	custTipe: Option[];
	tipeHarga: Option[];
}

/** Details of the selected customer, shown under the grid. */
export interface CustomerDetail {
	customerId: string;
	customerName: string;
	/** Its row in mCustomerBySalesman, '' if none. */
	salesmanId: string;
	namaSalesman: string;
	kontak: { id: string; kontakPerson: string; phone: string; jabatan: string; email: string; aktif: boolean }[];
	kreditLimit: { id: string; prinsipalId: string; namaPrinsipal: string; kreditLimit: number }[];
	log: { id: string; keterangan: string; userCreate: string; dateCreate: string; userEdit: string; dateEdit: string }[];
	/** Files sent from the mobile app on a "Call" visit (COT ReportMobile_04 / tAbsen3). */
	berkas: CustomerBerkas[];
}

export interface CustomerBerkas {
	/** AbsenID3. */
	id: string;
	userName: string;
	tglUpload: string;
	tglRencana: string;
	judul: string;
	deskripsi: string;
	fileName: string;
	contentType: string;
	/** False when the mobile app sent a record without a file. */
	hasFile: boolean;
}

export const TIPE_PEMBAYARAN: Option[] = [
	{ value: 'B', label: 'BANK' },
	{ value: 'T', label: 'TUNAI' }
];
