<script lang="ts">
	import SuratJalanPrint from '$lib/components/shared/surat-jalan-print.svelte';

	/** rpt_inv_form_TukarGulingMasuk.mrt — "SURAT JALAN IN": Dari / Alamat / Referensi, no Ekspedisi line. */
	let { data } = $props();
	const tg = $derived(data.tg);
</script>

<SuratJalanPrint
	title="SURAT JALAN IN"
	docName="Surat Jalan In"
	orderId={tg.orderId}
	labelWidth={0.8}
	rows={[
		{ label: 'Dari', value: tg.customerName },
		{ label: 'Alamat', value: tg.alamat, bold: false },
		{ label: 'Referensi', value: tg.orderReff }
	]}
	lines={tg.lines}
	keterangan={tg.keterangan}
/>
