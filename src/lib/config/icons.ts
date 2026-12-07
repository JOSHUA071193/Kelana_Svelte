import type { Component } from 'svelte';

// Modul & general
import Boxes from '@lucide/svelte/icons/boxes';
import LayoutGrid from '@lucide/svelte/icons/layout-grid';
import Grid3x3 from '@lucide/svelte/icons/grid-3x3';
import Layers from '@lucide/svelte/icons/layers';
import Folder from '@lucide/svelte/icons/folder';
import FolderOpen from '@lucide/svelte/icons/folder-open';
import Archive from '@lucide/svelte/icons/archive';
import Box from '@lucide/svelte/icons/box';
import Package from '@lucide/svelte/icons/package';
import Package2 from '@lucide/svelte/icons/package-2';
import PackageCheck from '@lucide/svelte/icons/package-check';
import Container from '@lucide/svelte/icons/container';
import ComponentIcon from '@lucide/svelte/icons/component';
import Settings from '@lucide/svelte/icons/settings';
import Settings2 from '@lucide/svelte/icons/settings-2';
import Cog from '@lucide/svelte/icons/cog';
import Wrench from '@lucide/svelte/icons/wrench';
import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal';
import Gauge from '@lucide/svelte/icons/gauge';
import Funnel from '@lucide/svelte/icons/funnel';

// Business / commerce / finance
import ShoppingCart from '@lucide/svelte/icons/shopping-cart';
import ShoppingBag from '@lucide/svelte/icons/shopping-bag';
import Store from '@lucide/svelte/icons/store';
import Tag from '@lucide/svelte/icons/tag';
import Tags from '@lucide/svelte/icons/tags';
import BadgePercent from '@lucide/svelte/icons/badge-percent';
import Percent from '@lucide/svelte/icons/percent';
import CreditCard from '@lucide/svelte/icons/credit-card';
import Wallet from '@lucide/svelte/icons/wallet';
import Banknote from '@lucide/svelte/icons/banknote';
import Coins from '@lucide/svelte/icons/coins';
import Receipt from '@lucide/svelte/icons/receipt';
import Calculator from '@lucide/svelte/icons/calculator';
import TrendingUp from '@lucide/svelte/icons/trending-up';
import TrendingDown from '@lucide/svelte/icons/trending-down';
import ChartColumn from '@lucide/svelte/icons/chart-column';
import ChartBar from '@lucide/svelte/icons/chart-bar';
import ChartPie from '@lucide/svelte/icons/chart-pie';
import ChartLine from '@lucide/svelte/icons/chart-line';
import Landmark from '@lucide/svelte/icons/landmark';
import CircleDollarSign from '@lucide/svelte/icons/circle-dollar-sign';
import HandCoins from '@lucide/svelte/icons/hand-coins';
import PiggyBank from '@lucide/svelte/icons/piggy-bank';
import Scale from '@lucide/svelte/icons/scale';
import Gavel from '@lucide/svelte/icons/gavel';

// Buildings / logistics
import Building from '@lucide/svelte/icons/building';
import Building2 from '@lucide/svelte/icons/building-2';
import Factory from '@lucide/svelte/icons/factory';
import Warehouse from '@lucide/svelte/icons/warehouse';
import Truck from '@lucide/svelte/icons/truck';
import Ship from '@lucide/svelte/icons/ship';
import Plane from '@lucide/svelte/icons/plane';
import Bus from '@lucide/svelte/icons/bus';
import Car from '@lucide/svelte/icons/car';
import Forklift from '@lucide/svelte/icons/forklift';
import MapPin from '@lucide/svelte/icons/map-pin';
import Globe from '@lucide/svelte/icons/globe';
import Briefcase from '@lucide/svelte/icons/briefcase';

// People
import Users2 from '@lucide/svelte/icons/users-round';
import Users from '@lucide/svelte/icons/users';
import User from '@lucide/svelte/icons/user';
import UserCheck from '@lucide/svelte/icons/user-check';
import UserCog from '@lucide/svelte/icons/user-cog';
import UserPlus from '@lucide/svelte/icons/user-plus';
import UserMinus from '@lucide/svelte/icons/user-minus';
import Contact from '@lucide/svelte/icons/contact';
import IdCard from '@lucide/svelte/icons/id-card';
import SmilePlus from '@lucide/svelte/icons/smile-plus';
import Handshake from '@lucide/svelte/icons/handshake';

// Documents / files
import FileText from '@lucide/svelte/icons/file-text';
import FileCheck from '@lucide/svelte/icons/file-check';
import FilePlus from '@lucide/svelte/icons/file-plus';
import FileMinus from '@lucide/svelte/icons/file-minus';
import FileSpreadsheet from '@lucide/svelte/icons/file-spreadsheet';
import FileCog from '@lucide/svelte/icons/file-cog';
import Files from '@lucide/svelte/icons/files';
import Clipboard from '@lucide/svelte/icons/clipboard';
import ClipboardList from '@lucide/svelte/icons/clipboard-list';
import ClipboardCheck from '@lucide/svelte/icons/clipboard-check';
import ClipboardCopy from '@lucide/svelte/icons/clipboard-copy';
import BookOpenCheck from '@lucide/svelte/icons/book-open-check';
import Book from '@lucide/svelte/icons/book';
import Notebook from '@lucide/svelte/icons/notebook';
import NotebookText from '@lucide/svelte/icons/notebook-text';
import Bookmark from '@lucide/svelte/icons/bookmark';
import BookmarkCheck from '@lucide/svelte/icons/bookmark-check';
import Newspaper from '@lucide/svelte/icons/newspaper';
import Printer from '@lucide/svelte/icons/printer';

// Communication
import Mail from '@lucide/svelte/icons/mail';
import MessageSquare from '@lucide/svelte/icons/message-square';
import MessageCircle from '@lucide/svelte/icons/message-circle';
import Phone from '@lucide/svelte/icons/phone';
import Smartphone from '@lucide/svelte/icons/smartphone';
import Bell from '@lucide/svelte/icons/bell';
import BellRing from '@lucide/svelte/icons/bell-ring';
import Send from '@lucide/svelte/icons/send';
import Inbox from '@lucide/svelte/icons/inbox';

// Status / security
import Check from '@lucide/svelte/icons/check';
import CircleCheck from '@lucide/svelte/icons/circle-check';
import CheckCheck from '@lucide/svelte/icons/check-check';
import CircleX from '@lucide/svelte/icons/circle-x';
import CircleAlert from '@lucide/svelte/icons/circle-alert';
import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
import Info from '@lucide/svelte/icons/info';
import ShieldCheck from '@lucide/svelte/icons/shield-check';
import Shield from '@lucide/svelte/icons/shield';
import ShieldAlert from '@lucide/svelte/icons/shield-alert';
import Lock from '@lucide/svelte/icons/lock';
import LockOpen from '@lucide/svelte/icons/lock-open';
import Key from '@lucide/svelte/icons/key';

// Time
import Calendar from '@lucide/svelte/icons/calendar';
import CalendarCheck from '@lucide/svelte/icons/calendar-check';
import CalendarClock from '@lucide/svelte/icons/calendar-clock';
import Clock from '@lucide/svelte/icons/clock';
import Timer from '@lucide/svelte/icons/timer';
import Hourglass from '@lucide/svelte/icons/hourglass';
import RotateCcwClock from '@lucide/svelte/icons/rotate-ccw-clock';

// Tech / data
import Database from '@lucide/svelte/icons/database';
import Server from '@lucide/svelte/icons/server';
import Cloud from '@lucide/svelte/icons/cloud';
import HardDrive from '@lucide/svelte/icons/hard-drive';
import Cpu from '@lucide/svelte/icons/cpu';
import Wifi from '@lucide/svelte/icons/wifi';
import Link2 from '@lucide/svelte/icons/link';
import Share2 from '@lucide/svelte/icons/share-2';
import Repeat from '@lucide/svelte/icons/repeat';
import RefreshCw from '@lucide/svelte/icons/refresh-cw';
import Upload from '@lucide/svelte/icons/upload';
import Download from '@lucide/svelte/icons/download';
import Activity from '@lucide/svelte/icons/activity';
import Zap from '@lucide/svelte/icons/zap';
import Signal from '@lucide/svelte/icons/signal';
import Battery from '@lucide/svelte/icons/battery';
import Power from '@lucide/svelte/icons/power';
import Plug from '@lucide/svelte/icons/plug';

// Symbols / misc
import Star from '@lucide/svelte/icons/star';
import Flag from '@lucide/svelte/icons/flag';
import Heart from '@lucide/svelte/icons/heart';
import Award from '@lucide/svelte/icons/award';
import Trophy from '@lucide/svelte/icons/trophy';
import Target from '@lucide/svelte/icons/target';
import Compass from '@lucide/svelte/icons/compass';
import MapIcon from '@lucide/svelte/icons/map';
import Navigation from '@lucide/svelte/icons/navigation';
import Anchor from '@lucide/svelte/icons/anchor';
import Flame from '@lucide/svelte/icons/flame';
import Leaf from '@lucide/svelte/icons/leaf';
import Droplet from '@lucide/svelte/icons/droplet';
import Sun from '@lucide/svelte/icons/sun';
import Moon from '@lucide/svelte/icons/moon';
import Palette from '@lucide/svelte/icons/palette';
import ImageIcon from '@lucide/svelte/icons/image';
import Camera from '@lucide/svelte/icons/camera';
import Video from '@lucide/svelte/icons/video';
import Mic from '@lucide/svelte/icons/mic';
import Gift from '@lucide/svelte/icons/gift';
import Puzzle from '@lucide/svelte/icons/puzzle';
import WandSparkles from '@lucide/svelte/icons/wand-sparkles';
import Sparkles from '@lucide/svelte/icons/sparkles';
import Rocket from '@lucide/svelte/icons/rocket';
import Ruler from '@lucide/svelte/icons/ruler';
import Recycle from '@lucide/svelte/icons/recycle';
import Thermometer from '@lucide/svelte/icons/thermometer';
import Dumbbell from '@lucide/svelte/icons/dumbbell';

// Movement / scanning
import ArrowRight from '@lucide/svelte/icons/arrow-right';
import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';
import Move from '@lucide/svelte/icons/move';
import Maximize from '@lucide/svelte/icons/maximize';
import Scan from '@lucide/svelte/icons/scan';
import ScanLine from '@lucide/svelte/icons/scan-line';
import ScanBarcode from '@lucide/svelte/icons/scan-barcode';
import QrCode from '@lucide/svelte/icons/qr-code';
import Barcode from '@lucide/svelte/icons/barcode';

/** Curated icon catalog for Modul (and, if ever needed, Sub Modul) records — stored as a string key so the catalog stays serializable through SvelteKit load functions. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const ICON_REGISTRY: Record<string, Component<any>> = {
	boxes: Boxes,
	'layout-grid': LayoutGrid,
	'grid-3x3': Grid3x3,
	layers: Layers,
	folder: Folder,
	'folder-open': FolderOpen,
	archive: Archive,
	box: Box,
	package: Package,
	'package-2': Package2,
	'package-check': PackageCheck,
	container: Container,
	component: ComponentIcon,
	settings: Settings,
	'settings-2': Settings2,
	cog: Cog,
	wrench: Wrench,
	'sliders-horizontal': SlidersHorizontal,
	gauge: Gauge,
	funnel: Funnel,

	'shopping-cart': ShoppingCart,
	'shopping-bag': ShoppingBag,
	store: Store,
	tag: Tag,
	tags: Tags,
	'badge-percent': BadgePercent,
	percent: Percent,
	'credit-card': CreditCard,
	wallet: Wallet,
	banknote: Banknote,
	coins: Coins,
	receipt: Receipt,
	calculator: Calculator,
	'trending-up': TrendingUp,
	'trending-down': TrendingDown,
	'chart-column': ChartColumn,
	'chart-bar': ChartBar,
	'chart-pie': ChartPie,
	'chart-line': ChartLine,
	landmark: Landmark,
	'circle-dollar-sign': CircleDollarSign,
	'hand-coins': HandCoins,
	'piggy-bank': PiggyBank,
	scale: Scale,
	gavel: Gavel,

	building: Building,
	'building-2': Building2,
	factory: Factory,
	warehouse: Warehouse,
	truck: Truck,
	ship: Ship,
	plane: Plane,
	bus: Bus,
	car: Car,
	forklift: Forklift,
	'map-pin': MapPin,
	globe: Globe,
	briefcase: Briefcase,

	'users-2': Users2,
	users: Users,
	user: User,
	'user-check': UserCheck,
	'user-cog': UserCog,
	'user-plus': UserPlus,
	'user-minus': UserMinus,
	contact: Contact,
	'id-card': IdCard,
	'smile-plus': SmilePlus,
	handshake: Handshake,

	'file-text': FileText,
	'file-check': FileCheck,
	'file-plus': FilePlus,
	'file-minus': FileMinus,
	'file-spreadsheet': FileSpreadsheet,
	'file-cog': FileCog,
	files: Files,
	clipboard: Clipboard,
	'clipboard-list': ClipboardList,
	'clipboard-check': ClipboardCheck,
	'clipboard-copy': ClipboardCopy,
	'book-open-check': BookOpenCheck,
	book: Book,
	notebook: Notebook,
	'notebook-text': NotebookText,
	bookmark: Bookmark,
	'bookmark-check': BookmarkCheck,
	newspaper: Newspaper,
	printer: Printer,

	mail: Mail,
	'message-square': MessageSquare,
	'message-circle': MessageCircle,
	phone: Phone,
	smartphone: Smartphone,
	bell: Bell,
	'bell-ring': BellRing,
	send: Send,
	inbox: Inbox,

	check: Check,
	'circle-check': CircleCheck,
	'check-check': CheckCheck,
	'circle-x': CircleX,
	'circle-alert': CircleAlert,
	'triangle-alert': TriangleAlert,
	info: Info,
	'shield-check': ShieldCheck,
	shield: Shield,
	'shield-alert': ShieldAlert,
	lock: Lock,
	'lock-open': LockOpen,
	key: Key,

	calendar: Calendar,
	'calendar-check': CalendarCheck,
	'calendar-clock': CalendarClock,
	clock: Clock,
	timer: Timer,
	hourglass: Hourglass,
	'rotate-ccw-clock': RotateCcwClock,

	database: Database,
	server: Server,
	cloud: Cloud,
	'hard-drive': HardDrive,
	cpu: Cpu,
	wifi: Wifi,
	link: Link2,
	'share-2': Share2,
	repeat: Repeat,
	'refresh-cw': RefreshCw,
	upload: Upload,
	download: Download,
	activity: Activity,
	zap: Zap,
	signal: Signal,
	battery: Battery,
	power: Power,
	plug: Plug,

	star: Star,
	flag: Flag,
	heart: Heart,
	award: Award,
	trophy: Trophy,
	target: Target,
	compass: Compass,
	map: MapIcon,
	navigation: Navigation,
	anchor: Anchor,
	flame: Flame,
	leaf: Leaf,
	droplet: Droplet,
	sun: Sun,
	moon: Moon,
	palette: Palette,
	image: ImageIcon,
	camera: Camera,
	video: Video,
	mic: Mic,
	gift: Gift,
	puzzle: Puzzle,
	'wand-sparkles': WandSparkles,
	sparkles: Sparkles,
	rocket: Rocket,
	ruler: Ruler,
	recycle: Recycle,
	thermometer: Thermometer,
	dumbbell: Dumbbell,

	'arrow-right': ArrowRight,
	'arrow-left-right': ArrowLeftRight,
	'chevrons-up-down': ChevronsUpDown,
	move: Move,
	maximize: Maximize,
	scan: Scan,
	'scan-line': ScanLine,
	'scan-barcode': ScanBarcode,
	'qr-code': QrCode,
	barcode: Barcode
};

export const ICON_OPTIONS: { value: string; label: string }[] = Object.keys(ICON_REGISTRY).map((key) => ({
	value: key,
	label: key
}));

const FALLBACK_ICON = LayoutGrid;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function resolveIcon(name: string): Component<any> {
	return ICON_REGISTRY[name] ?? FALLBACK_ICON;
}
