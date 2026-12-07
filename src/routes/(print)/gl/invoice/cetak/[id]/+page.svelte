<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';

	/**
	 * rpt_fin_CetakInvoice.mrt, A4 portrait with 0.39in margins (a 7.49in band). On every page: the
	 * letterhead, INVOICE with the number and date, "Kepada Yth:" the customer, and the blue column
	 * header. One 0.3in row per item (prices before PPN), then the totals boxed on the right with
	 * the amount in words, and at the end the bank account and the signature.
	 *
	 * Fixed from the report: the PPN line shows the invoice's own rate (it said "PPn 11%" whatever the
	 * rate), and a Potongan line appears when the invoice has one and is taken off the subtotal (the
	 * report left the discount out, so Total + Ongkir overstated it). The signer is the name
	 * sp_rpt_fin_CetakInvoice set but never returned, so the report's {Direktur} printed blank.
	 */
	let { data } = $props();
	const inv = $derived(data.inv);

	const DIREKTUR = 'Vonny Mercy';
	const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
	/** {0:dd MMMM yyyy} */
	const tanggal = $derived.by(() => {
		const [y, m, d] = inv.tgl.split('-');
		return y ? `${d} ${MONTHS[Number(m) - 1]} ${y}` : '';
	});
	/** NumberFormat: no decimals, "," between thousands. */
	const num = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 });
	const pct = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 2 });

	const totals = $derived([
		{ label: 'Total', value: inv.totalKotor },
		...(inv.totalPotongan ? [{ label: 'Potongan', value: -inv.totalPotongan }] : []),
		{ label: 'Ongkir', value: inv.ongkir },
		{ label: inv.totalPotongan ? 'Total - Potongan + Ongkir' : 'Total + Ongkir', value: inv.totalKotor - inv.totalPotongan + inv.ongkir },
		{ label: `PPn ${pct(inv.ppn)}%`, value: inv.totalPpn }
	]);

	const pageCss = '<style>@page{size:8.27in 11.69in;margin:0.39in}</style>';

	onMount(autoPrint);
</script>

<svelte:head>
	<title>Invoice {inv.buktiId}</title>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html pageCss}
</svelte:head>

<div class="toolbar">
	<span>Invoice · {inv.buktiId} · {inv.customerName}</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

<main class="sheet">
	<table class="rpt">
		<colgroup>
			<col style="width: 0.3in" />
			<col style="width: 1in" />
			<col style="width: 3.6in" />
			<col style="width: 0.4in" />
			<col style="width: 1.1in" />
			<col style="width: 1.09in" />
		</colgroup>
		<thead>
			<tr>
				<th colspan="6" class="band"><img class="kop" src="/po-letterhead.png" alt="PT. Jaya Kelana Abadi" /></th>
			</tr>
			<tr>
				<th colspan="6" class="band">
					<div class="head">
						<div class="left">
							<div class="title">INVOICE</div>
							<div class="to">Kepada Yth:</div>
							<div class="cust">{inv.customerName}</div>
							<div class="cust">{inv.customerAddress}</div>
						</div>
						<div class="right">
							<span>Invoice No</span><span class="c">:</span><b>{inv.buktiId}</b>
							<span>Tanggal</span><span class="c">:</span><span>{tanggal}</span>
						</div>
					</div>
				</th>
			</tr>
			<tr class="cols">
				<th>No.</th>
				<th>No. Katalog</th>
				<th>Nama Barang</th>
				<th>Qty</th>
				<th>Harga Satuan</th>
				<th>Jumlah</th>
			</tr>
		</thead>
		<tbody class="items">
			{#each inv.lines as l, i (i)}
				<tr>
					<td class="t-c first">{i + 1}</td>
					<td class="t-c">{l.produkId}</td>
					<td>{l.namaProduk}</td>
					<td class="t-c">{num(l.qty)}</td>
					<td class="t-r">{num(l.hrg)}</td>
					<td class="t-r last">{num(l.qty * l.hrg)}</td>
				</tr>
			{/each}
		</tbody>
		<tbody class="foot">
			{#each totals as t, i (t.label)}
				<tr class={i === 0 ? 'top' : ''}>
					<td colspan="3" class="blank first"></td>
					<td colspan="2" class="box">{t.label}</td>
					<td class="box t-r">{num(t.value)}</td>
				</tr>
			{/each}
			<tr class="grand">
				<td colspan="3" class="blank first under"></td>
				<td colspan="2" class="box">Total setelah PPn</td>
				<td class="box t-r">{num(inv.totalNetto)}</td>
			</tr>
			<tr class="words">
				<td colspan="2" class="first"></td>
				<td colspan="4" class="last"><span class="lbl">Terbilang :</span>{inv.terbilang}</td>
			</tr>
		</tbody>
	</table>

	<section class="summary">
		<div class="bank">
			<span class="dot"></span>
			<div>
				Pembayaran dengan Transfer/Cheque/Bilyet Giro atas nama {inv.rekeningNama}<br />
				Nomor Rek : {inv.rekeningNo}<br />
				{inv.bank}
			</div>
		</div>
		<div class="sign">
			<div>Hormat kami,</div>
			<div class="name">{DIREKTUR}</div>
			<div class="role">Direktur</div>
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
		font: 10pt Arial, Helvetica, sans-serif;
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.15);
	}
	table.rpt {
		width: 7.49in;
		border-collapse: collapse;
		table-layout: fixed;
	}
	th,
	td {
		padding: 0 2px;
		vertical-align: middle;
		overflow-wrap: anywhere;
	}
	th.band {
		padding: 0;
		font-weight: normal;
		text-align: left;
	}
	.kop {
		display: block;
		width: 100%;
		height: 1.6in;
		object-fit: contain;
		border-bottom: 1px solid rgb(21 135 192);
		margin-bottom: 0.1in;
	}
	.head {
		display: flex;
		min-height: 1.4in;
	}
	.head .left {
		width: 4.9in;
	}
	.title {
		height: 0.4in;
		font-size: 16pt;
		font-weight: bold;
	}
	.to {
		margin-top: 0.2in;
		font-weight: bold;
	}
	.cust {
		min-height: 0.2in;
		font-weight: bold;
	}
	.head .right {
		display: grid;
		grid-template-columns: 0.9in 0.1in 1.59in;
		grid-auto-rows: 0.2in;
		align-content: start;
	}
	.head .right .c {
		text-align: center;
	}
	.cols th {
		height: 0.3in;
		background: rgb(21 135 192);
		color: #fff;
		font-weight: bold;
		text-align: center;
		border-left: 1px solid #fff;
	}
	.cols th:first-child {
		border-left: 0;
	}
	.items td {
		height: 0.3in;
		font-size: 9pt;
		border: 1px solid rgb(192 222 245);
	}
	.foot td {
		height: 0.3in;
		font-size: 9pt;
		font-weight: bold;
	}
	.foot .first {
		border-left: 1px solid rgb(192 222 245);
	}
	.foot .last,
	.foot .box:last-child {
		border-right: 1px solid rgb(192 222 245);
	}
	.foot .box {
		border: 1px solid rgb(192 222 245);
	}
	.foot .under {
		border-bottom: 1px solid rgb(192 222 245);
	}
	.foot .grand td {
		font-size: 10pt;
	}
	.foot .words td {
		height: 0.5in;
		vertical-align: bottom;
		padding-bottom: 0.1in;
		font-style: italic;
		border-bottom: 1px solid rgb(192 222 245);
	}
	.foot .words .lbl {
		display: inline-block;
		width: 0.7in;
	}
	.summary {
		position: relative;
		height: 2.4in;
		break-inside: avoid;
	}
	.bank {
		display: flex;
		gap: 0.1in;
		padding: 0.2in 0 0 0.15in;
		font-weight: bold;
		font-style: italic;
	}
	.dot {
		flex: none;
		width: 0.05in;
		height: 0.05in;
		margin-top: 0.05in;
		border-radius: 50%;
		background: #000;
	}
	.sign {
		position: absolute;
		left: 5.3in;
		top: 1.1in;
		width: 2.19in;
		text-align: center;
	}
	.sign .name {
		margin-top: 0.6in;
		font-weight: bold;
		text-decoration: underline;
	}
	.sign .role {
		font-weight: bold;
	}
	.t-c {
		text-align: center;
	}
	.t-r {
		text-align: right;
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
		.cols th,
		.dot,
		.kop {
			print-color-adjust: exact;
			-webkit-print-color-adjust: exact;
		}
	}
</style>
