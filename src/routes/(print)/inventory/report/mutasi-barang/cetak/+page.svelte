<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';
	import type { MutasiRow } from '$lib/types/report-inventory';

	/**
	 * rpt_inv_MutasiSaldo.mrt, A4 portrait (its letterhead band is disabled): repeated on every page
	 * like the report's header band, the title, period, Kode / Nama Gudang and the blue column
	 * header; then per prinsipal a boxed name row, its products by name in alternating rows and a
	 * SUB TOTAL; at the end a GRAND TOTAL. Footer: Page N of M. Widths are the report's, in inches
	 * of 7.49.
	 */
	let { data } = $props();

	const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
	const bulan = (ym: string) => {
		const [y, m] = ym.split('-');
		return `${MONTHS_LONG[Number(m) - 1]} ${y}`;
	};
	/** The report's number format: no decimals, "," between thousands. */
	const n0 = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 });

	type Sum = { awal: number; masuk: number; keluar: number; akhir: number };
	const sum = (rows: MutasiRow[]): Sum =>
		rows.reduce((t, r) => ({ awal: t.awal + r.qtyAwal, masuk: t.masuk + r.qtyMasuk, keluar: t.keluar + r.qtyKeluar, akhir: t.akhir + r.qtyAkhir }), {
			awal: 0,
			masuk: 0,
			keluar: 0,
			akhir: 0
		});

	/** GroupHeaderBand1 on NamaPrinsipal; the rows already come sorted by prinsipal, then product name. */
	const groups = $derived.by(() => {
		const out: { name: string; rows: MutasiRow[]; total: Sum }[] = [];
		for (const r of data.rows) {
			const last = out.at(-1);
			if (last && last.name === r.namaPrinsipal) last.rows.push(r);
			else out.push({ name: r.namaPrinsipal, rows: [r], total: sum([]) });
		}
		for (const g of out) g.total = sum(g.rows);
		return out;
	});
	const grand = $derived(sum(data.rows));

	const W = 7.49;
	const pct = (inch: number) => `${(inch / W) * 100}%`;

	// Page footer (PageFooterBand1) as page margin boxes, so it repeats on every printed page.
	const pageCss =
		`<style>@page{size:A4 portrait;margin:10mm 10mm 16mm;` +
		`@bottom-left{content:"";border-top:1px solid #000}@bottom-center{content:"";border-top:1px solid #000}` +
		`@bottom-right{content:"Page " counter(page) " of " counter(pages);font:10pt Arial,sans-serif;border-top:1px solid #000;vertical-align:top;padding-top:2mm}}</style>`;

	// Prints itself in its own tab; inside the print-preview popup the popup's Print button does it.
	onMount(autoPrint);
</script>

<svelte:head>
	<title>Mutasi Stok {data.pilihan.gudangId} {bulan(data.pilihan.periode)}</title>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html pageCss}
</svelte:head>

<div class="toolbar">
	<span>Mutasi Stok · {data.pilihan.gudangId} · {bulan(data.pilihan.periode)}</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

<main class="sheet">
	<table class="rpt">
		<colgroup>
			<col style:width={pct(1)} /><col style:width={pct(3.7)} /><col style:width={pct(0.7)} />
			<col style:width={pct(0.7)} /><col style:width={pct(0.7)} /><col style:width={pct(0.69)} />
		</colgroup>
		<thead>
			<tr>
				<td colspan="6" class="intro">
					<h1>Mutasi Stok</h1>
					<p class="periode">Periode : {bulan(data.pilihan.periode)}</p>
					<table class="info">
						<colgroup><col style:width={pct(1)} /><col style:width={pct(0.1)} /><col /></colgroup>
						<tbody>
							<tr><td>Kode Gudang</td><td class="c b">:</td><td class="b">{data.pilihan.gudangId}</td></tr>
							<tr><td>Nama Gudang</td><td class="c b">:</td><td class="b">{data.namaGudang}</td></tr>
						</tbody>
					</table>
				</td>
			</tr>
			<tr class="cols">
				<th class="rb">Kode Barang</th>
				<th class="lb rb">Nama Barang</th>
				<th class="lb rb">Qty<br />Awal</th>
				<th class="lb rb">Qty<br />Masuk</th>
				<th class="lb rb">Qty<br />Keluar</th>
				<th class="lb">Qty<br />Akhir</th>
			</tr>
		</thead>
		{#each groups as g, gi (gi)}
			<tbody class="group">
				<tr class="ghead"><td colspan="6">{g.name}</td></tr>
				{#each g.rows as r, i (r.id)}
					<tr class="line" class:even={i % 2 === 1}>
						<td class="c">{r.produkId}</td>
						<td>{r.namaProduk}</td>
						<td class="r">{n0(r.qtyAwal)}</td>
						<td class="r">{n0(r.qtyMasuk)}</td>
						<td class="r">{n0(r.qtyKeluar)}</td>
						<td class="r">{n0(r.qtyAkhir)}</td>
					</tr>
				{/each}
				<tr class="sub">
					<td></td>
					<td class="r">SUB TOTAL :</td>
					<td class="r">{n0(g.total.awal)}</td>
					<td class="r">{n0(g.total.masuk)}</td>
					<td class="r">{n0(g.total.keluar)}</td>
					<td class="r">{n0(g.total.akhir)}</td>
				</tr>
			</tbody>
		{:else}
			<tbody><tr class="line"><td colspan="6" class="c muted">Tidak ada barang.</td></tr></tbody>
		{/each}
		<tbody>
			<tr class="grand">
				<td></td>
				<td class="r">GRAND TOTAL :</td>
				<td class="r">{n0(grand.awal)}</td>
				<td class="r">{n0(grand.masuk)}</td>
				<td class="r">{n0(grand.keluar)}</td>
				<td class="r">{n0(grand.akhir)}</td>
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
		line-height: 7.62mm;
	}
	.periode {
		margin: 0 0 5.08mm;
		text-align: center;
		font-size: 12pt;
		font-weight: bold;
		line-height: 5.08mm;
	}
	/* Kode / Nama Gudang: label 1", colon 0.1", value 3.6" — the info block is 4.7" wide. */
	.info {
		width: 62.75%;
		margin-bottom: 2.54mm;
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
	.ghead td {
		height: 7.62mm;
		padding: 0 1mm;
		font-weight: bold;
		border: 1px solid rgb(192 222 245);
	}
	.line td {
		font-size: 9pt;
		height: 7.62mm;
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
	/* GroupFooterBand1: top and bottom edges, the outer cells closing the left and right. */
	.sub td {
		font-weight: bold;
		height: 10.16mm;
		padding: 0 1mm;
		border-top: 1px solid rgb(192 222 245);
		border-bottom: 1px solid rgb(192 222 245);
	}
	.sub td:first-child {
		border-left: 1px solid rgb(192 222 245);
	}
	.sub td:last-child {
		border-right: 1px solid rgb(192 222 245);
	}
	/* Footersp_report: a box all round. */
	.grand td {
		font-weight: bold;
		height: 10.16mm;
		padding: 0 1mm;
		border-top: 1px solid rgb(192 222 245);
		border-bottom: 1px solid rgb(192 222 245);
	}
	.grand td:first-child {
		border-left: 1px solid rgb(192 222 245);
	}
	.grand td:last-child {
		border-right: 1px solid rgb(192 222 245);
	}
	tr {
		break-inside: avoid;
	}
	.ghead {
		break-after: avoid;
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
