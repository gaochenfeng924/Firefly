import fs from "node:fs";
import path from "node:path";
import { app } from "electron";

interface StoreData {
	recent: string[];
	lastProject?: string;
}

let cache: StoreData = { recent: [] };

function file(): string {
	return path.join(app.getPath("userData"), "firefly-admin.json");
}

export function loadStore(): StoreData {
	try {
		const raw = fs.readFileSync(file(), "utf8");
		const data = JSON.parse(raw) as StoreData;
		cache = { recent: Array.isArray(data.recent) ? data.recent : [], lastProject: data.lastProject };
	} catch {
		cache = { recent: [] };
	}
	return cache;
}

function save(): void {
	try {
		fs.mkdirSync(path.dirname(file()), { recursive: true });
		fs.writeFileSync(file(), JSON.stringify(cache, null, 2), "utf8");
	} catch {
		/* 持久化失败不影响使用 */
	}
}

export function getRecent(): string[] {
	return [...cache.recent];
}

export function getLastProject(): string | undefined {
	return cache.lastProject;
}

export function addRecent(root: string): void {
	cache.recent = [root, ...cache.recent.filter((r) => r !== root)].slice(0, 10);
	cache.lastProject = root;
	save();
}

export function forgetProject(root: string): void {
	cache.recent = cache.recent.filter((r) => r !== root);
	if (cache.lastProject === root) cache.lastProject = undefined;
	save();
}
