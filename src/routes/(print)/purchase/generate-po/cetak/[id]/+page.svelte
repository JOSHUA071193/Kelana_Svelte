<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';

	/**
	 * rpt_pur_cetak_PO.mrt, Letter portrait: the member's letterhead (logo, name, address, Telp,
	 * Email, NPWP, Fax), PURCHASE ORDER with P.O NO. / DATE, the TO (supplier) and SHIP TO (member)
	 * boxes, then No. / ITEM# / DESCRIPTION / BRAND / QTY. The letterhead and the header band repeat
	 * on every printed page (they sit in the table head). Widths are the report's, in inches of 7.72.
	 */
	let { data } = $props();
	const po = $derived(data.po);

	const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
	/** {0:MMMM dd, yyyy} */
	const tanggal = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${MONTHS_LONG[Number(m) - 1]} ${d}, ${y}`;
	};
	const n0 = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 });

	const W = 7.72;
	const pct = (inch: number) => `${(inch / W) * 100}%`;

	// Prints itself in its own tab; inside the print-preview popup the popup's Print button does it.
	onMount(autoPrint);
</script>

<svelte:head>
	<title>Purchase Order {po.orderId}</title>
</svelte:head>

<div class="toolbar">
	<span>Purchase Order {po.orderId}</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

<main class="sheet">
	<table class="doc">
		<colgroup>
			<col style:width={pct(0.3)} /><col style:width={pct(0.9)} /><col style:width={pct(4.2)} /><col style:width={pct(1.6)} /><col style:width={pct(0.72)} />
		</colgroup>
		<thead>
			<tr>
				<td colspan="5" class="band">
					<!-- PageHeaderBand1 -->
					<div class="letterhead">
						<img src="/images/logo.png" alt="" />
						<div>
							<div class="member">{po.memberName}</div>
							<div class="addr">
								{po.address}<br />
								Telp&nbsp;: &nbsp;{po.telp} &emsp; Email&nbsp;: &nbsp;<a href="mailto:jkai_id@jayakelana.id">jkai_id@jayakelana.id</a> &emsp; NPWP&nbsp;: &nbsp;{po.npwp}
								&emsp; FAX&nbsp;: &nbsp;{po.fax}
							</div>
						</div>
					</div>
					<!-- Headersp_report -->
					<div class="title-row">
						<div class="title">PURCHASE ORDER</div>
						<div class="no">
							<div><span class="k">P.O NO.</span>:&nbsp;<b>{po.orderId}</b></div>
							<div><span class="k">DATE</span>:&nbsp;{tanggal(po.tgl)}</div>
						</div>
					</div>
					<div class="parties">
						<div class="party">
							<div class="cap">TO :</div>
							<div class="body"><b>{po.namaSupplier}</b><br />{po.alamatSupplier}</div>
						</div>
						<div class="party">
							<div class="cap">SHIP TO :</div>
							<div class="body">
								<b>{po.memberName}</b><br />
								{po.address}<br />
								TELP&nbsp;&nbsp;&nbsp;:&nbsp;{po.telp}<br />
								NPWP&nbsp;:&nbsp;{po.npwp}<br />
								FAX&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;:&nbsp;{po.fax}
							</div>
						</div>
					</div>
				</td>
			</tr>
			<tr class="cols">
				<th class="rb">No.</th>
				<th class="lb">ITEM#</th>
				<th class="lb">DESCRIPTION</th>
				<th class="lb">BRAND</th>
				<th class="lb">QTY</th>
			</tr>
		</thead>
		<tbody>
			{#each po.lines as l, i (i)}
				<tr class="line">
					<td class="c">{i + 1}</td>
					<td class="c">{l.stokId}</td>
					<td>{l.namaProduk}</td>
					<td class="c">{l.brand}</td>
					<td class="c">{n0(l.qty)}</td>
				</tr>
			{:else}
				<tr><td colspan="5" class="empty">P.O ini tidak punya barang.</td></tr>
			{/each}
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
		max-width: 8.5in;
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
		width: 8.5in;
		min-height: 11in;
		margin: 0.75rem auto 2rem;
		padding: 0.39in;
		background: #fff;
		font: 10pt Arial, Helvetica, sans-serif;
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.15);
		-webkit-print-color-adjust: exact;
		print-color-adjust: exact;
	}
	.doc {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	.band {
		padding: 0;
	}
	.letterhead {
		display: flex;
		gap: 0.1in;
		padding-top: 0.2in;
		padding-bottom: 0.08in;
		border-bottom: 1px solid #000;
		margin-bottom: 0.3in;
	}
	.letterhead img {
		width: 0.5in;
		height: 0.5in;
		object-fit: contain;
	}
	.member {
		color: rgb(21 135 192);
		font: bold 11pt Arial, sans-serif;
		margin-top: 0.1in;
	}
	.addr {
		font-size: 9pt;
		line-height: 1.15;
	}
	.addr a {
		color: inherit;
	}
	.title-row {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
	}
	.title {
		font: bold 16pt Arial, sans-serif;
		margin-top: 0.2in;
	}
	.no {
		width: 29.8%;
		line-height: 0.2in;
	}
	.no .k {
		display: inline-block;
		width: 0.75in;
	}
	.parties {
		display: flex;
		justify-content: space-between;
		margin-top: 0.1in;
		margin-bottom: 0.1in;
	}
	.party {
		width: 41.5%;
	}
	.party .cap {
		background: linear-gradient(to right, rgb(21 135 192), transparent);
		color: #fff;
		font-weight: bold;
		line-height: 0.3in;
		padding-left: 10px;
	}
	.party .body {
		font-size: 9pt;
		line-height: 1.15;
		padding: 0.04in 0;
		min-height: 0.72in;
	}
	.cols th {
		background: rgb(21 135 192);
		color: #fff;
		font-weight: bold;
		text-align: center;
		height: 0.3in;
		padding: 0 2px;
	}
	.cols th.lb {
		border-left: 1px solid #fff;
	}
	.cols th.rb {
		border-right: 1px solid #fff;
	}
	.line td {
		font-size: 9pt;
		height: 0.3in;
		padding: 0 2px;
		vertical-align: middle;
		overflow-wrap: anywhere;
	}
	.line td.c {
		text-align: center;
	}
	/* The data band's Odd / Even styles (Line 1, 3, … odd): odd rows white with light-grey left,
	   right and bottom lines; even rows filled light grey. */
	.line:nth-child(odd) td {
		background: #fff;
		border-bottom: 1px solid rgb(240 241 249);
	}
	.line:nth-child(odd) td:first-child {
		border-left: 1px solid rgb(240 241 249);
	}
	.line:nth-child(odd) td:last-child {
		border-right: 1px solid rgb(240 241 249);
	}
	.line:nth-child(even) td {
		background: rgb(240 241 249);
	}
	.line td {
		-webkit-print-color-adjust: exact;
		print-color-adjust: exact;
	}
	.empty {
		text-align: center;
		color: #777;
		padding: 6mm 0;
	}
	@page {
		size: letter portrait;
		margin: 0.39in;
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
		.line {
			break-inside: avoid;
		}
	}
</style>
