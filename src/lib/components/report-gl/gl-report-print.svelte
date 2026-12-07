<script lang="ts">
	import { onMount } from 'svelte';
	import { autoPrint } from '$lib/print';
	import Printer from '@lucide/svelte/icons/printer';
	import { GL_REPORT, type GlPilihan, type GlReport, type GlReportRow } from '$lib/types/report-gl';

	/**
	 * The old ReportViewer reports, one layout per .mrt: rpt_gl_listing, rpt_gl_ledger and
	 * rpt_gl_trial_balance_closing. Each keeps the report's page size, column positions (inches of
	 * its band), alignment and number formats: rows in the Indonesian format (Listing / Buku Besar
	 * without decimals, Neraca Percobaan "1.234,56"), totals in "1,234" / "1,234.56". Header band:
	 * Tile1 (the member) left, Page N of M right, Tile3 and Tile2 centred, the blue column header;
	 * then the rows ({Line} numbered, Even rows tinted, negatives red) and the summary totals.
	 * COT's Neraca Percobaan summed Mutasi Kredit under Saldo Akhir too; here it is Saldo Akhir.
	 */
	let { data }: { data: { report: GlReport; pilihan: GlPilihan; memberName: string; rows: GlReportRow[]; saldoAwal: number } } = $props();

	type Fmt = 'id0' | 'id2' | 'date' | 'text';
	/** A band column: `key` is the row field ('#' = {Line}); x / w in the report's inches. */
	type Col = { key: string; label: string; x: number; w: number; align?: 'left' | 'center' | 'right'; head?: 'left' | 'center' | 'right'; fmt?: Fmt; sum?: boolean };
	type Spec = {
		/** Page width × height, inches (margins 0.39 all round). */
		page: [number, number];
		cols: Col[];
		/** "Total =": the column it sits in and its alignment there. */
		label?: { key: string; align: 'left' | 'center' | 'right' };
		/** The totals' decimals. */
		totalDigits: 0 | 2;
		/** Tile2 / Tile3 in 12pt (the listing) or bold 10pt. */
		bigTiles: boolean;
		rowHeight: number;
		rowFont: number;
	};

	const spec = $derived.by((): Spec => {
		switch (data.report) {
			case 'listing':
				return {
					page: [13, 11.69],
					totalDigits: 0,
					bigTiles: true,
					rowHeight: 0.2,
					rowFont: 9,
					label: { key: 'accountName', align: 'right' },
					cols: [
						{ key: '#', label: 'No.', x: 0, w: 0.4, align: 'center', head: 'right' },
						{ key: 'noVoucher', label: 'No Voucher', x: 0.4, w: 1.4, align: 'center', head: 'center' },
						{ key: 'tgl', label: 'Tanggal', x: 1.8, w: 1, align: 'center', head: 'center', fmt: 'date' },
						{ key: 'accountName', label: 'Nama Account', x: 2.8, w: 2.6 },
						{ key: 'debet', label: 'Debet', x: 5.4, w: 1.3, align: 'right', head: 'center', fmt: 'id0', sum: true },
						{ key: 'kredit', label: 'Kredit', x: 6.7, w: 1.3, align: 'right', head: 'center', fmt: 'id0', sum: true },
						{ key: 'keterangan', label: 'Keterangan', x: 8, w: 4.2 }
					]
				};
			case 'ledger':
				return {
					page: [15, 11.69],
					totalDigits: 2,
					bigTiles: false,
					rowHeight: 0.2,
					rowFont: 9,
					label: { key: 'tgl', align: 'center' },
					cols: [
						{ key: '#', label: 'No.', x: 0, w: 0.4, align: 'center', head: 'right' },
						{ key: 'noVoucher', label: 'No Voucher', x: 0.4, w: 1.7 },
						{ key: 'tgl', label: 'Tanggal', x: 2.1, w: 1.2, align: 'center', head: 'center', fmt: 'date' },
						{ key: 'saldoAwal', label: 'Saldo Awal', x: 3.3, w: 1.4, align: 'right', head: 'center', fmt: 'id0' },
						{ key: 'debet', label: 'Debet', x: 4.7, w: 1.4, align: 'right', head: 'center', fmt: 'id0', sum: true },
						{ key: 'kredit', label: 'Kredit', x: 6.1, w: 1.4, align: 'right', head: 'center', fmt: 'id0', sum: true },
						{ key: 'saldoAkhir', label: 'Saldo Akhir', x: 7.5, w: 1.4, align: 'right', head: 'center', fmt: 'id0' },
						{ key: 'keterangan', label: 'Keterangan', x: 8.9, w: 5.3 }
					]
				};
			case 'trial':
				return {
					page: [14, 8.5],
					totalDigits: 2,
					bigTiles: false,
					rowHeight: 0.3,
					rowFont: 10,
					cols: [
						{ key: '#', label: 'No.', x: 0, w: 0.4, head: 'right' },
						{ key: 'accountNo', label: 'Kode Account', x: 0.4, w: 1.5, head: 'center' },
						{ key: 'accountName', label: 'Nama Account', x: 1.9, w: 5.5 },
						{ key: 'saldoAwal', label: 'Saldo Awal', x: 7.4, w: 1.5, align: 'right', head: 'center', fmt: 'id2', sum: true },
						{ key: 'mutasiDebet', label: 'Mutasi Debet', x: 8.9, w: 1.4, align: 'right', head: 'center', fmt: 'id2', sum: true },
						{ key: 'mutasiKredit', label: 'Mutasi Kredit', x: 10.3, w: 1.4, align: 'right', head: 'center', fmt: 'id2', sum: true },
						{ key: 'saldoAkhir', label: 'Saldo Akhir', x: 11.7, w: 1.5, align: 'right', head: 'center', fmt: 'id2', sum: true }
					]
				};
		}
	});

	const title = $derived(GL_REPORT[data.report].printTitle);
	const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
	const tgl = (iso: string) => {
		if (!iso) return '';
		const [y, m, d] = iso.split('-');
		return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
	};
	/** The procedures' Tile2 (ReportGL3 had none: its query gave only TilePeriode). */
	const periode = $derived(
		data.report === 'trial'
			? `PERIODE : ${MONTHS[Number(data.pilihan.periode.slice(5, 7)) - 1]}-${data.pilihan.periode.slice(0, 4)}`.toUpperCase()
			: `PERIODE : ${tgl(data.pilihan.tglStart)} S/D ${tgl(data.pilihan.tglEnd)}`
	);

	const fmtNum = (v: number, f: Fmt) =>
		v.toLocaleString('id-ID', { minimumFractionDigits: f === 'id2' ? 2 : 0, maximumFractionDigits: f === 'id2' ? 2 : 0 });
	const fmtTotal = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: spec.totalDigits, maximumFractionDigits: spec.totalDigits });
	const cell = (r: GlReportRow, c: Col, line: number) => {
		if (c.key === '#') return String(line);
		const v = r[c.key];
		if (c.fmt === 'date') return tgl(String(v ?? ''));
		if (c.fmt && c.fmt !== 'text') return fmtNum(Number(v ?? 0), c.fmt);
		return String(v ?? '');
	};
	const neg = (r: GlReportRow, c: Col) => !!c.fmt && c.fmt !== 'date' && Number(r[c.key] ?? 0) < 0;

	/** The listing's GroupHeaderBand1 (NoVoucher); the other reports are one group. */
	const groups = $derived.by(() => {
		if (data.report !== 'listing') return [{ key: '', rows: data.rows }];
		const out: { key: string; rows: GlReportRow[] }[] = [];
		for (const r of data.rows) {
			const k = String(r.noVoucher ?? '');
			const last = out.at(-1);
			if (last && last.key === k) last.rows.push(r);
			else out.push({ key: k, rows: [r] });
		}
		return out;
	});
	const sumOf = (rows: GlReportRow[], key: string) => rows.reduce((t, r) => t + Number(r[key] ?? 0), 0);
	const pct = (inch: number) => `${(inch / spec.cols.reduce((t, c) => Math.max(t, c.x + c.w), 0)) * 100}%`;
	const span = $derived(spec.cols.length);

	const pageCss = $derived(
		`<style>@page{size:${spec.page[0]}in ${spec.page[1]}in;margin:0.39in 0.39in 0.39in 0.39in;` +
			`@top-right{content:"Page " counter(page) " of " counter(pages);font:10pt Arial,sans-serif}}</style>`
	);

	onMount(autoPrint);
</script>

<svelte:head>
	<title>{title} {periode}</title>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html pageCss}
</svelte:head>

{#snippet totalRow(rows: GlReportRow[], cls: string)}
	<tr class={cls}>
		{#each spec.cols as c (c.key)}
			{#if c.key === spec.label?.key}
				<td class={['b', `t-${spec.label.align}`]}>Total =</td>
			{:else if c.sum}
				<td class="b t-right nw">{fmtTotal(sumOf(rows, c.key))}</td>
			{:else}
				<td></td>
			{/if}
		{/each}
	</tr>
{/snippet}

<div class="toolbar">
	<span>{title} · {periode}</span>
	<button type="button" onclick={() => window.print()}><Printer size={16} /> Cetak</button>
	<button type="button" onclick={() => window.close()}>Tutup</button>
</div>

<main class="sheet" style:width={`${spec.page[0]}in`} style:min-height={`${spec.page[1]}in`} style:--row-h={`${spec.rowHeight}in`} style:--row-font={`${spec.rowFont}pt`}>
	<table class="rpt">
		<colgroup>
			{#each spec.cols as c (c.key)}<col style:width={pct(c.w)} />{/each}
		</colgroup>
		<thead>
			<tr>
				<td colspan={span} class="intro">
					<div class="tile1">{data.memberName}</div>
					<div class={['tile', spec.bigTiles && 'big']}>{title}</div>
					<div class={['tile', spec.bigTiles && 'big']}>{periode}</div>
					{#if data.report === 'ledger'}
						<table class="info">
							<tbody>
								<tr><td>Kode Perkiraan</td><td class="b">{data.pilihan.accountNo}</td></tr>
								<tr><td>Nama Perkiraan</td><td class="b">{data.pilihan.accountName}</td></tr>
								<tr><td>Saldo Awal Rp.</td><td class="b">{data.saldoAwal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td></tr>
							</tbody>
						</table>
					{/if}
				</td>
			</tr>
			<tr class="cols">
				{#each spec.cols as c (c.key)}<th class={`t-${c.head ?? 'left'}`}>{c.label}</th>{/each}
			</tr>
		</thead>
		{#each groups as g (g.key)}
			<tbody>
				{#if data.report === 'listing'}
					<tr class="ghead"><td colspan="3" class="b">{g.key}</td><td colspan={span - 3}></td></tr>
				{/if}
				{#each g.rows as r, i (r.id)}
					<tr class={['row', i % 2 === 1 ? 'even' : 'odd', !!r.header && 'hdr']}>
						{#each spec.cols as c (c.key)}
							<td class={[`t-${c.align ?? 'left'}`, c.fmt && c.fmt !== 'text' && 'nw', neg(r, c) && 'neg']}>{cell(r, c, i + 1)}</td>
						{/each}
					</tr>
				{/each}
				{#if data.report === 'listing'}{@render totalRow(g.rows, 'sub')}{/if}
			</tbody>
		{:else}
			<tbody><tr class="row"><td colspan={span} class="t-center muted">Tidak ada data.</td></tr></tbody>
		{/each}
		<tbody>{@render totalRow(data.rows, 'grand box')}</tbody>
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
		max-width: 15in;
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
		margin: 0.75rem auto 2rem;
		padding: 0.39in;
		background: #fff;
		font: 10pt Arial, Helvetica, sans-serif;
		box-shadow: 0 1px 4px rgb(0 0 0 / 0.15);
	}
	table.rpt {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	.intro {
		padding: 0 0 0.1in;
		border-bottom: 1px solid #000;
	}
	.tile1 {
		font-weight: bold;
		line-height: 0.2in;
	}
	.tile {
		font-weight: bold;
		text-align: center;
		line-height: 0.2in;
	}
	.tile.big {
		font-weight: normal;
		font-size: 12pt;
	}
	.info {
		margin-top: 0.1in;
		border-collapse: collapse;
	}
	.info td {
		padding: 0;
		line-height: 0.2in;
	}
	.info td:first-child {
		width: 2.1in;
	}
	.b {
		font-weight: bold;
	}
	.t-left {
		text-align: left;
	}
	.t-center {
		text-align: center;
	}
	.t-right {
		text-align: right;
	}
	.nw {
		white-space: nowrap;
	}
	.cols th {
		background: rgb(79 129 189);
		color: #fff;
		font-weight: bold;
		height: 0.3in;
		padding: 0 2px;
		border-left: 1px solid #fff;
		vertical-align: middle;
	}
	.cols th:first-child {
		border-left: 0;
	}
	.ghead td {
		height: 0.3in;
		padding: 0 2px;
		vertical-align: middle;
	}
	.row td {
		height: var(--row-h);
		padding: 0 2px;
		font-size: var(--row-font);
		vertical-align: middle;
		overflow-wrap: anywhere;
	}
	/* rpt_gl_trial_balance_closing's condition: a header perkiraan in bold 12pt. */
	.row.hdr td {
		font-weight: bold;
		font-size: 12pt;
	}
	/* Odd: a left, right and bottom edge; Even: tinted with a right edge ([30:79:129:189]). */
	.row.odd td {
		border-bottom: 1px solid rgb(79 129 189 / 0.12);
	}
	.row.odd td:first-child {
		border-left: 1px solid rgb(79 129 189 / 0.12);
	}
	.row.odd td:last-child,
	.row.even td:last-child {
		border-right: 1px solid rgb(79 129 189 / 0.12);
	}
	.row.even td {
		background: rgb(79 129 189 / 0.12);
	}
	.neg {
		color: red;
	}
	.muted {
		color: #777;
	}
	.sub td,
	.grand td {
		height: 0.3in;
		padding: 0 2px;
		vertical-align: middle;
	}
	.sub td {
		border-bottom: 1px solid #000;
	}
	.box td {
		border-top: 1px solid #000;
		border-bottom: 1px solid #000;
	}
	.box td:first-child {
		border-left: 1px solid #000;
	}
	.box td:last-child {
		border-right: 1px solid #000;
	}
	.grand td {
		height: 0.4in;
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
			width: auto !important;
			min-height: 0 !important;
			margin: 0;
			padding: 0;
			box-shadow: none;
		}
		.row td,
		.cols th {
			print-color-adjust: exact;
			-webkit-print-color-adjust: exact;
		}
	}
</style>
