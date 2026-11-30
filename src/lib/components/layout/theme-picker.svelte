<script lang="ts">
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import { Button } from '$lib/components/ui/button';
	import { mergeProps } from 'bits-ui';
	import Tip from '$lib/components/shared/tip.svelte';
	import {
		FONT_GROUPS,
		FONT_OPTIONS,
		PALETTE_GROUPS,
		RADIUS_OPTIONS,
		SCALE_OPTIONS,
		SIDEBAR_STYLES,
		THEME_COLORS,
		THEME_MODES,
		THEME_PALETTES,
		type ThemeMode
	} from '$lib/config/theme';
	import {
		theme,
		setThemeMode,
		setThemeColor,
		setThemeFont,
		setThemePalette,
		setSidebarStyle,
		setThemeRadius,
		setThemeScale
	} from '$lib/theme.svelte';
	import { cn } from '$lib/utils';
	import Palette from '@lucide/svelte/icons/palette';
	import Sun from '@lucide/svelte/icons/sun';
	import Moon from '@lucide/svelte/icons/moon';
	import Monitor from '@lucide/svelte/icons/monitor';
	import Check from '@lucide/svelte/icons/check';

	const MODE_ICON: Record<ThemeMode, typeof Sun> = { light: Sun, dark: Moon, system: Monitor };
	const MODE_LABEL: Record<ThemeMode, string> = { light: 'Terang', dark: 'Gelap', system: 'Sistem' };

	/** The signature accent's swatch, for the dot on each palette preview. */
	function accentSwatch(accent: string): string {
		return (THEME_COLORS.find((c) => c.value === accent) ?? THEME_COLORS[0]).swatch;
	}

	/** What each font group is *for*, which is more useful here than its typographic name. */
	const FONT_GROUP_LABEL: Record<(typeof FONT_GROUPS)[number], string> = {
		Sans: 'Antarmuka',
		Serif: 'Serif',
		Mono: 'Angka / Monospace'
	};

	const SECTION = 'px-0.5 pb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase';
	const SUBSECTION = 'px-0.5 pb-1.5 text-[10px] font-medium tracking-wide text-muted-foreground/70';
	const CHIP =
		'rounded-md border px-2 py-1.5 text-xs transition-colors hover:bg-accent hover:text-accent-foreground';
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Tip label="Tampilan">
				{#snippet children(tip)}
					<Button {...mergeProps(props, tip)} variant="ghost" size="icon">
						<Palette class="size-4.5" />
						<span class="sr-only">Tampilan</span>
					</Button>
				{/snippet}
			</Tip>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="max-h-[min(36rem,80vh)] w-80 overflow-y-auto p-3">
		<p class={SECTION}>Mode</p>
		<div class="mb-4 grid grid-cols-3 gap-1.5">
			{#each THEME_MODES as mode (mode)}
				{@const Icon = MODE_ICON[mode]}
				<button
					type="button"
					onclick={() => setThemeMode(mode)}
					class={cn(
						'flex flex-col items-center gap-1 rounded-md border px-2 py-2 text-xs transition-colors hover:bg-accent',
						theme.mode === mode ? 'border-primary bg-accent' : 'border-transparent'
					)}
				>
					<Icon class="size-4" />
					{MODE_LABEL[mode]}
				</button>
			{/each}
		</div>

		<p class={SECTION}>Palet</p>
		{#each PALETTE_GROUPS as group (group)}
			<p class={SUBSECTION}>{group}</p>
			<div class="mb-2.5 grid grid-cols-4 gap-1.5">
				{#each THEME_PALETTES.filter((p) => p.group === group) as opt (opt.value)}
					<button
						type="button"
						title={opt.label}
						onclick={() => setThemePalette(opt.value, opt.accent)}
						class={cn(
							'rounded-md border p-1 text-left transition-colors hover:bg-accent',
							theme.palette === opt.value ? 'border-primary bg-accent' : 'border-transparent'
						)}
					>
						<!-- data-palette makes this element resolve that palette's own tokens (see the
						     bare-attribute selector in app.css), so the swatch is the real thing in the
						     mode currently on screen, not a copied approximation. -->
						<span data-palette={opt.value} class="flex h-8 overflow-hidden rounded-sm border">
							<span class="w-1/3 bg-sidebar"></span>
							<span class="relative flex-1 bg-background">
								<span
									class="absolute bottom-1 left-1 size-1.5 rounded-full"
									style="background-color: {accentSwatch(opt.accent)}"
								></span>
							</span>
						</span>
						<span class="mt-1 block truncate text-center text-[10px] leading-tight">
							{opt.label}
						</span>
					</button>
				{/each}
			</div>
		{/each}

		<p class="{SECTION} mt-2">Warna Aksen</p>
		<div class="mb-4 grid grid-cols-6 gap-1.5">
			{#each THEME_COLORS as opt (opt.value)}
				<button
					type="button"
					title={opt.label}
					onclick={() => setThemeColor(opt.value)}
					class={cn(
						'relative flex size-8 items-center justify-center rounded-full ring-offset-2 ring-offset-popover transition-shadow',
						theme.color === opt.value && 'ring-2 ring-foreground'
					)}
					style="background-color: {opt.swatch}"
				>
					{#if theme.color === opt.value}
						<Check class="size-4 text-white mix-blend-difference" />
					{/if}
				</button>
			{/each}
		</div>

		<p class={SECTION}>Sidebar</p>
		<div class="mb-4 grid grid-cols-3 gap-1.5">
			{#each SIDEBAR_STYLES as opt (opt.value)}
				<button
					type="button"
					onclick={() => setSidebarStyle(opt.value)}
					class={cn(CHIP, theme.sidebar === opt.value ? 'border-primary bg-accent' : 'border-border')}
				>
					{opt.label}
				</button>
			{/each}
		</div>

		<p class={SECTION}>Sudut</p>
		<div class="mb-4 grid grid-cols-3 gap-1.5">
			{#each RADIUS_OPTIONS as opt (opt.value)}
				<button
					type="button"
					onclick={() => setThemeRadius(opt.value)}
					class={cn(
						'flex flex-col items-center gap-1.5 border px-2 py-2 text-xs transition-colors hover:bg-accent',
						theme.radius === opt.value ? 'border-primary bg-accent' : 'border-border'
					)}
					style="border-radius: {opt.size === '0rem' ? '0.125rem' : opt.size}"
				>
					<!-- Preview square carries the option's own radius, so the choice is visible
					     before it is applied. -->
					<span
						class="size-4 border-2 border-current"
						style="border-radius: calc({opt.size} / 1.5)"
					></span>
					{opt.label}
				</button>
			{/each}
		</div>

		<p class={SECTION}>Ukuran</p>
		<div class="mb-4 grid grid-cols-3 gap-1.5">
			{#each SCALE_OPTIONS as opt (opt.value)}
				<button
					type="button"
					onclick={() => setThemeScale(opt.value)}
					class={cn(
						'flex flex-col items-center justify-end gap-1 rounded-md border px-2 py-2 transition-colors hover:bg-accent',
						theme.scale === opt.value ? 'border-primary bg-accent' : 'border-border'
					)}
				>
					<!-- Each label is drawn at the size it selects. -->
					<span style="font-size: calc({opt.size} * 0.8)">Aa</span>
					<span class="text-xs">{opt.label}</span>
				</button>
			{/each}
		</div>

		<p class={SECTION}>Font</p>
		<!-- No scroller of its own: the dropdown already scrolls, and nesting a second one
		     made the list catch the wheel and strand the sections below it. -->
		{#each FONT_GROUPS as group (group)}
			<p class={SUBSECTION}>{FONT_GROUP_LABEL[group]}</p>
			<div class="mb-2 flex flex-col gap-0.5">
				{#each FONT_OPTIONS.filter((f) => f.group === group) as opt (opt.value)}
					<button
						type="button"
						onclick={() => setThemeFont(opt.value)}
						class={cn(
							'flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent',
							theme.font === opt.value && 'bg-accent'
						)}
						style="font-family: {opt.family}"
					>
						<span class="truncate">{opt.label}</span>
						<!-- Digits in the preview too: on an ERP screen the figures are what the
						     font has to get right, and they differ far more than the letters do. -->
						<span class="flex shrink-0 items-center gap-2">
							<span class="text-xs text-muted-foreground">0123</span>
							{#if theme.font === opt.value}
								<Check class="size-3.5 text-primary" />
							{/if}
						</span>
					</button>
				{/each}
			</div>
		{/each}
	</DropdownMenu.Content>
</DropdownMenu.Root>
