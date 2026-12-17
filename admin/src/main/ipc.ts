import fs from "node:fs";
import path from "node:path";
import { BrowserWindow, app, dialog, ipcMain, shell } from "electron";
import {
	browser as assetsBrowser, deleteLibraryFiles, deletionRefs,
	overview as assetsOverview, removeSlotValue, removeSlotValues, setSlotValue, uploadToSlot,
} from "./services/assets";
import { getStats } from "./services/dashboard";
import { createDynamic, deleteDynamic, getDynamic, listDynamics, updateDynamic } from "./services/dynamics";
import { getFriends, saveFriends, saveFriendsPage } from "./services/friends";
import { gitCommit, gitDiff, gitDiscard, gitInfo, gitPull, gitPush, gitStageAll, gitStatus, pullPreview } from "./services/git";
import { deleteMedia, findReferences, listMedia, renameMedia, uploadMedia } from "./services/media";
import { getNavbar, savePages, savePreset } from "./services/navbar";
import { getProjectInfo, openProject, validateProject } from "./services/project";
import { buildStart, checkEnv, devStart, installStart, previewInfo, status as processStatus, stop } from "./services/process";
import { createPost, deletePost, exportPost, getPost, importPost, listPosts, updatePost } from "./services/posts";
import { getSpec, listSpecs, updateSpec } from "./services/specs";
import { fail, getRoot, ok, peekRoot, setRoot, toError, type IpcResult } from "./services/types";
import { getSchema, valueAt } from "./services/config/schema";
import { loadConfig, configFiles } from "./services/config/reader";
import { updateConfig, writeConfigRaw } from "./services/config/writer";
import { addRecent, forgetProject, getLastProject, getRecent } from "./store";

type Handler = (...args: unknown[]) => unknown | Promise<unknown>;

function handle(channel: string, fn: Handler): void {
	ipcMain.handle(channel, async (_event, ...args: unknown[]): Promise<IpcResult<unknown>> => {
		try {
			return ok(await fn(...args));
		} catch (e) {
			return fail(toError(e).code, toError(e).message, toError(e).detail);
		}
	});
}

function broadcast(channel: string, payload: unknown): void {
	for (const win of BrowserWindow.getAllWindows()) win.webContents.send(channel, payload);
}

function root(): string {
	return getRoot();
}

export function registerIpc(): void {
	// ---- 项目 ----
	handle("project:select", async () => {
		const res = await dialog.showOpenDialog({ properties: ["openDirectory"], title: "选择 Firefly 博客文件夹" });
		if (res.canceled || res.filePaths.length === 0) return null;
		return res.filePaths[0];
	});
	handle("project:validate", (p) => validateProject(String(p ?? "")));
	handle("project:open", (p) => {
		const info = openProject(String(p ?? ""));
		addRecent(info.root);
		broadcast("project:changed", info);
		return info;
	});
	handle("project:recent", () =>
		getRecent().map((p) => ({ path: p, valid: validateProject(p).valid })),
	);
	handle("project:current", async () => (peekRoot() ? await getProjectInfo() : null));
	handle("project:forget", (p) => { forgetProject(String(p ?? "")); return true; });
	handle("project:last", () => getLastProject() ?? null);
	handle("project:restore", async (p) => {
		const candidate = String(p ?? "");
		if (!candidate || !validateProject(candidate).valid) return null;
		const info = openProject(candidate);
		addRecent(info.root);
		return info;
	});

	// ---- 仪表盘 ----
	handle("dashboard:stats", () => getStats(root()));

	// ---- 文章 ----
	handle("posts:list", () => listPosts(root()));
	handle("posts:get", (slug) => getPost(root(), String(slug)));
	handle("posts:create", (input) => createPost(root(), input as never));
	handle("posts:update", (slug, input) => updatePost(root(), String(slug), input as never));
	handle("posts:delete", (slug) => { deletePost(root(), String(slug)); return true; });
	handle("posts:import", async (filePath) => {
		let target = String(filePath ?? "");
		if (!target) {
			const res = await dialog.showOpenDialog({
				properties: ["openFile"],
				filters: [{ name: "Markdown", extensions: ["md", "mdx"] }],
				title: "选择要导入的文章",
			});
			if (res.canceled || res.filePaths.length === 0) return null;
			target = res.filePaths[0];
		}
		return importPost(root(), target);
	});
	handle("posts:export", (slug) => exportPost(root(), String(slug)));

	// ---- 动态 ----
	handle("dynamics:list", () => listDynamics(root()));
	handle("dynamics:get", (slug) => getDynamic(root(), String(slug)));
	handle("dynamics:create", (input) => createDynamic(root(), input as never));
	handle("dynamics:update", (slug, input) => updateDynamic(root(), String(slug), input as never));
	handle("dynamics:delete", (slug) => { deleteDynamic(root(), String(slug)); return true; });

	// ---- 单页 ----
	handle("specs:list", () => listSpecs(root()));
	handle("specs:get", (name) => getSpec(root(), String(name)));
	handle("specs:update", (name, content) => updateSpec(root(), String(name), String(content)));

	// ---- 配置 ----
	handle("config:schema", (group) => getSchema(group ? String(group) : undefined));
	handle("config:get", async (group) => {
		const groups = getSchema(group ? String(group) : undefined);
		const r = root();
		const out: Record<string, { file: string; exportName: string; values: Record<string, unknown>; source: string }> = {};
		for (const g of groups) {
			if (!g.fields.length) continue;
			const file = g.fields[0].file;
			const exportName = g.fields[0].exportName;
			const loaded = await loadConfig(r, file, exportName);
			const values: Record<string, unknown> = {};
			for (const f of g.fields) values[f.key] = valueAt(loaded.value, f.path) ?? null;
			out[g.id] = { file, exportName, values, source: loaded.source };
		}
		return out;
	});
	handle("config:update", async (group, values) => {
		const groups = getSchema(String(group));
		if (!groups.length) return [];
		const r = root();
		const v = (values ?? {}) as Record<string, unknown>;
		const byFile = new Map<string, { exportName: string; updates: { path: (string | number)[]; value: unknown }[] }>();
		for (const f of groups[0].fields) {
			if (!(f.key in v)) continue;
			const key = `${f.file}|${f.exportName}`;
			if (!byFile.has(key)) byFile.set(key, { exportName: f.exportName, updates: [] });
			byFile.get(key)?.updates.push({ path: f.path, value: v[f.key] });
		}
		const results = [];
		for (const [key, payload] of byFile) {
			const file = key.split("|")[0];
			results.push(await updateConfig(r, file, payload.exportName, payload.updates));
		}
		return results.map((x) => ({ file: x.file, diff: x.diff }));
	});
	handle("config:files", () => configFiles(root()));
	handle("config:rawGet", (file) => {
		const p = path.join(root(), String(file));
		const rel = path.relative(root(), p);
		if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("路径超出范围");
		return fs.readFileSync(p, "utf8");
	});
	handle("config:rawSet", (file, content) => {
		const res = writeConfigRaw(root(), String(file), String(content));
		return { file: res.file, diff: res.diff };
	});

	// ---- 友链 / 导航 ----
	handle("friends:get", () => getFriends(root()));
	handle("friends:update", async (friends) => (await saveFriends(root(), friends as never)).diff);
	handle("friends:pageUpdate", async (page) => (await saveFriendsPage(root(), page as never)).diff);
	handle("navbar:get", () => getNavbar(root()));
	handle("navbar:updatePreset", async (key, name, url) => (await savePreset(root(), String(key), String(name), String(url))).diff);
	handle("navbar:updatePages", async (pages) => (await savePages(root(), pages as never)).diff);

	// ---- 媒体库 ----
	handle("media:list", () => listMedia(root()));
	handle("media:upload", async (filePath) => {
		let target = String(filePath ?? "");
		if (!target) {
			const res = await dialog.showOpenDialog({
				properties: ["openFile"],
				filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "gif", "webp", "avif"] }],
				title: "选择要上传的图片",
			});
			if (res.canceled || res.filePaths.length === 0) return null;
			target = res.filePaths[0];
		}
		return uploadMedia(root(), target);
	});
	handle("media:delete", (name) => { deleteMedia(root(), String(name)); return true; });
	handle("media:rename", (oldName, newName) => renameMedia(root(), String(oldName), String(newName)));
	handle("media:references", (name) => findReferences(root(), String(name)));

	// ---- 图片资源 ----
	handle("assets:overview", () => assetsOverview(root()));
	handle("assets:browser", () => assetsBrowser(root()));
	handle("assets:upload", (slot, filePath, index) =>
		uploadToSlot(root(), String(slot), String(filePath), index === undefined || index === null ? undefined : Number(index)),
	);
	handle("assets:setValue", (slot, value, index) =>
		setSlotValue(root(), String(slot), String(value), index === undefined || index === null ? undefined : Number(index)),
	);
	handle("assets:remove", (slot, index) => removeSlotValue(root(), String(slot), Number(index)));
	handle("assets:removeMany", (slot, indices) =>
		removeSlotValues(root(), String(slot), Array.isArray(indices) ? (indices as unknown[]).map(Number) : []),
	);
	handle("assets:references", (names) =>
		deletionRefs(root(), Array.isArray(names) ? (names as unknown[]).map(String) : []),
	);
	// 删除图片走系统回收站（可恢复），并自动清理配置集合里的引用
	handle("assets:deleteFiles", (names) =>
		deleteLibraryFiles(
			root(),
			Array.isArray(names) ? (names as unknown[]).map(String) : [],
			(file) => shell.trashItem(file),
		),
	);
	handle("assets:pickFile", async () => {
		const res = await dialog.showOpenDialog({
			properties: ["openFile"],
			filters: [{ name: "图片", extensions: ["png", "jpg", "jpeg", "gif", "webp", "avif"] }],
			title: "选择图片",
		});
		return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
	});

	// ---- Git ----
	handle("git:status", () => gitStatus(root()));
	handle("git:diff", () => gitDiff(root()));
	handle("git:stageAll", async () => { await gitStageAll(root()); return true; });
	handle("git:commit", (message) => gitCommit(root(), String(message)));
	handle("git:push", () => gitPush(root()));
	handle("git:info", () => gitInfo(root()));
	handle("git:discard", (paths) =>
		gitDiscard(root(), Array.isArray(paths) ? (paths as unknown[]).map(String) : []),
	);
	handle("git:pullPreview", () => pullPreview(root()));
	handle("git:pull", (mode, clean) =>
		gitPull(root(), mode === "ff-only" ? "ff-only" : "reset", Boolean(clean)),
	);

	// ---- 进程 ----
	handle("process:checkEnv", () => checkEnv(peekRoot() || ""));
	handle("process:install", () => installStart(root(), (line) => broadcast("process:log", line)));
	handle("process:devStart", () => devStart(root(), (line) => broadcast("process:log", line)));
	handle("process:devStop", () => stop("dev"));
	handle("process:build", () => buildStart(root(), (line) => broadcast("process:log", line)));
	handle("process:status", () => processStatus());
	handle("process:previewInfo", () => previewInfo());

	// ---- 系统 ----
	handle("shell:openPath", (p) => shell.openPath(path.join(root(), String(p))));
	handle("shell:openExternal", (url) => shell.openExternal(String(url)));
	handle("app:info", () => ({ version: app.getVersion(), logPath: app.getPath("userData"), platform: process.platform }));

	// 允许渲染层在切换项目时清理 root
	handle("project:clear", () => { setRoot(""); return true; });
}
