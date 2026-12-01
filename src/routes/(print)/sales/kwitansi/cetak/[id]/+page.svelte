<script lang="ts">
	import { onMount } from 'svelte';
	import Printer from '@lucide/svelte/icons/printer';

	let { data } = $props();
	const kw = $derived(data.kw);
	const rupiah = (v: number) => v.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

	onMount(() => {
		// Let the fonts settle before the print dialog takes the snapshot.
		const t = setTimeout(() => window.print(), 300);
		return () => clearTimeout(t);
	});
</script>

<svelte:head>
	<title>Kuitansi {kw.buktiId}</title>
</svelte:head>

<div class="toolbar">
	<span>Kuitansi {kw.buktiId} · Form {data.form}</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

<main class="sheet">
	<header>
		<div class="member">{kw.memberName}</div>
		<h1>KUITANSI</h1>
		<div class="no">No. : {kw.buktiId}</div>
	</header>

	<table class="body">
		<tbody>
			<tr>
				<th>Sudah diterima dari</th>
				<td class="colon">:</td>
				<td class="value strong">{kw.namaPenerima}</td>
			</tr>
			<tr>
				<th>Banyaknya uang</th>
				<td class="colon">:</td>
				<td class="value terbilang">{kw.terbilang}</td>
			</tr>
			<tr>
				<th>Untuk pembayaran</th>
				<td class="colon">:</td>
				<td class="value keterangan">{kw.keterangan}</td>
			</tr>
		</tbody>
	</table>

	<section class="foot">
		<div class="left">
			<div class="amount"><span>Rp</span><b>{rupiah(kw.totalNetto)}</b></div>
			{#if data.form === 1}
				<table class="bank">
					<tbody>
						<tr><th>NPWP</th><td>:</td><td>{kw.npwp}</td></tr>
						<tr><th>Bank</th><td>:</td><td>{kw.bank}</td></tr>
						<tr><th>No. Rekening</th><td>:</td><td>{kw.rekeningNo}</td></tr>
						<tr><th>Atas Nama</th><td>:</td><td>{kw.rekeningNama}</td></tr>
					</tbody>
				</table>
			{/if}
		</div>
		<div class="sign">
			<div>Jakarta, {kw.tgl}</div>
			<div class="space"></div>
			<div class="name">{kw.ttd}</div>
			<div>Direktur</div>
		</div>
	</section>
</main>

<style>
	:global(html),
	:global(body) {
		background: #f3f4f6 !important;
		color: #111 !important;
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
		min-height: 140mm;
		margin: 0.75rem auto 2rem;
		padding: 14mm 16mm;
		background: #fff;
		font: 11pt 'Times New Roman', Times, serif;
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.15);
	}
	header {
		text-align: center;
		border-bottom: 2px solid #111;
		padding-bottom: 4mm;
		margin-bottom: 7mm;
	}
	.member {
		font-weight: bold;
		font-size: 13pt;
		text-align: left;
	}
	h1 {
		margin: 3mm 0 1mm;
		font-size: 20pt;
		letter-spacing: 0.3em;
		text-decoration: underline;
	}
	.no {
		font-size: 11pt;
	}
	.body {
		width: 100%;
		border-collapse: collapse;
	}
	.body th {
		width: 42mm;
		padding: 2.5mm 0;
		text-align: left;
		font-weight: normal;
		vertical-align: top;
	}
	.colon {
		width: 5mm;
		vertical-align: top;
		padding: 2.5mm 0;
	}
	.value {
		padding: 2.5mm 0;
		border-bottom: 1px dotted #777;
		vertical-align: top;
	}
	.strong {
		font-weight: bold;
	}
	.terbilang {
		font-style: italic;
		background: #f1f1f1;
		padding-left: 2mm;
	}
	.keterangan {
		white-space: pre-wrap;
		min-height: 14mm;
	}
	.foot {
		display: flex;
		justify-content: space-between;
		align-items: flex-end;
		gap: 10mm;
		margin-top: 9mm;
	}
	.amount {
		display: inline-flex;
		gap: 4mm;
		align-items: baseline;
		padding: 3mm 6mm;
		border: 2px solid #111;
		font-size: 14pt;
		transform: skewX(-8deg);
	}
	.amount b {
		font-size: 15pt;
	}
	.bank {
		margin-top: 6mm;
		border-collapse: collapse;
		font-size: 10pt;
	}
	.bank th {
		text-align: left;
		font-weight: normal;
		padding: 0.5mm 3mm 0.5mm 0;
	}
	.bank td {
		padding: 0.5mm 1.5mm 0.5mm 0;
	}
	.sign {
		min-width: 60mm;
		text-align: center;
	}
	.space {
		height: 22mm;
	}
	.name {
		font-weight: bold;
		text-decoration: underline;
	}
	@page {
		size: A4;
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
			margin: 0;
			box-shadow: none;
		}
	}
</style>
