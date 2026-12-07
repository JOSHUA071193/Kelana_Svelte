<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';

	/**
	 * rpt_sales_daftar_SO.mrt: title and period, one header row, then per order (group on OrderID)
	 * its lines — the order totals (xTotal*) only on the order's first line — and a Sub Total row.
	 * Column widths are the report's, as shares of its 20.4-wide band; landscape.
	 */
	let { data } = $props();

	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};
	const n0 = (v: number) => v.toLocaleString('id-ID', { maximumFractionDigits: 0 });
	/** PPN: the report's own format, 2 decimals with a "," group separator. */
	const ppn = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	const n2 = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

	const COLS = [
		['Tgl', 0.8, ''],
		['No. Order', 1.5, ''],
		['Order Reff.', 1.4, ''],
		['PPN', 0.4, ''],
		['Nama Prinsipal', 2.5, ''],
		['Nama Produk', 3.7, ''],
		['Keterangan', 3.1, ''],
		['Harga Satuan', 0.9, 'c'],
		['Qty', 0.7, 'c'],
		['Bruto/item', 1.1, 'c'],
		['Total Qty', 0.9, 'c'],
		['Total Bruto', 1.2, 'c'],
		['Total Pot.', 1.1, 'c'],
		['Total Netto', 1.1, 'c']
	] as const;
	const BAND = COLS.reduce((a, c) => a + c[1], 0);

	// Prints itself in its own tab; inside the print-preview popup the popup's Print button does it.
	onMount(autoPrint);
</script>

<svelte:head>
	<title>Daftar Penjualan {tgl(data.range.dari)} s/d {tgl(data.range.sampai)}</title>
</svelte:head>

<div class="toolbar">
	<span>Daftar Penjualan · {data.orders.length} SO</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

<main class="sheet">
	<h1>DAFTAR PENJUALAN</h1>
	<p class="periode">PERIODE : {tgl(data.range.dari)} s/d {tgl(data.range.sampai)}</p>

	<table>
		<colgroup>
			{#each COLS as c (c[0])}<col style:width="{(c[1] / BAND) * 100}%" />{/each}
		</colgroup>
		<thead>
			<tr>
				{#each COLS as c (c[0])}<th class:c={c[2] === 'c'}>{c[0]}</th>{/each}
			</tr>
		</thead>
		{#each data.orders as o (o.soId)}
			<tbody>
				{#each o.lines as l, i (l.id)}
					<tr>
						<td>{tgl(l.tgl)}</td>
						<td>{l.orderId}</td>
						<td>{l.orderReff}</td>
						<td>{ppn(l.ppn)}</td>
						<td>{l.namaPrinsipal}</td>
						<td>{l.namaProduk}</td>
						<td>{l.keterangan}</td>
						<td class="r">{n2(l.hrgKecil)}</td>
						<td class="r">{n0(l.qty)}</td>
						<td class="r">{n0(l.kotor)}</td>
						<td class="r">{i === 0 ? n0(o.totals.qty) : n0(0)}</td>
						<td class="r">{i === 0 ? n0(o.totals.kotor) : n0(0)}</td>
						<td class="r">{i === 0 ? n0(o.totals.pot) : n0(0)}</td>
						<td class="r">{i === 0 ? n0(o.totals.netto) : n0(0)}</td>
					</tr>
				{/each}
				<tr class="sub">
					<td colspan="8" class="r">Sub Total</td>
					<td class="r">{n0(o.totals.qty)}</td>
					<td class="r">{n0(o.totals.kotor)}</td>
					<td class="r">{n0(o.totals.qty)}</td>
					<td class="r">{n0(o.totals.kotor)}</td>
					<td class="r">{n0(o.totals.pot)}</td>
					<td class="r">{n0(o.totals.netto)}</td>
				</tr>
				<tr class="gap"><td colspan="14"></td></tr>
			</tbody>
		{:else}
			<tbody><tr><td colspan="14" class="empty">Tidak ada Sales Order pada periode ini.</td></tr></tbody>
		{/each}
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
		max-width: 297mm;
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
		width: 297mm;
		min-height: 210mm;
		margin: 0.75rem auto 2rem;
		padding: 8mm 10mm;
		background: #fff;
		font: 9pt 'Times New Roman', Times, serif;
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.15);
	}
	h1,
	.periode {
		margin: 0;
		font-size: 12pt;
		font-weight: normal;
	}
	.periode {
		margin-bottom: 5mm;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	th {
		font-size: 10pt;
		font-weight: bold;
		text-align: left;
		border-bottom: 1px solid #000;
		padding: 0.6mm 0.8mm;
		white-space: nowrap;
		overflow: hidden;
	}
	th.c {
		text-align: center;
	}
	td {
		padding: 0.4mm 0.8mm;
		vertical-align: middle;
		overflow-wrap: anywhere;
	}
	td.r {
		text-align: right;
		white-space: nowrap;
	}
	/* GroupFooterBand1: a line above, each cell underlined, then the band's gap. */
	tr.sub td {
		font-weight: bold;
		border-top: 1px solid #000;
		border-bottom: 1px solid #000;
	}
	tr.gap td {
		height: 2.5mm;
		padding: 0;
	}
	tbody {
		break-inside: avoid;
	}
	.empty {
		text-align: center;
		color: #777;
		padding: 6mm 0;
	}
	@page {
		size: A4 landscape;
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
			width: auto;
			margin: 0;
			box-shadow: none;
		}
	}
</style>
