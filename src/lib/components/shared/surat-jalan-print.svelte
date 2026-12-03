<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';

	/**
	 * The "SURAT JALAN" form shared by rpt_inv_CetakSJ_Pinjaman, rpt_inv_form_TukarGulingKeluar
	 * ("SURAT JALAN OUT") and rpt_inv_form_TukarGulingMasuk ("SURAT JALAN IN"), which are one layout:
	 * A4 portrait with 0.39in margins (7.49in wide), three copies — the original, then "COPY 1" and
	 * "COPY 2" watermarked behind — each with the letterhead, the underlined title and number, the
	 * recipient rows (label, ":" and value; `labelWidth` inches for the label), the numbered items
	 * (No. / Nama Barang / No. Katalog / Qty), the Catatan line, the date, the hand-over signatures
	 * and, where the report has it, the Ekspedisi line. Widths are the report's, in inches of 7.49.
	 */
	type Row = { label: string; value: string; bold?: boolean };
	let {
		title,
		docName,
		orderId,
		rows,
		labelWidth,
		lines,
		keterangan,
		ekspedisi = null
	}: {
		title: string;
		/** For the tab and toolbar, e.g. "Surat Jalan Pinjaman". */
		docName: string;
		orderId: string;
		rows: Row[];
		labelWidth: number;
		lines: { produkId: string; namaProduk: string; qty: number }[];
		keterangan: string;
		/** The "Ekspedisi : …" line; null where the report has none. */
		ekspedisi?: string | null;
	} = $props();

	const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
	/** {0:dd MMMM yyyy} of Today. */
	const today = (() => {
		const d = new Date();
		return `${String(d.getDate()).padStart(2, '0')} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
	})();
	const qty = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 });

	const W = 7.49;
	const pct = (inch: number) => `${(inch / W) * 100}%`;

	/** The report's three pages. */
	const COPIES = ['', 'COPY 1', 'COPY 2'];

	const pageCss = `<style>@page{size:A4 portrait;margin:0.39in}</style>`;

	// Prints itself in its own tab; inside the print-preview popup the popup's Print button does it.
	onMount(autoPrint);
</script>

<svelte:head>
	<title>{docName} {orderId}</title>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html pageCss}
</svelte:head>

<div class="toolbar">
	<span>{docName} · {orderId}</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

{#each COPIES as mark (mark)}
	<main class="sheet">
		{#if mark}<div class="watermark" aria-hidden="true">{mark}</div>{/if}
		<table class="rpt">
			<colgroup>
				<col style:width={pct(0.4)} /><col style:width={pct(5)} /><col style:width={pct(1.3)} /><col style:width={pct(0.79)} />
			</colgroup>
			<thead>
				<tr>
					<td colspan="4" class="intro">
						<img class="kop" src="/po-letterhead.png" alt="PT. Jaya Kelana Abadi" />
						<h1><u>{title}</u></h1>
						<p class="no">{orderId}</p>
						<table class="info">
							<colgroup><col style:width={pct(labelWidth)} /><col style:width={pct(0.1)} /><col /></colgroup>
							<tbody>
								{#each rows as r (r.label)}
									<tr><td class="b">{r.label}</td><td class="c b">:</td><td class={[r.bold !== false && 'b']}>{r.value}</td></tr>
								{/each}
							</tbody>
						</table>
					</td>
				</tr>
				<tr class="cols">
					<th>No.</th>
					<th class="lb">Nama Barang</th>
					<th class="lb">No. Katalog</th>
					<th class="lb">Qty</th>
				</tr>
			</thead>
			<tbody>
				{#each lines as l, i (i)}
					<tr class="line">
						<td class="c">{i + 1}</td>
						<td>{l.namaProduk}</td>
						<td class="c">{l.produkId}</td>
						<td class="c">{qty(l.qty)}</td>
					</tr>
				{/each}
			</tbody>
		</table>

		<section class="summary">
			<p class="catatan"><span class="lbl">Catatan</span><span class="sep">:</span><b><u>{keterangan}</u></b></p>
			<p class="kota">Jakarta, {today}</p>
			<div class="signs">
				<div class="sign">
					<div class="who">Yang menyerahkan,</div>
					<div class="line-sign"><span>(</span><span class="blank"></span><span>)</span></div>
				</div>
				<div class="sign">
					<div class="who">Yang menerima,</div>
					<div class="line-sign"><span>(</span><span class="blank"></span><span>)</span></div>
				</div>
			</div>
			{#if ekspedisi !== null}<p class="eks">Ekspedisi : {ekspedisi}</p>{/if}
		</section>
	</main>
{/each}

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
		position: relative;
		box-sizing: border-box;
		width: 210mm;
		min-height: 297mm;
		margin: 0.75rem auto 2rem;
		padding: 0.39in;
		background: #fff;
		font: 10pt Arial, Helvetica, sans-serif;
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.15);
		overflow: hidden;
	}
	/* The page watermark (Arial 100, black at 15/255, behind the content), at Stimulsoft's default 45°. */
	.watermark {
		position: absolute;
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%) rotate(-45deg);
		font: 100pt Arial, Helvetica, sans-serif;
		color: rgb(0 0 0 / 0.06);
		white-space: nowrap;
		pointer-events: none;
		z-index: 0;
	}
	.rpt,
	.summary {
		position: relative;
		z-index: 1;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	.intro {
		padding: 0;
	}
	.kop {
		display: block;
		width: 100%;
		height: 1.6in;
		object-fit: contain;
		border-bottom: 1px solid rgb(21 135 192);
		margin: 0 0 0.3in;
	}
	h1 {
		margin: 0;
		text-align: center;
		font-size: 16pt;
		font-weight: bold;
		line-height: 0.3in;
	}
	.no {
		margin: 0 0 0.2in;
		text-align: center;
		font-weight: bold;
		line-height: 0.2in;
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
	.cols th {
		background: rgb(21 135 192);
		color: #fff;
		font-weight: bold;
		text-align: center;
		height: 0.3in;
		padding: 0;
	}
	th.lb {
		border-left: 1px solid #fff;
	}
	.line td {
		font-size: 9pt;
		height: 0.3in;
		padding: 0 2px;
		vertical-align: middle;
		border: 1px solid rgb(21 135 192);
		border-top: 0;
		overflow-wrap: anywhere;
	}
	tr {
		break-inside: avoid;
	}
	.summary {
		margin-top: 0.4in;
		break-inside: avoid;
	}
	.catatan {
		display: flex;
		margin: 0.1in 0 0;
		line-height: 0.3in;
	}
	.catatan .lbl {
		width: 0.6in;
	}
	.catatan .sep {
		width: 0.1in;
		text-align: center;
	}
	.catatan b {
		flex: 1;
	}
	.kota {
		margin: 0.39in 0 0;
		line-height: 0.2in;
	}
	.signs {
		display: flex;
		justify-content: space-between;
		margin-top: 0.1in;
	}
	.sign {
		width: 2.6in;
	}
	.who {
		height: 0.9in;
		text-align: center;
		font-weight: bold;
	}
	.line-sign {
		display: flex;
		align-items: flex-end;
		height: 0.4in;
	}
	.line-sign .blank {
		flex: 1;
		height: 100%;
		border-bottom: 1px solid #000;
	}
	.eks {
		margin: 0.2in 0 0;
		font-weight: bold;
		line-height: 0.3in;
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
			overflow: visible;
			break-after: page;
		}
		.sheet:last-of-type {
			break-after: auto;
		}
		.cols th,
		.kop {
			print-color-adjust: exact;
			-webkit-print-color-adjust: exact;
		}
	}
</style>
