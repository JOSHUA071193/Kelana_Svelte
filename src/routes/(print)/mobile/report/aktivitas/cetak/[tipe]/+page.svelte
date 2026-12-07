<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';
	import { tglMobile, type MobileAktivitasCetak } from '$lib/types/mobile-aktivitas';

	/**
	 * rpt_mobile_aktivitas (Visit) and rpt_mobile_aktivitas2 (Call): A4 landscape, a band of 11.1in.
	 * The title, then per Nama Karyawan the peach group header and its column header, rows in 8pt
	 * with a bottom rule. Deviasi is shown without decimals (the grid's N0; the report printed the
	 * raw float), and long descriptions wrap instead of being cut at the 0.2in row.
	 */
	let { data } = $props();

	type Col = { label: string; w: number; align?: 'center'; cell: (r: MobileAktivitasCetak) => string };
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	const t = (v: string) => tglMobile(v, MONTHS);

	const cols = $derived<Col[]>(
		data.tipe === 'Visit'
			? [
					{ label: 'Tgl Rencana', w: 0.9, cell: (r) => t(r.tglRencana) },
					{ label: 'Nama Instansi', w: 2.2, cell: (r) => r.customerName },
					{ label: 'Deviasi (M)', w: 0.8, align: 'center', cell: (r) => (r.deviasi == null ? '' : Math.round(r.deviasi).toLocaleString('en-US')) },
					{ label: 'Tgl Check In', w: 1, cell: (r) => t(r.tglFoto) },
					{ label: 'Tgl Check Out', w: 1, cell: (r) => t(r.tglFotoOut) },
					{ label: 'Tgl Deskripsi', w: 1, cell: (r) => t(r.tglDeskripsi) },
					{ label: 'Kategori', w: 1.2, cell: (r) => r.kategori },
					{ label: 'Deskripsi', w: 3, cell: (r) => r.deskripsi }
				]
			: [
					{ label: 'Tgl Rencana', w: 0.9, cell: (r) => t(r.tglRencana) },
					{ label: 'Nama Instansi', w: 3.5, cell: (r) => r.customerName },
					{ label: 'Tgl Call', w: 1.1, cell: (r) => t(r.tglDeskripsi) },
					{ label: 'Kategori', w: 1.6, cell: (r) => r.kategori },
					{ label: 'Deskripsi', w: 4, cell: (r) => r.deskripsi }
				]
	);
	const title = $derived(
		`${data.tipe === 'Visit' ? 'LAPORAN AKTIVITAS VISIT HARIAN' : 'LAPORAN CALL HARIAN'} PERIODE ${t(data.pilihan.tglStart)} S/D ${t(data.pilihan.tglEnd)}`
	);

	/** GroupHeaderBand: Nama Karyawan (the rows come sorted by it). */
	const groups = $derived.by(() => {
		const out: { key: string; rows: MobileAktivitasCetak[] }[] = [];
		for (const r of data.rows) {
			const last = out.at(-1);
			if (last && last.key === r.namaKaryawan) last.rows.push(r);
			else out.push({ key: r.namaKaryawan, rows: [r] });
		}
		return out;
	});
	const pct = (w: number) => `${(w / 11.1) * 100}%`;

	onMount(autoPrint);
</script>

<svelte:head>
	<title>{title}</title>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html '<style>@page{size:11.69in 8.27in;margin:0.3in 0.295in}</style>'}
</svelte:head>

<div class="toolbar">
	<span>{title}</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

<main class="sheet">
	<div class="title">{title}</div>
	<table class="rpt">
		<colgroup>
			{#each cols as c (c.label)}<col style:width={pct(c.w)} />{/each}
		</colgroup>
		{#each groups as g, gi (gi)}
			<tbody class="group">
				<tr class="ghead"><td colspan={cols.length}>Nama Karyawan : {g.key}</td></tr>
				<tr class="cols">
					{#each cols as c (c.label)}<th class={c.align === 'center' ? 'c' : undefined}>{c.label}</th>{/each}
				</tr>
				{#each g.rows as r, i (i)}
					<tr class="row">
						{#each cols as c (c.label)}<td class={c.align === 'center' ? 'c' : undefined}>{c.cell(r)}</td>{/each}
					</tr>
				{/each}
			</tbody>
		{:else}
			<tbody><tr class="row"><td colspan={cols.length} class="c muted">Tidak ada data.</td></tr></tbody>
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
		max-width: 11.69in;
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
		width: 11.69in;
		min-height: 8.27in;
		margin: 0.75rem auto 2rem;
		padding: 0.3in 0.295in;
		background: #fff;
		font: 8pt Arial, Helvetica, sans-serif;
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.15);
	}
	.title {
		height: 0.4in;
		font-size: 12pt;
		text-align: center;
	}
	table.rpt {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	.ghead td {
		height: 0.3in;
		padding: 0 2px;
		border: 1px solid #000;
		background: rgb(251 213 181);
		font-size: 12pt;
		vertical-align: middle;
	}
	.cols th {
		height: 0.3in;
		padding: 0 2px;
		border: 1px solid #000;
		font-size: 9pt;
		font-weight: bold;
		text-align: left;
		vertical-align: middle;
	}
	.row td {
		height: 0.2in;
		padding: 0 2px;
		border-bottom: 1px solid #000;
		vertical-align: top;
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	.c {
		text-align: center !important;
	}
	.muted {
		color: #777;
	}
	tr {
		break-inside: avoid;
	}
	.ghead,
	.cols {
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
		.ghead td {
			print-color-adjust: exact;
			-webkit-print-color-adjust: exact;
		}
	}
</style>
