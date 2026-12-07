<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';
	import { GL_STATEMENT, type GlStatement, type GlStatementRow } from '$lib/types/report-gl';

	/**
	 * Rugi / Laba and Neraca for print. COT pointed "Generate Report" at rpt_rugilaba.mrt, which is
	 * not in the application, so this keeps the procedure's fields: Title (the member), SubTitle,
	 * MasaPeriode, then each shown line's Keterangan and Nilai (xNilai: blank when 0, "1,234.56").
	 * A4 portrait; R lines indented, T lines bold over a rule, Blank lines as headings or spacing.
	 */
	let { data }: { data: { kind: GlStatement; periode: string; memberName: string; rows: GlStatementRow[] } } = $props();

	const def = $derived(GL_STATEMENT[data.kind]);
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	const masa = $derived(`PERIODE : ${MONTHS[Number(data.periode.slice(5, 7)) - 1]}-${data.periode.slice(0, 4)}`.toUpperCase());
	const shown = $derived(data.rows.filter((r) => r.statusShow));
	const nilai = (v: number) => (v === 0 ? '' : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

	const pageCss = '<style>@page{size:8.27in 11.69in;margin:0.39in;@top-right{content:"Page " counter(page) " of " counter(pages);font:10pt Arial,sans-serif}}</style>';

	onMount(autoPrint);
</script>

<svelte:head>
	<title>{def.subTitle} {masa}</title>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html pageCss}
</svelte:head>

<div class="toolbar">
	<span>{def.subTitle} · {masa}</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

<main class="sheet">
	<div class="title">{data.memberName}</div>
	<div class="sub">{def.subTitle}</div>
	<div class="sub">{masa}</div>
	<table class="rpt">
		<colgroup><col /><col style="width: 1.9in" /><col style="width: 1.9in" /></colgroup>
		<tbody>
			{#each shown as r (r.lineId)}
				{#if r.tipe === 'B' && !r.keterangan}
					<tr class="gap"><td colspan="3"></td></tr>
				{:else if r.tipe === 'B'}
					<tr class="head"><td colspan="3">{r.keterangan}</td></tr>
				{:else if r.tipe === 'R'}
					<tr class="line">
						<td class="indent">{r.keterangan}</td>
						<td class={['num', r.nilai < 0 && 'neg']}>{nilai(r.nilai)}</td>
						<td></td>
					</tr>
				{:else}
					<tr class="total">
						<td>{r.keterangan}</td>
						<td></td>
						<td class={['num', r.nilai < 0 && 'neg']}>{nilai(r.nilai)}</td>
					</tr>
				{/if}
			{:else}
				<tr><td colspan="3" class="muted">Designer masih kosong.</td></tr>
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
		padding: 0.39in 0.6in;
		background: #fff;
		font: 10pt Arial, Helvetica, sans-serif;
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.15);
	}
	.title {
		font-weight: bold;
		font-size: 12pt;
		text-align: center;
	}
	.sub {
		font-weight: bold;
		text-align: center;
		line-height: 0.22in;
	}
	table.rpt {
		width: 100%;
		margin-top: 0.2in;
		border-collapse: collapse;
		border-top: 1px solid #000;
	}
	td {
		padding: 0 4px;
		height: 0.24in;
		vertical-align: middle;
	}
	.gap td {
		height: 0.14in;
	}
	.head td {
		padding-top: 0.06in;
		font-weight: bold;
	}
	.indent {
		padding-left: 0.3in;
	}
	.total td {
		font-weight: bold;
	}
	.total td.num {
		border-top: 1px solid #000;
	}
	.num {
		text-align: right;
		white-space: nowrap;
	}
	.neg {
		color: red;
	}
	.muted {
		color: #777;
		text-align: center;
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
