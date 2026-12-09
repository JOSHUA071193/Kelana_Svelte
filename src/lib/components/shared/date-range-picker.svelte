<script lang="ts">
	/**
	 * One control for a date range: a button showing "01-Okt-2026 – 25-Okt-2026" that opens two
	 * months side by side (one on a narrow screen), quick ranges on the left, and the two dates
	 * typed in `DateField`s below. Click a start day, then an end day; the range is previewed while
	 * the pointer moves. The range is reported the moment it is chosen (second click, a quick
	 * range, or a typed date); what the page does with it is up to the page.
	 */
	import { Button } from '$lib/components/ui/button';
	import DateField from '$lib/components/shared/date-field.svelte';
	import MonthYearGrid from '$lib/components/shared/month-year-grid.svelte';
	import CalendarRange from '@lucide/svelte/icons/calendar-range';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ChevronsLeft from '@lucide/svelte/icons/chevrons-left';
	import ChevronsRight from '@lucide/svelte/icons/chevrons-right';
	import { cn } from '$lib/utils';
	import { isoToDisplay, todayIso } from '$lib/field-format';
	import { shiftIsoDate } from '$lib/date-mask';
	import { anchorStyle, anchorTo, floatPanel, trackAnchor, type AnchorBox } from '$lib/anchored';

	let {
		from,
		to,
		onChange,
		maxDays,
		class: className = ''
	}: {
		from: string;
		to: string;
		onChange: (from: string, to: string) => void;
		/** Longest range the report accepts; a longer pick is refused with a note. */
		maxDays?: number;
		class?: string;
	} = $props();

	const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
	// The week starts on Monday, as in the old app.
	const DAY_NAMES = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
	const PANEL_WIDTH = 700;
	const PANEL_HEIGHT = 440;

	const iso = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
	const parts = (value: string) => value.split('-').map(Number) as [number, number, number];
	const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000) + 1;

	// --- Quick ranges ----------------------------------------------------------------------
	interface Quick {
		label: string;
		range: () => [string, string];
	}

	/** The 1st of the month `offset` months from this one. */
	const startOfMonth = (offset: number): string => {
		const now = new Date();
		const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
		return iso(first.getFullYear(), first.getMonth(), 1);
	};

	/** This week, Monday through Sunday. */
	const weekRange = (): [string, string] => {
		const today = todayIso();
		const [y, m, d] = parts(today);
		const monday = shiftIsoDate(today, -((new Date(y, m - 1, d).getDay() + 6) % 7));
		return [monday, shiftIsoDate(monday, 6)];
	};

	/** A whole month, first day to last. */
	const monthRange = (offset: number): [string, string] => {
		const now = new Date();
		const last = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
		return [startOfMonth(offset), iso(last.getFullYear(), last.getMonth(), last.getDate())];
	};

	const QUICK: Quick[] = [
		{ label: 'Hari ini', range: () => [todayIso(), todayIso()] },
		{ label: 'Kemarin', range: () => [shiftIsoDate(todayIso(), -1), shiftIsoDate(todayIso(), -1)] },
		{ label: '7 hari terakhir', range: () => [shiftIsoDate(todayIso(), -6), todayIso()] },
		{ label: '30 hari terakhir', range: () => [shiftIsoDate(todayIso(), -29), todayIso()] },
		{ label: 'Minggu ini', range: () => weekRange() },
		{ label: 'Bulan ini', range: () => [startOfMonth(0), todayIso()] },
		{ label: 'Bulan lalu', range: () => monthRange(-1) },
		{ label: '3 bulan terakhir', range: () => [startOfMonth(-2), todayIso()] },
		{ label: 'Tahun ini', range: () => [`${todayIso().slice(0, 4)}-01-01`, todayIso()] },
		{ label: 'Tahun lalu', range: () => [`${Number(todayIso().slice(0, 4)) - 1}-01-01`, `${Number(todayIso().slice(0, 4)) - 1}-12-31`] }
	];

	// --- State -----------------------------------------------------------------------------
	let open = $state(false);
	let anchorEl = $state<HTMLElement | null>(null);
	let panelEl = $state<HTMLElement | null>(null);
	let box = $state<AnchorBox>({ top: 0, left: 0, width: PANEL_WIDTH, above: false });

	let draftFrom = $state('');
	let draftTo = $state('');
	/** True between the first click and the second. */
	let picking = $state(false);
	let hover = $state('');
	let viewYear = $state(new Date().getFullYear());
	let viewMonth = $state(new Date().getMonth());
	/** Which calendar column shows the month / year chooser (its title was clicked), if any. */
	let choosingMonth = $state<number | null>(null);

	const twoMonths = $derived(box.width >= 560);
	const panelStyle = $derived(anchorStyle(box, PANEL_HEIGHT));
	/** Why the last pick was refused, until the next one. */
	let notice = $state('');

	$effect(() => {
		if (!open || !anchorEl) return;
		const place = () => {
			if (anchorEl) box = anchorTo(anchorEl, PANEL_WIDTH, PANEL_HEIGHT);
		};
		place();
		return trackAnchor(place);
	});

	function toggle() {
		if (!open) {
			draftFrom = from;
			draftTo = to;
			picking = false;
			hover = '';
			notice = '';
			choosingMonth = null;
			showMonth(from);
		}
		open = !open;
	}

	function showMonth(value: string) {
		const [y, m] = parts(value || todayIso());
		viewYear = y;
		viewMonth = m - 1;
	}

	function shiftView(months: number) {
		const m = viewMonth + months;
		viewYear += Math.floor(m / 12);
		viewMonth = ((m % 12) + 12) % 12;
	}

	/** Reports a range unless it is longer than allowed; true when it was accepted. */
	function choose(f: string, t: string): boolean {
		if (maxDays && daysBetween(f, t) > maxDays) {
			notice = `Maksimal ${maxDays} hari.`;
			return false;
		}
		notice = '';
		draftFrom = f;
		draftTo = t;
		onChange(f, t);
		return true;
	}

	function pick(day: string) {
		if (!picking) {
			draftFrom = day;
			draftTo = day;
			picking = true;
			notice = '';
			return;
		}
		picking = false;
		const [f, t] = day < draftFrom ? [day, draftFrom] : [draftFrom, day];
		if (choose(f, t)) open = false;
		else {
			// Too long: back to the range that was in force.
			draftFrom = from;
			draftTo = to;
		}
	}

	function quick(q: Quick) {
		const [f, t] = q.range();
		if (choose(f, t)) open = false;
	}

	/** A typed date moves the range at once, and the other end follows if the two would cross. */
	function typedFrom(value: string) {
		if (!value) return;
		picking = false;
		choose(value, !draftTo || value > draftTo ? value : draftTo);
		showMonth(value);
	}
	function typedTo(value: string) {
		if (!value) return;
		picking = false;
		const f = !draftFrom || value < draftFrom ? value : draftFrom;
		choose(f, value);
		showMonth(f);
	}

	// The range painted on the calendars: the pending pick follows the pointer.
	const shown = $derived.by((): [string, string] => {
		if (picking && hover) return hover < draftFrom ? [hover, draftFrom] : [draftFrom, hover];
		return [draftFrom, draftTo];
	});

	function monthCells(year: number, month: number) {
		const first = new Date(year, month, 1);
		const count = new Date(year, month + 1, 0).getDate();
		const lead = (first.getDay() + 6) % 7;
		return Array.from({ length: 42 }, (_, i) => {
			const day = i - lead + 1;
			return day >= 1 && day <= count ? iso(year, month, day) : null;
		});
	}

	const months = $derived(
		[0, 1].slice(0, twoMonths ? 2 : 1).map((offset) => {
			const m = viewMonth + offset;
			const year = viewYear + Math.floor(m / 12);
			const month = ((m % 12) + 12) % 12;
			return { year, month, cells: monthCells(year, month) };
		})
	);

	const today = todayIso();
	const label = $derived(from === to ? isoToDisplay(from) : `${isoToDisplay(from)} – ${isoToDisplay(to)}`);
	const activeQuick = $derived(QUICK.find((q) => q.range().join() === `${draftFrom},${draftTo}`)?.label);

	function onWindowPointerDown(event: MouseEvent) {
		if (!open) return;
		const target = event.target as Node;
		if (anchorEl?.contains(target) || panelEl?.contains(target)) return;
		open = false;
	}
</script>

<svelte:window onmousedown={onWindowPointerDown} onkeydown={(e) => e.key === 'Escape' && open && (open = false)} />

<div class="relative inline-block" bind:this={anchorEl}>
	<Button
		variant="outline"
		size="sm"
		class={cn('h-8 justify-start gap-2 font-normal tabular-nums', className)}
		aria-haspopup="dialog"
		aria-expanded={open}
		onclick={toggle}
	>
		<CalendarRange class="text-muted-foreground" />
		<span>{label}</span>
		<ChevronDown class="text-muted-foreground" />
	</Button>
</div>

{#if open}
	<div
		bind:this={panelEl}
		role="dialog"
		aria-label="Pilih rentang tanggal"
		use:floatPanel
		class="z-[60] flex flex-col overflow-auto rounded-lg border bg-popover text-popover-foreground shadow-lg"
		style={panelStyle}
	>
		<div class="flex min-h-0 flex-col sm:flex-row">
			<!-- Quick ranges -->
			<div class="flex shrink-0 flex-wrap gap-1 border-b p-2 sm:w-40 sm:flex-col sm:flex-nowrap sm:border-r sm:border-b-0">
				{#each QUICK as q (q.label)}
					<button
						type="button"
						class={cn(
							'rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-accent hover:text-accent-foreground',
							activeQuick === q.label && 'bg-accent font-medium'
						)}
						onclick={() => quick(q)}
					>
						{q.label}
					</button>
				{/each}
			</div>

			<div class="min-w-0 flex-1 p-3">
				<div class="flex gap-4">
					{#each months as m, mi (m.year * 12 + m.month)}
						<div class="min-w-0 flex-1">
							{#if choosingMonth === mi}
								<MonthYearGrid
									year={m.year}
									month={m.month}
									selected={draftFrom}
									onPick={(y, mo) => {
										// The picked month lands in the column whose title was clicked.
										viewYear = y;
										viewMonth = mo;
										shiftView(-mi);
										choosingMonth = null;
									}}
								/>
							{:else}
							<div class="mb-2 flex h-7 items-center justify-between">
								<div class="flex w-14 gap-0.5">
									{#if mi === 0}
										<button type="button" class="rounded p-1 hover:bg-muted" title="Tahun sebelumnya" onclick={() => shiftView(-12)}>
											<ChevronsLeft class="size-4" />
										</button>
										<button type="button" class="rounded p-1 hover:bg-muted" title="Bulan sebelumnya" onclick={() => shiftView(-1)}>
											<ChevronLeft class="size-4" />
										</button>
									{/if}
								</div>
								<button
									type="button"
									class="rounded px-2 py-0.5 text-sm font-medium hover:bg-muted"
									title="Pilih bulan & tahun"
									onclick={() => (choosingMonth = mi)}
								>
									{MONTH_NAMES[m.month]} {m.year}
								</button>
								<div class="flex w-14 justify-end gap-0.5">
									{#if mi === months.length - 1}
										<button type="button" class="rounded p-1 hover:bg-muted" title="Bulan berikutnya" onclick={() => shiftView(1)}>
											<ChevronRight class="size-4" />
										</button>
										<button type="button" class="rounded p-1 hover:bg-muted" title="Tahun berikutnya" onclick={() => shiftView(12)}>
											<ChevronsRight class="size-4" />
										</button>
									{/if}
								</div>
							</div>

							<div class="grid grid-cols-7 text-center">
								{#each DAY_NAMES as dayName (dayName)}
									<span class="py-1 text-[11px] text-muted-foreground">{dayName}</span>
								{/each}
								{#each m.cells as day, ci (ci)}
									{#if day}
										{@const start = day === shown[0]}
										{@const end = day === shown[1]}
										{@const inside = day > shown[0] && day < shown[1]}
										<button
											type="button"
											class={cn(
												'h-8 text-sm tabular-nums',
												inside && 'bg-primary/10',
												(start || end) && 'bg-primary text-primary-foreground',
												start && shown[0] !== shown[1] && 'rounded-l-md',
												end && shown[0] !== shown[1] && 'rounded-r-md',
												start && end && 'rounded-md',
												!start && !end && 'hover:bg-accent hover:text-accent-foreground',
												day === today && !start && !end && 'font-semibold text-primary'
											)}
											aria-label={isoToDisplay(day)}
											aria-pressed={start || end}
											onclick={() => pick(day)}
											onpointerenter={() => (hover = day)}
										>
											{Number(day.slice(8))}
										</button>
									{:else}
										<span></span>
									{/if}
								{/each}
							</div>
							{/if}
						</div>
					{/each}
				</div>
			</div>
		</div>

		<div class="flex flex-wrap items-center gap-2 border-t p-3">
			<DateField value={draftFrom} class="h-8 w-36" onCommit={typedFrom} />
			<span class="text-sm text-muted-foreground">s/d</span>
			<DateField value={draftTo} class="h-8 w-36" onCommit={typedTo} />

			<span class="ml-auto text-xs text-muted-foreground">
				{#if notice}
					<span class="text-destructive">{notice}</span>
				{:else if picking}
					Pilih tanggal akhir
				{:else if draftFrom && draftTo}
					{daysBetween(draftFrom, draftTo)} hari
				{/if}
			</span>
		</div>
	</div>
{/if}
