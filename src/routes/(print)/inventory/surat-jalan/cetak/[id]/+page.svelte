<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';

	/**
	 * rpt_inv_CetakSJ.mrt, A4 portrait with 0.39in margins (7.49in wide): three copies — the
	 * original, then "COPY 1" and "COPY 2" watermarked behind — each with the letterhead, the
	 * SURAT JALAN title and recipient, the numbered items, the Catatan box and the hand-over
	 * signatures. Widths are the report's, in inches of 7.49.
	 */
	let { data } = $props();
	const sj = $derived(data.sj);

	const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
	/** {0:dd MMMM yyyy} of Today. */
	const today = (() => {
		const d = new Date();
		return `${String(d.getDate()).padStart(2, '0')} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
	})();
	const qty = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 });

	const W = 7.49;
	const pct = (inch: number) => `${(inch / W) * 100}%`;

	/** The report's three pages; only the original centres the catalogue number. */
	const COPIES = [
		{ mark: '', centerKatalog: true },
		{ mark: 'COPY 1', centerKatalog: false },
		{ mark: 'COPY 2', centerKatalog: false }
	];

	const pageCss = `<style>@page{size:A4 portrait;margin:0.39in}</style>`;

	// Prints itself in its own tab; inside the print-preview popup the popup's Print button does it.
	onMount(autoPrint);
</script>

<svelte:head>
	<title>Surat Jalan {sj.orderId}</title>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html pageCss}
</svelte:head>

<div class="toolbar">
	<span>Surat Jalan · {sj.orderId}</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

{#each COPIES as copy (copy.mark)}
	<main class="sheet">
		{#if copy.mark}<div class="watermark" aria-hidden="true">{copy.mark}</div>{/if}
		<table class="rpt">
			<colgroup>
				<col style:width={pct(0.4)} /><col style:width={pct(5)} /><col style:width={pct(1.3)} /><col style:width={pct(0.79)} />
			</colgroup>
			<thead>
				<tr>
					<td colspan="4" class="intro">
						<img class="kop" src="/po-letterhead.png" alt="PT. Jaya Kelana Abadi" />
						<h1><u>SURAT JALAN</u></h1>
						<p class="no">{sj.orderId}</p>
						<table class="info">
							<colgroup><col style:width={pct(1.5)} /><col style:width={pct(0.1)} /><col /></colgroup>
							<tbody>
								<tr><td class="b">Ditunjukan Kepada</td><td class="c b">:</td><td class="b">{sj.customerName}</td></tr>
								<tr><td class="b">Alamat</td><td class="c b">:</td><td>{sj.alamat}</td></tr>
								<tr><td class="b">Up</td><td class="c b">:</td><td class="b">{sj.cp1}</td></tr>
								<tr><td class="b">No. Telp / HP</td><td class="c b">:</td><td class="b">{sj.noHp}</td></tr>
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
				{#each sj.lines as l, i (i)}
					<tr class="line">
						<td class="c">{i + 1}</td>
						<td>{l.namaProduk}</td>
						<td class:c={copy.centerKatalog}>{l.produkId}</td>
						<td class="c">{qty(l.qty)}</td>
					</tr>
				{/each}
				<tr class="catatan">
					<td colspan="4">
						<b>Catatan : </b>
						<ul>
							<li>Barang yang sudah dibeli tidak dapat dibatalkan atau di kembalikan.</li>
							<li>Barang dikirim pada hari dan jam kerja. (Senin – Jum’at / jam : 10’00 – 14’00)</li>
							<li>Barang harus diturunkan dan di letakkan oleh pihak kargo sesuai arahan dari penerima.</li>
						</ul>
					</td>
				</tr>
			</tbody>
		</table>

		<section class="summary">
			<p class="kirim">
				Bersama ini kami kirimkan <u><b>{sj.keterangan}</b></u> alat peraga kesehatan dalam keadaan baik<br />
				Mohon apabila barang telah diterima kami dapat diinformasikan kembali
			</p>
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
			<p class="eks">Ekspedisi : {sj.namaEkspedisi}</p>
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
	.catatan td {
		border: 1px solid rgb(21 135 192);
		border-top: 0;
		padding: 2px 4px;
		font-size: 10pt;
	}
	.catatan ul {
		margin: 0;
		padding-left: 1.6em;
	}
	tr {
		break-inside: avoid;
	}
	.summary {
		margin-top: 0.4in;
		break-inside: avoid;
	}
	.kirim {
		margin: 0.09in 0.37in 0;
		text-align: center;
		line-height: 1.25;
	}
	.kota {
		margin: 0.3in 0 0;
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
