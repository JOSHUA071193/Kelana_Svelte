<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';

	/**
	 * rpt_sales_CustCP.mrt, A4 portrait with 0.2in margins (a 7.87in band): the title band (Nama
	 * Cust Group left, the customer centred in 12pt, its address under it), then the boxed header
	 * and one boxed 0.3in row per active contact ({Line}, Nama, Jabatan, No. Kontak, Email; 8pt,
	 * centred but the name). Column widths are the report's inches.
	 */
	let { data } = $props();
	const cp = $derived(data.cp);

	const COLS = [
		{ label: 'No.', w: 0.3, align: 'center' },
		{ label: 'Nama', w: 2.9, align: 'left' },
		{ label: 'Jabatan', w: 1.8, align: 'center' },
		{ label: 'No. Kontak', w: 1.2, align: 'center' },
		{ label: 'Email', w: 1.6, align: 'center' }
	] as const;

	const pageCss = '<style>@page{size:8.27in 11.69in;margin:0.2in}</style>';

	onMount(autoPrint);
</script>

<svelte:head>
	<title>Kontak Person {cp.customerName}</title>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html pageCss}
</svelte:head>

<div class="toolbar">
	<span>Kontak Person · {cp.customerId} {cp.customerName}</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

<main class="sheet">
	<div class="title">
		<div class="group">{cp.namaCustGroup}</div>
		<div class="name">{cp.customerName}</div>
		<div class="addr">{cp.customerAddress}</div>
	</div>
	<table>
		<colgroup>
			{#each COLS as c (c.label)}<col style:width={`${c.w}in`} />{/each}
		</colgroup>
		<thead>
			<tr>
				{#each COLS as c (c.label)}<th class={`t-${c.align}`}>{c.label}</th>{/each}
			</tr>
		</thead>
		<tbody>
			{#each cp.kontak as k, i (k.id)}
				<tr>
					<td class="t-center">{i + 1}</td>
					<td class="t-left">{k.kontakPerson}</td>
					<td class="t-center">{k.jabatan}</td>
					<td class="t-center">{k.phone}</td>
					<td class="t-center">{k.email}</td>
				</tr>
			{:else}
				<tr><td colspan="5" class="t-center muted">Tidak ada kontak person aktif.</td></tr>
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
		padding: 0.2in;
		background: #fff;
		font: 10pt Arial, Helvetica, sans-serif;
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.15);
	}
	.title {
		width: 7.8in;
		height: 0.9in;
	}
	.group {
		height: 0.2in;
		line-height: 0.2in;
	}
	.name {
		height: 0.3in;
		line-height: 0.3in;
		font-size: 12pt;
		text-align: center;
	}
	.addr {
		min-height: 0.3in;
		text-align: center;
	}
	table {
		width: 7.8in;
		margin-top: 0.2in;
		border-collapse: collapse;
		table-layout: fixed;
	}
	th,
	td {
		border: 1px solid #000;
		padding: 0 2px;
		vertical-align: middle;
		overflow-wrap: anywhere;
	}
	th {
		height: 0.2in;
		font-weight: bold;
	}
	td {
		height: 0.3in;
		font-size: 8pt;
	}
	.t-left {
		text-align: left;
	}
	.t-center {
		text-align: center;
	}
	.muted {
		color: #777;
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
	}
</style>
