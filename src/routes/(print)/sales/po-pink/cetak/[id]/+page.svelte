<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';

	/**
	 * rpt_sales_CetakPO_Pink.mrt / rpt_sales_CetakPO_Putih.mrt, laid out in the same inches as the
	 * report (A4, 0.39in margins, 7.49in wide). PO Pink lists Qty (what is imported), PO Putih
	 * Qty_Available (what the warehouse supplies); a product shows only when its total is above 0
	 * (the report's Ttl_Pink / Ttl_Putih filter).
	 */
	let { data } = $props();
	const po = $derived(data.po);
	const pink = $derived(data.jenis === 'pink');
	const rows = $derived.by(() => {
		const total = new Map<string, number>();
		const pick = (l: (typeof po.lines)[number]) => (pink ? l.qty : l.qtyAvailable);
		for (const l of po.lines) total.set(l.produkId, (total.get(l.produkId) ?? 0) + pick(l));
		return po.lines.filter((l) => (total.get(l.produkId) ?? 0) > 0).map((l) => ({ ...l, n: pick(l) }));
	});
	const qty = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 });

	// Prints itself in its own tab; inside the print-preview popup the popup's Print button does it.
	onMount(autoPrint);
</script>

<svelte:head>
	<title>PO {pink ? 'Pink' : 'Putih'} {po.orderId}</title>
</svelte:head>

<div class="toolbar">
	<span>PO {pink ? 'Pink' : 'Putih'} {po.orderId}</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

<main class="sheet">
	<img class="kop" src="/po-letterhead.png" alt="PT. Jaya Kelana Abadi" />

	<section class="head">
		<div class="meta">
			<div><span class="lbl">Date</span><span class="sep">:</span><span>{po.tanggal}</span></div>
			<div><span class="lbl">P.O.</span><span class="sep">:</span><span>{po.noPo}</span></div>
		</div>
		<div class="title">Purchase Order<br />Top Urgent</div>
	</section>

	<section class="parties">
		<div class="principal"><span class="plbl">Principal</span><span class="sep">:</span><span>{po.namaPrinsipal}</span></div>
		<div class="institution">
			<span class="ilbl">Institution</span><span class="sep">:</span>
			<span>{po.customerName}{#if !pink}<br />(Intern){/if}</span>
		</div>
	</section>

	<table class="ship">
		<thead><tr><th>Shipping Method</th><th>Shipping Terms</th><th>Delivery Time</th></tr></thead>
		<tbody><tr><td></td><td></td><td></td></tr></tbody>
	</table>

	<table class="items">
		<thead>
			<tr><th class="no">No.</th><th class="kode">Kode Barang</th><th>Nama Barang</th><th class="qty">Qty</th></tr>
		</thead>
		<tbody>
			{#each rows as l, i (i)}
				<tr><td class="no">{i + 1}</td><td class="kode">{l.produkId}</td><td class="nama">{l.namaProduk}</td><td class="qty">{qty(l.n)}</td></tr>
			{/each}
		</tbody>
	</table>

	<section class="foot">
		{#if pink}<p class="check">Semua Barang yang di pesan diatas sudah dicek dan tidak terdapat dalam stock.</p>{/if}
		<div class="notes"><b>Notes :</b><span class="rule"></span></div>
		<div class="rule full"></div>

		<div class="signs">
			<div class="sign w12">Director</div>
			<div class="sign w12">Director of Sales</div>
			<div class="sign w16">Director of Operations</div>
			<div class="sign w16">Finance &amp; Accounting</div>
			<div class="sign w14">Sales</div>
		</div>
		<div class="signs">
			<div class="sign w12">Warehouse</div>
			<div class="sign w12">Import</div>
		</div>
	</section>
</main>

<style>
	:global(html),
	:global(body) {
		background: #f3f4f6 !important;
		color: #000 !important;
	}
	.toolbar {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		max-width: 8.27in;
		margin: 1rem auto 0;
		font: 14px system-ui, sans-serif;
	}
	.toolbar span {
		flex: 1;
		color: #555;
	}
	.toolbar button {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.4rem 0.9rem;
		border: 1px solid #ccc;
		border-radius: 6px;
		background: #fff;
		cursor: pointer;
	}
	.sheet {
		box-sizing: border-box;
		width: 8.27in;
		min-height: 11.69in;
		margin: 0.75rem auto 2rem;
		padding: 0.39in;
		background: #fff;
		font: 11pt Outfit, Arial, Helvetica, sans-serif;
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.15);
	}
	.kop {
		display: block;
		width: 7.49in;
		height: 1.6in;
		object-fit: contain;
		margin-top: 0.2in;
		border-bottom: 1px solid rgb(21 135 192);
	}
	.head {
		display: flex;
		justify-content: space-between;
		margin-top: 0.3in;
		min-height: 1in;
	}
	.meta {
		padding-top: 0.2in;
		width: 3.6in;
	}
	.meta div {
		display: flex;
		align-items: center;
		height: 0.3in;
	}
	.lbl {
		width: 0.5in;
	}
	.sep {
		width: 0.2in;
		text-align: center;
	}
	.title {
		width: 2.89in;
		font-size: 28pt;
		font-weight: bold;
		line-height: 1.15;
		align-self: center;
	}
	.parties {
		display: flex;
		margin-top: 0.2in;
		font-weight: bold;
	}
	.principal {
		display: flex;
		width: 3.7in;
	}
	.plbl {
		width: 0.7in;
	}
	.principal .sep,
	.institution .sep {
		width: 0.1in;
		margin-right: 0.05in;
	}
	.institution {
		display: flex;
	}
	.ilbl {
		width: 0.8in;
		text-align: center;
	}
	table {
		border-collapse: collapse;
		width: 100%;
	}
	.ship {
		margin-top: 0.3in;
		table-layout: fixed;
	}
	.ship th {
		font-size: 10pt;
		font-weight: normal;
		height: 0.3in;
	}
	.ship td {
		border: 1px solid #000;
		height: 0.3in;
	}
	.items {
		margin-top: 0.1in;
	}
	.items th,
	.items td {
		border: 1px solid #000;
		height: 0.3in;
		padding: 0 0.05in;
		text-align: center;
	}
	.items th {
		font-weight: bold;
	}
	.items td {
		font-size: 10pt;
	}
	.items .no {
		width: 0.4in;
	}
	.items .kode {
		width: 1.2in;
	}
	.items .qty {
		width: 0.69in;
	}
	.items .nama {
		text-align: left;
	}
	.foot {
		margin-top: 0.4in;
		break-inside: avoid;
	}
	.check {
		width: 3.1in;
		margin: 0.2in 0 0.1in;
	}
	.notes {
		display: flex;
		align-items: flex-end;
		height: 0.3in;
	}
	.notes b {
		width: 0.6in;
	}
	.rule {
		flex: 1;
		height: 0.3in;
		border-bottom: 1px solid #000;
	}
	.rule.full {
		display: block;
	}
	.signs {
		display: flex;
		margin-top: 0.2in;
	}
	.sign {
		border: 1px solid #000;
		margin-left: -1px;
		height: 1in;
		box-sizing: border-box;
		font-size: 10pt;
		font-weight: bold;
		text-align: center;
		background: linear-gradient(#000, #000) 0 0.3in / 100% 1px no-repeat;
		line-height: 0.3in;
	}
	.sign:first-child {
		margin-left: 0;
	}
	.w12 {
		width: 1.2in;
	}
	.w14 {
		width: 1.4in;
	}
	.w16 {
		width: 1.6in;
	}
	@page {
		size: A4;
		margin: 0;
	}
	@media print {
		:global(html),
		:global(body) {
			background: #fff !important;
		}
		.toolbar {
			display: none;
		}
		.sheet {
			margin: 0;
			box-shadow: none;
		}
		.kop,
		.sign {
			print-color-adjust: exact;
			-webkit-print-color-adjust: exact;
		}
	}
</style>
