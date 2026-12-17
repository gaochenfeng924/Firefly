import fs from "node:fs";
import path from "node:path";
import { valueAt } from "./config/schema";
import { loadConfig } from "./config/reader";
import { updateConfig } from "./config/writer";
import { findReferences, listMedia, uploadMedia, type MediaItem } from "./media";
import { AppError, resolveInside } from "./types";

/** 一张可管理的图片位：对应某个配置文件里的一条路径 */
export interface ImageSlotDef {
	id: string;
	label: string;
	description: string;
	file: string;
	exportName: string;
	path: (string | number)[];
	multiple: boolean;
	group: string;
}

export interface ImageSlot extends ImageSlotDef {
	values: string[];
	previews: string[];
}

const CFG = "src/config/";

/** 需要在图片管理页里出现的图片位 */
export const IMAGE_SLOTS: ImageSlotDef[] = [
	{
		id: "avatar", label: "头像", description: "侧边栏个人资料卡片与分享海报上的头像",
		file: CFG + "profileConfig.ts", exportName: "profileConfig", path: ["avatar"],
		multiple: false, group: "个人形象",
	},
	{
		id: "logo", label: "导航栏 Logo", description: "导航栏左侧标题旁的小图标",
		file: CFG + "siteConfig.ts", exportName: "siteConfig", path: ["navbar", "logo", "value"],
		multiple: false, group: "个人形象",
	},
	{
		id: "desktop", label: "桌面端壁纸", description: "可放多张，按轮播配置随机或依次显示",
		file: CFG + "backgroundWallpaper.ts", exportName: "backgroundWallpaper", path: ["src", "desktop"],
		multiple: true, group: "主页与背景",
	},
	{
		id: "mobile", label: "移动端壁纸", description: "手机竖屏使用的背景图，可放多张",
		file: CFG + "backgroundWallpaper.ts", exportName: "backgroundWallpaper", path: ["src", "mobile"],
		multiple: true, group: "主页与背景",
	},
	{
		id: "cover", label: "封面回退图", description: "随机封面 API 全部失败时使用的备用图",
		file: CFG + "coverImageConfig.ts", exportName: "coverImageConfig", path: ["randomCoverImage", "fallback"],
		multiple: false, group: "主页与背景",
	},
	{
		id: "ad", label: "侧边栏广告图", description: "右侧栏第一个广告位组件里的图片",
		file: CFG + "sidebarConfig.ts", exportName: "sidebarLayoutConfig",
		path: ["rightComponents", "type=advertisement", "specificConfig", "ad", "image", "src"],
		multiple: false, group: "其它图片",
	},
	{
		id: "alipay", label: "支付宝收款码", description: "打赏页展示的支付宝二维码",
		file: CFG + "sponsorConfig.ts", exportName: "sponsorConfig",
		path: ["methods", "name=支付宝", "qrCode"],
		multiple: false, group: "其它图片",
	},
	{
		id: "wechat", label: "微信收款码", description: "打赏页展示的微信二维码",
		file: CFG + "sponsorConfig.ts", exportName: "sponsorConfig",
		path: ["methods", "name=微信", "qrCode"],
		multiple: false, group: "其它图片",
	},
];

const MIME: Record<string, string> = {
	".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
	".gif": "image/gif", ".webp": "image/webp", ".avif": "image/avif", ".svg": "image/svg+xml",
};

/** 把配置里的图片路径转成能直接在界面里显示的地址；本地文件读成 data URL */
export function toPreview(root: string, value: string): string {
	if (!value) return "";
	if (/^https?:\/\//i.test(value) || value.startsWith("data:")) return value;
	const rel = value.startsWith("/") ? `public${value}` : `src/${value}`;
	try {
		const file = resolveInside(root, rel);
		const stat = fs.statSync(file);
		if (!stat.isFile() || stat.size > 4 * 1024 * 1024) return "";
		const mime = MIME[path.extname(file).toLowerCase()] ?? "image/png";
		return `data:${mime};base64,${fs.readFileSync(file).toString("base64")}`;
	} catch {
		return "";
	}
}

function defOf(id: string): ImageSlotDef {
	const def = IMAGE_SLOTS.find((s) => s.id === id);
	if (!def) throw new AppError("BAD_SLOT", `未知的图片位：${id}`);
	return def;
}

async function rawAt(root: string, def: ImageSlotDef): Promise<unknown> {
	const loaded = await loadConfig(root, def.file, def.exportName);
	return valueAt(loaded.value, def.path);
}

function asStrings(raw: unknown, multiple: boolean): string[] {
	if (multiple) {
		if (Array.isArray(raw)) return raw.filter((x): x is string => typeof x === "string");
		return typeof raw === "string" ? [raw] : [];
	}
	return typeof raw === "string" ? [raw] : [];
}

export async function listSlots(root: string): Promise<ImageSlot[]> {
	const out: ImageSlot[] = [];
	for (const def of IMAGE_SLOTS) {
		let values: string[] = [];
		try { values = asStrings(await rawAt(root, def), def.multiple); }
		catch { /* 单个配置读不到时仍展示空槽位，不阻断整页 */ }
		out.push({ ...def, values, previews: values.map((v) => toPreview(root, v)) });
	}
	return out;
}

export type LibraryItem = MediaItem & { preview: string };

export interface AssetsOverview {
	slots: ImageSlot[];
	library: LibraryItem[];
}

export async function overview(root: string): Promise<AssetsOverview> {
	return {
		slots: await listSlots(root),
		library: listMedia(root).map((i) => ({ ...i, preview: toPreview(root, i.url) })),
	};
}

export interface BrowserItem {
	key: string;
	name: string;
	url: string;
	preview: string;
	/** 文件大小（字节）；远程图片或读不到的文件为 null */
	size: number | null;
	source: "upload" | "asset" | "remote";
}

export interface BrowserCollection {
	id: string;
	label: string;
	description: string;
	group: string;
	multiple: boolean;
	items: BrowserItem[];
}

export interface BrowserData {
	collections: BrowserCollection[];
	/** 「全部文件」视图：public/uploads 里的所有图片 */
	library: BrowserItem[];
}

function sourceOf(value: string): BrowserItem["source"] {
	if (/^https?:\/\//i.test(value) || value.startsWith("data:")) return "remote";
	if (value.startsWith("/uploads/") || value.startsWith("/")) return "upload";
	return "asset";
}

/** 本地文件才能拿到大小；远程图片与失效路径返回 null */
function sizeOf(root: string, value: string): number | null {
	if (sourceOf(value) === "remote") return null;
	const rel = value.startsWith("/") ? `public${value}` : `src/${value}`;
	try {
		const stat = fs.statSync(resolveInside(root, rel));
		return stat.isFile() ? stat.size : null;
	} catch {
		return null;
	}
}

/** 供文件夹式页表使用：集合 = 配置项里正在生效的图片，library = uploads 里的全部文件 */
export async function browser(root: string): Promise<BrowserData> {
	const slots = await listSlots(root);
	const collections: BrowserCollection[] = slots.map((slot) => ({
		id: slot.id,
		label: slot.label,
		description: slot.description,
		group: slot.group,
		multiple: slot.multiple,
		items: slot.values.map((value, i) => ({
			key: `${slot.id}:${i}`,
			name: path.basename(value) || value,
			url: value,
			preview: slot.previews[i] ?? "",
			size: sizeOf(root, value),
			source: sourceOf(value),
		})),
	}));
	const library: BrowserItem[] = listMedia(root).map((i) => ({
		key: `lib:${i.fileName}`,
		name: i.fileName,
		url: i.url,
		preview: toPreview(root, i.url),
		size: i.size,
		source: "upload" as const,
	}));
	return { collections, library };
}

/** 上传本地图片并写入对应配置位；multiple 时默认追加，传 index 则替换该张 */
export async function uploadToSlot(
	root: string,
	slotId: string,
	sourceFile: string,
	index?: number,
): Promise<{ slot: string; url: string }> {
	const def = defOf(slotId);
	const item = uploadMedia(root, sourceFile);
	const raw = await rawAt(root, def);
	const current = asStrings(raw, def.multiple);
	let target: (string | number)[];
	if (def.multiple) {
		const i = index ?? current.length;
		if (i < 0 || i > current.length) throw new AppError("BAD_INDEX", "图片序号超出范围");
		target = [...def.path, i];
	} else target = def.path;
	await updateConfig(root, def.file, def.exportName, [{ path: target, value: item.url }]);
	return { slot: slotId, url: item.url };
}

/** 从媒体库挑一张 / 手填 URL，写入或替换某个图片位 */
export async function setSlotValue(
	root: string,
	slotId: string,
	value: string,
	index?: number,
): Promise<{ slot: string; value: string }> {
	const def = defOf(slotId);
	const raw = await rawAt(root, def);
	const current = asStrings(raw, def.multiple);
	let target: (string | number)[];
	if (def.multiple) {
		const i = index ?? current.length;
		if (i < 0 || i > current.length) throw new AppError("BAD_INDEX", "图片序号超出范围");
		target = [...def.path, i];
	} else {
		target = def.path;
	}
	await updateConfig(root, def.file, def.exportName, [{ path: target, value }]);
	return { slot: slotId, value };
}

/** 删除壁纸里的某一张；单图位则清空 */
export async function removeSlotValue(root: string, slotId: string, index: number): Promise<boolean> {
	const def = defOf(slotId);
	const raw = await rawAt(root, def);
	const current = asStrings(raw, def.multiple);
	if (def.multiple) {
		if (index < 0 || index >= current.length) throw new AppError("BAD_INDEX", "图片序号超出范围");
		await updateConfig(root, def.file, def.exportName, [{ path: [...def.path, index], remove: true }]);
	} else {
		await updateConfig(root, def.file, def.exportName, [{ path: def.path, value: "" }]);
	}
	return true;
}

/** 批量移出集合：倒序删除，避免索引漂移；返回实际移除数量 */
export async function removeSlotValues(root: string, slotId: string, indices: number[]): Promise<number> {
	const def = defOf(slotId);
	const current = asStrings(await rawAt(root, def), def.multiple);
	const unique = [...new Set(indices)]
		.filter((i) => Number.isInteger(i) && i >= 0 && i < current.length)
		.sort((a, b) => b - a);
	if (!unique.length) return 0;
	for (const i of unique) await removeSlotValue(root, slotId, i);
	return unique.length;
}

/** 删除前检查：每个 uploads 文件被哪些文章 / 配置引用 */
export function deletionRefs(root: string, fileNames: string[]): Record<string, string[]> {
	const out: Record<string, string[]> = {};
	for (const name of new Set(fileNames.map(String))) {
		if (!/^[\w.-]+$/.test(name) || name.includes("..")) continue;
		out[name] = findReferences(root, name);
	}
	return out;
}

/** 删除某张上传图片时，自动把配置集合里指向它的条目也清掉，避免留下破图 */
async function cleanupSlotReferences(root: string, url: string): Promise<string[]> {
	const cleaned: string[] = [];
	for (const def of IMAGE_SLOTS) {
		let values: string[] = [];
		try { values = asStrings(await rawAt(root, def), def.multiple); }
		catch { continue; }
		const hits = values
			.map((v, i) => (v === url ? i : -1))
			.filter((i) => i >= 0)
			.sort((a, b) => b - a);
		for (const i of hits) {
			try {
				await removeSlotValue(root, def.id, i);
				cleaned.push(`${def.label}${def.multiple ? ` 第${i + 1}张` : ""}`);
			} catch { /* 单个槽位写失败不影响其它槽位与文件删除 */ }
		}
	}
	return cleaned;
}

export interface DeleteFilesResult {
	removed: string[];
	/** 自动从配置集合里清掉的引用说明 */
	cleaned: string[];
	/** 仍存在的引用（文章正文等），删除后会显示破图，需要用户自行处理 */
	remaining: Record<string, string[]>;
}

/**
 * 把 public/uploads 里的图片移入系统回收站（可恢复），并同步清理配置集合中的引用。
 * trash 回调由主进程注入（Electron shell.trashItem），服务层保持纯 Node 可测试。
 */
export async function deleteLibraryFiles(
	root: string,
	fileNames: string[],
	trash: (file: string) => Promise<void>,
): Promise<DeleteFilesResult> {
	const dir = resolveInside(root, "public/uploads");
	const targets: { name: string; file: string }[] = [];
	for (const name of new Set(fileNames.map(String))) {
		if (!/^[\w.-]+$/.test(name) || name.includes("..")) {
			throw new AppError("BAD_NAME", `文件名不合法：${name}`);
		}
		const file = resolveInside(dir, name);
		if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
			throw new AppError("NOT_FOUND", `图片不存在：${name}`);
		}
		targets.push({ name, file });
	}
	if (!targets.length) throw new AppError("EMPTY", "没有可删除的图片");

	const cleaned: string[] = [];
	const remaining: Record<string, string[]> = {};
	// 先清理配置引用，再移动文件：即使回收站操作失败，也不会留下指向已删文件的配置
	for (const t of targets) {
		cleaned.push(...await cleanupSlotReferences(root, `/uploads/${t.name}`));
		const left = findReferences(root, t.name);
		if (left.length) remaining[t.name] = left;
	}
	const removed: string[] = [];
	for (const t of targets) {
		await trash(t.file);
		removed.push(t.name);
	}
	return { removed, cleaned, remaining };
}
