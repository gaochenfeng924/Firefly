import { loadConfig } from "./config/reader";
import { updateConfig, type WriteResult } from "./config/writer";

export interface NavPreset {
	name: string;
	url: string;
	enabled: boolean;
}

export interface NavbarData {
	presets: Record<string, NavPreset>;
	pages: Record<string, boolean>;
}

const NAV_FILE = "src/config/navBarConfig.ts";
const SITE_FILE = "src/config/siteConfig.ts";

export async function getNavbar(root: string): Promise<NavbarData> {
	const presets = await loadConfig(root, NAV_FILE, "LinkPresets");
	const site = await loadConfig(root, SITE_FILE, "siteConfig");
	const raw = (presets.value ?? {}) as Record<string, Record<string, unknown>>;
	const pages = ((site.value as Record<string, unknown>)?.pages ?? {}) as Record<string, boolean>;
	const out: Record<string, NavPreset> = {};
	for (const [key, value] of Object.entries(raw)) {
		const enabled = key in pages ? pages[key] : true;
		out[key] = {
			name: String(value?.name ?? key),
			url: String(value?.url ?? ""),
			enabled: enabled !== false,
		};
	}
	return { presets: out, pages };
}

export async function savePreset(
	root: string,
	key: string,
	name: string,
	url: string,
): Promise<WriteResult> {
	return updateConfig(root, NAV_FILE, "LinkPresets", [
		{ path: [key, "name"], value: name },
		{ path: [key, "url"], value: url },
	]);
}

export async function savePages(root: string, pages: Record<string, boolean>): Promise<WriteResult> {
	const updates = Object.entries(pages).map(([key, value]) => ({ path: ["pages", key], value }));
	return updateConfig(root, SITE_FILE, "siteConfig", updates);
}
