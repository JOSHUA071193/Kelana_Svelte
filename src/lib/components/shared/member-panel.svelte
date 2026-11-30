<script lang="ts">
	import { Checkbox } from '$lib/components/ui/checkbox';
	import { formatDate } from '$lib/format';
	import type { MemberInfo } from '$lib/types/member';

	/** The MEMBER strip the old master pages show above their grid (COT `UserLogin_Member`). */
	let { member }: { member: MemberInfo | null } = $props();
</script>

{#if member}
	<section class="mt-4 overflow-hidden rounded-md border">
		<div class="border-b bg-muted/40 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
			Member
		</div>
		<div class="grid grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_auto_auto] text-sm">
			<div class="border-b px-3 py-1.5 text-xs text-muted-foreground">Member Name</div>
			<div class="border-b border-l px-3 py-1.5 text-xs text-muted-foreground">Address</div>
			<div class="border-b border-l px-3 py-1.5 text-center text-xs text-muted-foreground">Aktif</div>
			<div class="border-b border-l px-3 py-1.5 text-xs text-muted-foreground">Joint Date</div>
			<div class="truncate px-3 py-2 font-medium" title={member.name}>{member.name}</div>
			<div class="truncate border-l px-3 py-2" title={member.address}>{member.address}</div>
			<div class="flex items-center justify-center border-l px-3 py-2">
				<Checkbox checked={member.aktif} disabled aria-label="Aktif" />
			</div>
			<div class="border-l px-3 py-2 whitespace-nowrap tabular-nums">{member.jointDate ? formatDate(member.jointDate) : '-'}</div>
		</div>
	</section>
{/if}
