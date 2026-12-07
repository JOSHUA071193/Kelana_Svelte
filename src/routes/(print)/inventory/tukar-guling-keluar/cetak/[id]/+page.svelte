<script lang="ts">
	import SuratJalanPrint from '$lib/components/shared/surat-jalan-print.svelte';

	/** rpt_inv_form_TukarGulingKeluar.mrt — "SURAT JALAN OUT", the SJ Pinjaman layout. */
	let { data } = $props();
	const tg = $derived(data.tg);
</script>

<SuratJalanPrint
	title="SURAT JALAN OUT"
	docName="Surat Jalan Out"
	orderId={tg.orderId}
	labelWidth={1.5}
	rows={[
		{ label: 'Ditunjukan Kepada', value: tg.customerName },
		{ label: 'Alamat', value: tg.alamat, bold: false },
		{ label: 'Up', value: tg.kontak },
		{ label: 'No. Telp / HP', value: tg.phone }
	]}
	lines={tg.lines}
	keterangan={tg.keterangan}
	ekspedisi={tg.namaEkspedisi}
/>
