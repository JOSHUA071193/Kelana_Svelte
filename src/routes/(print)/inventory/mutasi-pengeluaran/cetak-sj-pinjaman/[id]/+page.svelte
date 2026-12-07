<script lang="ts">
	import SuratJalanPrint from '$lib/components/shared/surat-jalan-print.svelte';

	/** rpt_inv_CetakSJ_Pinjaman.mrt: the recipient is the transfer's own address and contact. */
	let { data } = $props();
	const sj = $derived(data.mt);
</script>

<SuratJalanPrint
	title="SURAT JALAN PINJAMAN"
	docName="Surat Jalan Pinjaman"
	orderId={sj.orderId}
	labelWidth={1.5}
	rows={[
		{ label: 'Ditunjukan Kepada', value: sj.customerName },
		{ label: 'Alamat', value: sj.alamat, bold: false },
		{ label: 'Up', value: sj.cp1 },
		{ label: 'No. Telp / HP', value: sj.noHp }
	]}
	lines={sj.lines}
	keterangan={sj.keterangan}
	ekspedisi={sj.namaEkspedisi}
/>
