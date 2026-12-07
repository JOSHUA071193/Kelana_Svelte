<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';

	/**
	 * rpt_inv_KartuStok.mrt, A4 portrait (its letterhead band is disabled): (repeated on every page like the
	 * report's header bands) the title and period, Prinsipal / Kode Barang / Nama Barang beside the
	 * Kode / Nama Gudang box and Qty Awal, and the blue column header; the movements in alternating
	 * light-blue rows and a TOTAL row. Footer: Page N of M. Widths are the report's, in inches of 7.49.
	 */
	let { data } = $props();
	const head = $derived(data.head!);

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
	/** {0:dd MMM yy} */
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d} ${MONTHS[Number(m) - 1]} ${y.slice(2)}`;
	};
	const bulan = (ym: string) => {
		const [y, m] = ym.split('-');
		return `${MONTHS_LONG[Number(m) - 1]} ${y}`;
	};
	/** The report's number format: no decimals, "," between thousands. */
	const n0 = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 });

	const totalIn = $derived(data.rows.reduce((t, r) => t + r.qtyIn, 0));
	const totalOut = $derived(data.rows.reduce((t, r) => t + r.qtyOut, 0));

	const W = 7.49;
	const pct = (inch: number) => `${(inch / W) * 100}%`;

	// Page footer (PageFooterBand1) as a page margin box, so it repeats on every printed page.
	const pageCss =
		`<style>@page{size:A4 portrait;margin:10mm 10mm 16mm;` +
		`@bottom-left{content:"";border-top:1px solid #000}@bottom-center{content:"";border-top:1px solid #000}@bottom-right{content:"Page " counter(page) " of " counter(pages);font:10pt Arial,sans-serif;border-top:1px solid #000;vertical-align:top;padding-top:2mm}}</style>`;

	// Prints itself in its own tab; inside the print-preview popup the popup's Print button does it.
	onMount(autoPrint);
</script>

<svelte:head>
	<title>Kartu Stok {head.produkId} {bulan(data.pilihan.periode)}</title>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html pageCss}
</svelte:head>

<div class="toolbar">
	<span>Kartu Stok · {head.produkId} · {head.gudangId} · {bulan(data.pilihan.periode)}</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

<main class="sheet">
	<table class="card">
		<colgroup>
			<col style:width={pct(0.7)} /><col style:width={pct(1.5)} /><col style:width={pct(3.5)} />
			<col style:width={pct(0.6)} /><col style:width={pct(0.6)} /><col style:width={pct(0.59)} />
		</colgroup>
		<thead>
			<tr>
				<td colspan="6" class="intro">
					<h1>Kartu Stok Barang - Per Gudang</h1>
					<p class="periode">Periode : {bulan(data.pilihan.periode)}</p>
					<div class="ident">
						<table class="info">
							<colgroup><col style:width={pct(1)} /><col style:width={pct(0.1)} /><col /></colgroup>
							<tbody>
								<tr><td>Prinsipal</td><td class="c">:</td><td class="b">{head.namaPrinsipal}</td></tr>
								<tr><td>Kode Barang</td><td class="c">:</td><td class="b">{head.produkId}</td></tr>
								<tr><td>Nama Barang</td><td class="c">:</td><td class="b">{head.namaProduk}</td></tr>
							</tbody>
						</table>
						<div class="gudang">
							<table>
								<colgroup><col style:width="30.6%" /><col /></colgroup>
								<thead><tr><th>Kode</th><th class="lb">Nama Gudang</th></tr></thead>
								<tbody><tr><td class="c">{head.gudangId}</td><td>{head.namaGudang}</td></tr></tbody>
							</table>
							<p class="awal">Qty Awal : {n0(head.qtyAwal)}</p>
						</div>
					</div>
				</td>
			</tr>
			<tr class="cols">
				<th class="rb">Tanggal</th>
				<th class="lb rb">Order ID</th>
				<th class="lb rb">Keterangan</th>
				<th class="lb rb">Qty<br />Masuk</th>
				<th class="lb rb">Qty<br />Keluar</th>
				<th class="lb">Qty Akhir</th>
			</tr>
		</thead>
		<tbody>
			{#each data.rows as r, i (r.id)}
				<tr class="line" class:even={i % 2 === 1}>
					<td class="c">{tgl(r.tgl)}</td>
					<td>{r.orderId}</td>
					<td>{r.keterangan}</td>
					<td class="r">{n0(r.qtyIn)}</td>
					<td class="r">{n0(r.qtyOut)}</td>
					<td class="r">{n0(r.saldo)}</td>
				</tr>
			{:else}
				<tr class="line"><td colspan="6" class="c muted">Tidak ada transaksi pada periode ini.</td></tr>
			{/each}
			<tr class="total">
				<td></td>
				<td></td>
				<td class="r">TOTAL :</td>
				<td class="r">{n0(totalIn)}</td>
				<td class="r">{n0(totalOut)}</td>
				<td></td>
			</tr>
		</tbody>
	</table>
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
	table {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	.intro {
		padding: 0;
	}
	h1 {
		margin: 0;
		text-align: center;
		font-size: 16pt;
		font-weight: bold;
		line-height: 7.6mm;
	}
	.periode {
		margin: 0 0 5mm;
		text-align: center;
		font-size: 12pt;
		font-weight: bold;
		line-height: 5.08mm;
	}
	.ident {
		display: flex;
		align-items: flex-start;
		gap: 2.5mm;
		margin-bottom: 0;
	}
	.info {
		width: 64%;
	}
	.info td {
		padding: 0;
		line-height: 5.08mm;
		vertical-align: top;
	}
	.c {
		text-align: center;
	}
	.b {
		font-weight: bold;
	}
	.gudang {
		flex: 1;
	}
	.gudang th {
		background: rgb(21 135 192);
		color: #fff;
		font-weight: bold;
		text-align: center;
		line-height: 7.6mm;
		padding: 0;
	}
	.gudang td {
		border: 1px solid rgb(192 222 245);
		line-height: 7.6mm;
		padding: 0 1mm;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.awal {
		margin: 0;
		text-align: right;
		font-weight: bold;
		line-height: 7.6mm;
	}
	.cols th {
		background: rgb(21 135 192);
		color: #fff;
		font-weight: bold;
		text-align: center;
		line-height: 1.15;
		height: 10.16mm;
		padding: 0 0.5mm;
	}
	th.rb {
		border-right: 1px solid #fff;
	}
	th.lb {
		border-left: 1px solid #fff;
	}
	.line td {
		font-size: 9pt;
		height: 10.16mm;
		padding: 0 1mm;
		vertical-align: middle;
		overflow-wrap: anywhere;
	}
	/* The report's band styles: Odd rows (1st, 3rd, ...) white with a left, right and bottom edge;
	   Even rows light blue with only a right edge. No lines between the columns. */
	.line:not(.even) td {
		border-bottom: 1px solid rgb(192 222 245);
	}
	.line:not(.even) td:first-child {
		border-left: 1px solid rgb(192 222 245);
	}
	.line td:last-child {
		border-right: 1px solid rgb(192 222 245);
	}
	.line.even td {
		background: rgb(192 222 245);
	}
	td.r {
		text-align: right;
		white-space: nowrap;
	}
	.muted {
		color: #777;
	}
	.total td {
		font-weight: bold;
		height: 10.16mm;
		padding: 0 1mm;
		border-top: 1px solid rgb(192 222 245);
		border-bottom: 1px solid rgb(192 222 245);
	}
	.total td:first-child {
		border-left: 1px solid rgb(192 222 245);
	}
	.total td:last-child {
		border-right: 1px solid rgb(192 222 245);
	}
	tr {
		break-inside: avoid;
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
		.line td,
		.cols th,
		.gudang th {
			print-color-adjust: exact;
			-webkit-print-color-adjust: exact;
		}
	}
</style>
