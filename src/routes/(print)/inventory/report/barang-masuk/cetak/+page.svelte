<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';

	/**
	 * rpt_inv_daftar_LBM2.mrt, A4 portrait: the title (its letterhead band is disabled), then per
	 * receipt (group on OrderID) a boxed block — Order ID / Tgl Terima / Gudang Terima / Customer
	 * beside No. PO / Tgl PO / SJ Supplier / Supplier, the blue Kode Barang / Nama Barang / Qty
	 * header, its items and a Sub Total row. Footer: the print time and Page N of M. Widths are the
	 * report's, in inches of 7.49.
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
	<title>Laporan Barang Masuk {bulan(data.periode)}</title>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html pageCss}
</svelte:head>

<div class="toolbar">
	<span>Laporan Barang Masuk · {bulan(data.periode)} · {data.receipts.length} LBM</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

<main class="sheet">
	<h1>Laporan Barang Masuk</h1>

	{#each data.receipts as r (r.id)}
		<section class="lbm">
			<table class="info">
				<colgroup>
					<col style:width={pct(1.1)} /><col style:width={pct(0.1)} /><col style:width={pct(2.6)} />
					<col style:width={pct(1.1)} /><col style:width={pct(0.1)} /><col />
				</colgroup>
				<tbody>
					<tr>
						<td>Order ID</td><td class="c">:</td><td class="b">{r.orderId}</td>
						<td>No. PO</td><td class="c">:</td><td class="b">{r.noPo}</td>
					</tr>
					<tr>
						<td>Tgl Terima</td><td class="c">:</td><td>{tgl(r.tglTerima)}</td>
						<td>Tgl PO</td><td class="c">:</td><td>{tgl(r.tglPo)}</td>
					</tr>
					<tr>
						<td>Gudang Terima</td><td class="c">:</td><td class="b">{r.namaGudang}</td>
						<td>SJ Supplier</td><td class="c">:</td><td>{r.sjSupplier}</td>
					</tr>
					<tr>
						<td>Customer</td><td class="c">:</td><td class="b">{r.customerName}</td>
						<td>Supplier</td><td class="c">:</td><td class="b">{r.namaSupplier}</td>
					</tr>
				</tbody>
			</table>

			<table class="items">
				<colgroup>
					<col style:width={pct(1.2)} /><col style:width={pct(5.3)} /><col style:width={pct(0.99)} />
				</colgroup>
				<thead>
					<tr>
						<th class="rb">Kode Barang</th>
						<th class="lb rb">Nama Barang</th>
						<th>Qty</th>
					</tr>
				</thead>
				<tbody>
					{#each r.items as it (it.id)}
						<tr class="line">
							<td>{it.stokId}</td>
							<td>{it.namaProduk}</td>
							<td class="r">{n0(it.qty)}</td>
						</tr>
					{/each}
					<tr class="sub">
						<td></td>
						<td class="r">Sub Total =</td>
						<td class="r">{n0(r.totalQty)}</td>
					</tr>
				</tbody>
			</table>
		</section>
	{:else}
		<p class="empty">Tidak ada barang masuk pada periode ini.</p>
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
		margin: 0 0 10mm;
		text-align: center;
		font-size: 16pt;
		font-weight: bold;
	}
	/* One receipt: the group bands, boxed by the report's two vertical lines and the top line. */
	.lbm {
		border: 1px solid #000;
		border-bottom: 0;
		margin-bottom: 2.5mm;
		break-inside: avoid;
	}
	.info {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
		margin: 2.54mm 0 2.5mm;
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
		line-height: 6.6mm;
	}
	.items th.rb {
		border-right: 1px solid #fff;
	}
	.items th.lb {
		border-left: 1px solid #fff;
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
