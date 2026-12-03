<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';

	/**
	 * rpt_inv_form_MutasiInOut.mrt, A4 portrait with 0.39in margins (7.49in wide). The letterhead band is
	 * disabled in the report, so no kop. Repeated on every page like the header band: the "Mutasi
	 * Antar Gudang" title with Tanggal / Dari Gudang / Ke Gudang / No. Faktur / Keterangan, and the
	 * blue column header. Then the items sorted by Nama Barang (the data band's sort), numbered, in
	 * alternating light-blue rows, and the boxed TOTAL. Footer: Page N of M.
	 * Widths are the report's, in inches of 7.49.
	 */
	let { data } = $props();
	const mt = $derived(data.mt);

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	/** {0:dd MMM yyyy} */
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d} ${MONTHS[Number(m) - 1]} ${y}`;
	};
	const qty = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 });
	const lines = $derived([...mt.lines].sort((a, b) => a.namaProduk.localeCompare(b.namaProduk)));
	const total = $derived(lines.reduce((t, l) => t + l.qty, 0));

	const W = 7.49;
	const pct = (inch: number) => `${(inch / W) * 100}%`;

	// Page footer (PageFooterBand1) as a page margin box, so it repeats on every printed page.
	const pageCss =
		`<style>@page{size:A4 portrait;margin:0.39in 0.39in 0.7in;` +
		`@bottom-left{content:"";border-top:1px solid #000}@bottom-center{content:"";border-top:1px solid #000}@bottom-right{content:"Page " counter(page) " of " counter(pages);font:10pt Arial,sans-serif;border-top:1px solid #000;vertical-align:top;padding-top:2mm}}</style>`;

	// Prints itself in its own tab; inside the print-preview popup the popup's Print button does it.
	onMount(autoPrint);
</script>

<svelte:head>
	<title>Mutasi Antar Gudang {mt.orderId}</title>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html pageCss}
</svelte:head>

<div class="toolbar">
	<span>Mutasi Antar Gudang · {mt.orderId}</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

<main class="sheet">
	<table class="rpt">
		<colgroup>
			<col style:width={pct(0.3)} /><col style:width={pct(1)} /><col style:width={pct(5.5)} /><col style:width={pct(0.69)} />
		</colgroup>
		<thead>
			<tr>
				<td colspan="4" class="intro">
					<h1>Mutasi Antar Gudang</h1>
					<table class="info">
						<colgroup><col style:width={pct(1)} /><col style:width={pct(0.1)} /><col /></colgroup>
						<tbody>
							<tr><td>Tanggal</td><td class="c b">:</td><td class="b">{tgl(mt.tgl)}</td></tr>
							<tr><td>Dari Gudang</td><td class="c b">:</td><td class="b">{mt.namaGudangAsal}</td></tr>
							<tr><td>Ke Gudang</td><td class="c b">:</td><td class="b">{mt.namaGudangTujuan}</td></tr>
							<tr><td>No. Faktur</td><td class="c b">:</td><td class="b">{mt.orderId}</td></tr>
							<tr><td>Keterangan</td><td class="c b">:</td><td class="b">{mt.keterangan}</td></tr>
						</tbody>
					</table>
				</td>
			</tr>
			<tr class="cols">
				<th class="rb">No.</th>
				<th class="rb">Kode Barang</th>
				<th class="lb rb">Nama Barang</th>
				<th class="lb rb">Qty</th>
			</tr>
		</thead>
		<tbody>
			{#each lines as l, i (i)}
				<tr class="line" class:even={i % 2 === 1}>
					<td class="c">{i + 1}</td>
					<td class="c">{l.produkId}</td>
					<td>{l.namaProduk}</td>
					<td class="r">{qty(l.qty)}</td>
				</tr>
			{/each}
			<tr class="total">
				<td></td>
				<td></td>
				<td class="r">TOTAL :</td>
				<td class="r">{qty(total)}</td>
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
		padding: 0.39in;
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
		margin: 0 0 0.2in;
		text-align: center;
		font-size: 16pt;
		font-weight: bold;
		line-height: 0.3in;
	}
	.info {
		margin-bottom: 0.1in;
	}
	.info td {
		padding: 0;
		line-height: 0.2in;
		vertical-align: top;
	}
	.c {
		text-align: center;
	}
	.b {
		font-weight: bold;
	}
	.r {
		text-align: right;
		white-space: nowrap;
	}
	.cols th {
		background: rgb(21 135 192);
		color: #fff;
		font-weight: bold;
		text-align: center;
		height: 0.3in;
		padding: 0;
	}
	th.rb {
		border-right: 1px solid #fff;
	}
	th.lb {
		border-left: 1px solid #fff;
	}
	.line td {
		font-size: 9pt;
		height: 0.3in;
		padding: 0 2px;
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
	.total td {
		font-weight: bold;
		height: 0.4in;
		padding: 0 2px;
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
		.cols th {
			print-color-adjust: exact;
			-webkit-print-color-adjust: exact;
		}
	}
</style>
