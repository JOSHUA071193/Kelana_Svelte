<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';

	/**
	 * rpt_pur_cetak_PO2.mrt, A4 portrait: title and period (its letterhead band is disabled), then
	 * per P.O (group on OrderID) a boxed block — the order's details with the Status Selesai box,
	 * the blue Kode Barang / Nama Barang / Qty (PO, Terima, Sisa) header, its items and a Sub Total
	 * row. Footer: the print time and Page N of M. Widths are the report's, in inches of 7.49.
	 */
	let { data } = $props();

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d} ${MONTHS[Number(m) - 1]} ${y}`;
	};
	const bulan = (ym: string) => {
		const [y, m] = ym.split('-');
		return `${MONTHS_LONG[Number(m) - 1]} ${y}`;
	};
	/** The report's number format: no decimals, "," between thousands. */
	const n0 = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 });

	const W = 7.49;
	const pct = (inch: number) => `${(inch / W) * 100}%`;

	// Page footer (PageFooterBand1) as page margin boxes, so it repeats on every printed page.
	const pageCss = $derived(
		`<style>@page{size:A4 portrait;margin:10mm 10mm 16mm;` +
			`@bottom-left{content:${JSON.stringify(data.printedAt)};font:italic 10pt Arial,sans-serif;border-top:2px solid #000;vertical-align:top;padding-top:2mm}` +
			`@bottom-right{content:"Page " counter(page) " of " counter(pages);font:10pt Arial,sans-serif;border-top:2px solid #000;vertical-align:top;padding-top:2mm}}</style>`
	);

	// Prints itself in its own tab; inside the print-preview popup the popup's Print button does it.
	onMount(autoPrint);
</script>

<svelte:head>
	<title>Report Purchase Order {bulan(data.periode)}</title>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html pageCss}
</svelte:head>

<div class="toolbar">
	<span>Report Purchase Order · {data.orders.length} P.O</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

<main class="sheet">
	<h1>Report Purchase Order</h1>
	<p class="periode">Periode : {bulan(data.periode)}</p>

	{#each data.orders as o (o.id)}
		<section class="po">
			<div class="head">
				<table class="info">
					<colgroup>
						<col style:width={pct(1)} /><col style:width={pct(0.1)} /><col style:width={pct(2.7)} />
						<col style:width={pct(1.1)} /><col style:width={pct(0.1)} /><col />
					</colgroup>
					<tbody>
						<tr>
							<td>Order ID</td><td class="c">:</td><td class="b">{o.orderId}</td>
							<td>Jenis Transaksi</td><td class="c">:</td><td>{o.jenisTransaksi}</td>
						</tr>
						<tr>
							<td>Tanggal PO</td><td class="c">:</td><td>{tgl(o.tgl)}</td>
							<td>Status PO</td><td class="c">:</td><td>{o.statusPo}</td>
						</tr>
						<tr>
							<td>Prinsipal</td><td class="c">:</td><td class="b">{o.namaPrinsipal}</td>
							<td>Customer</td><td class="c">:</td><td class="b">{o.customerName}</td>
						</tr>
					</tbody>
				</table>
				<div class="selesai">
					<div class="cap">Status Selesai</div>
					<div class="box">{o.statusSelesai ? '✓' : '✗'}</div>
				</div>
			</div>

			<table class="items">
				<colgroup>
					<col style:width={pct(1)} /><col style:width={pct(4.7)} /><col style:width={pct(0.6)} /><col style:width={pct(0.6)} /><col style:width={pct(0.59)} />
				</colgroup>
				<thead>
					<tr>
						<th rowspan="2" class="rb">Kode Barang</th>
						<th rowspan="2" class="lb rb">Nama Barang</th>
						<th colspan="3" class="bb">Qty</th>
					</tr>
					<tr>
						<th class="rb">PO</th>
						<th class="lb rb">Terima</th>
						<th>Sisa</th>
					</tr>
				</thead>
				<tbody>
					{#each o.items as it (it.id)}
						<tr class="line">
							<td>{it.stokId}</td>
							<td>{it.namaProduk}</td>
							<td class="r">{n0(it.qtyPo)}</td>
							<td class="r">{n0(it.qtyTerima)}</td>
							<td class="r">{n0(it.qtySisa)}</td>
						</tr>
					{/each}
					<tr class="sub">
						<td></td>
						<td class="r">Sub Total =</td>
						<td class="r">{n0(o.totals.qtyPo)}</td>
						<td class="r">{n0(o.totals.qtyTerima)}</td>
						<td class="r">{n0(o.totals.qtySisa)}</td>
					</tr>
				</tbody>
			</table>
		</section>
	{:else}
		<p class="empty">Tidak ada Purchase Order pada periode ini.</p>
	{/each}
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
		max-width: 210mm;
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
		width: 210mm;
		min-height: 297mm;
		margin: 0.75rem auto 2rem;
		padding: 10mm;
		background: #fff;
		font: 10pt Arial, Helvetica, sans-serif;
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.15);
	}
	h1 {
		margin: 0;
		text-align: center;
		font-size: 16pt;
		font-weight: bold;
	}
	.periode {
		margin: 0.5mm 0 10mm;
		text-align: center;
		font-size: 12pt;
		font-weight: bold;
	}
	/* One P.O: the group bands, boxed by the report's two vertical lines and the top line. */
	.po {
		border: 1px solid #000;
		border-bottom: 0;
		margin-bottom: 2.5mm;
		break-inside: avoid;
	}
	.head {
		position: relative;
		padding-top: 12.7mm;
	}
	.info {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
		margin-bottom: 2.5mm;
	}
	.info td {
		padding: 0 0.5mm;
		line-height: 5.08mm;
		vertical-align: top;
	}
	.info td.c {
		text-align: center;
		padding: 0;
	}
	.b {
		font-weight: bold;
	}
	.selesai {
		position: absolute;
		top: 2.54mm;
		right: 1.3%;
		width: 13.4%;
		text-align: center;
	}
	.selesai .cap {
		background: rgb(21 135 192);
		color: #fff;
		line-height: 5.08mm;
		border: 1px solid rgb(21 135 192);
	}
	.selesai .box {
		line-height: 5.08mm;
		border: 1px solid #000;
		border-top: 0;
		font-size: 11pt;
	}
	.items {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	.items th {
		background: rgb(21 135 192);
		color: #fff;
		font-weight: bold;
		text-align: center;
		padding: 0.5mm;
		line-height: 4.08mm;
	}
	.items th.rb {
		border-right: 1px solid #fff;
	}
	.items th.lb {
		border-left: 1px solid #fff;
	}
	.items th.bb {
		border-bottom: 1px solid #fff;
	}
	.items td {
		padding: 0.5mm;
		vertical-align: middle;
		overflow-wrap: anywhere;
	}
	.items tr.line td {
		font-size: 9pt;
		height: 7.62mm;
		border-bottom: 1px solid #000;
	}
	.items td.r {
		text-align: right;
		white-space: nowrap;
	}
	.items tr.sub td {
		font-weight: bold;
		height: 7.62mm;
		border-bottom: 1px solid #000;
	}
	.empty {
		text-align: center;
		color: #777;
		padding: 6mm 0;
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
			width: auto;
			min-height: 0;
			margin: 0;
			padding: 0;
			box-shadow: none;
		}
	}
</style>
