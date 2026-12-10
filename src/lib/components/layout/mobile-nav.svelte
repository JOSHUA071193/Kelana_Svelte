<script lang="ts">
	import type { ModuleGroup } from '$lib/types';
	import { Button } from '$lib/components/ui/button';
	import * as Sheet from '$lib/components/ui/sheet';
	import SidebarNav from './sidebar-nav.svelte';
	import Menu from '@lucide/svelte/icons/menu';

	/** The sidebar as a drawer, opened from the hamburger at the left of the tab bar on small screens. */
	let { menu }: { menu: ModuleGroup[] } = $props();

	let open = $state(false);
</script>

<Sheet.Root bind:open>
	<Sheet.Trigger>
		{#snippet child({ props })}
			<Button {...props} variant="ghost" size="icon" class="my-auto size-8 shrink-0 lg:hidden">
				<Menu class="size-5" />
				<span class="sr-only">Buka menu</span>
			</Button>
		{/snippet}
	</Sheet.Trigger>
	<Sheet.Content side="left" class="w-72 bg-sidebar p-0 text-sidebar-foreground">
		<Sheet.Header class="border-b border-sidebar-border">
			<Sheet.Title class="flex items-center gap-2">
				<img src="/images/logo.png" alt="" class="size-8 object-contain" />
				Jaya Kelana ERP System
			</Sheet.Title>
		</Sheet.Header>
		<div class="flex-1 overflow-y-auto px-2 pb-4">
			<SidebarNav {menu} onNavigate={() => (open = false)} />
		</div>
		<div class="border-t border-sidebar-border px-3 py-2.5">
			<p class="truncate text-center text-[0.7rem] text-sidebar-foreground/40">
				© 2020 PT. PowerGEN Infotech System
			</p>
		</div>
	</Sheet.Content>
</Sheet.Root>
