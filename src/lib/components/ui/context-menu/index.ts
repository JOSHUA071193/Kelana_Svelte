import { ContextMenu as ContextMenuPrimitive } from 'bits-ui';

import Content from './context-menu-content.svelte';
import Item from './context-menu-item.svelte';
import Separator from './context-menu-separator.svelte';
import Label from './context-menu-label.svelte';

const Root = ContextMenuPrimitive.Root;
const Trigger = ContextMenuPrimitive.Trigger;
const Group = ContextMenuPrimitive.Group;
const Sub = ContextMenuPrimitive.Sub;
const SubTrigger = ContextMenuPrimitive.SubTrigger;
const SubContent = ContextMenuPrimitive.SubContent;
const Portal = ContextMenuPrimitive.Portal;

export {
	Root,
	Trigger,
	Content,
	Item,
	Separator,
	Label,
	Group,
	Sub,
	SubTrigger,
	SubContent,
	Portal,
	//
	Root as ContextMenu,
	Trigger as ContextMenuTrigger,
	Content as ContextMenuContent,
	Item as ContextMenuItem,
	Separator as ContextMenuSeparator,
	Label as ContextMenuLabel,
	Group as ContextMenuGroup,
	Sub as ContextMenuSub,
	SubTrigger as ContextMenuSubTrigger,
	SubContent as ContextMenuSubContent,
	Portal as ContextMenuPortal
};
