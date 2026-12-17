import { contextBridge, ipcRenderer, webUtils } from "electron";
import { toPlain } from "./plain";

// 渲染层可能传入 Svelte $state 的 Proxy，结构化克隆会失败，先统一净化
const invoke = (channel: string, ...args: unknown[]) =>
	ipcRenderer.invoke(channel, ...args.map((a) => toPlain(a)));

const firefly = {
	project: {
		select: () => invoke("project:select"),
		validate: (p: string) => invoke("project:validate", p),
		open: (p: string) => invoke("project:open", p),
		recent: () => invoke("project:recent"),
		current: () => invoke("project:current"),
		forget: (p: string) => invoke("project:forget", p),
		last: () => invoke("project:last"),
		restore: (p: string) => invoke("project:restore", p),
		clear: () => invoke("project:clear"),
	},
	dashboard: { stats: () => invoke("dashboard:stats") },
	posts: {
		list: () => invoke("posts:list"),
		get: (slug: string) => invoke("posts:get", slug),
		create: (input: unknown) => invoke("posts:create", input),
		update: (slug: string, input: unknown) => invoke("posts:update", slug, input),
		delete: (slug: string) => invoke("posts:delete", slug),
		importFile: (filePath?: string) => invoke("posts:import", filePath ?? ""),
		exportPost: (slug: string) => invoke("posts:export", slug),
	},
	dynamics: {
		list: () => invoke("dynamics:list"),
		get: (slug: string) => invoke("dynamics:get", slug),
		create: (input: unknown) => invoke("dynamics:create", input),
		update: (slug: string, input: unknown) => invoke("dynamics:update", slug, input),
		delete: (slug: string) => invoke("dynamics:delete", slug),
	},
	specs: {
		list: () => invoke("specs:list"),
		get: (name: string) => invoke("specs:get", name),
		update: (name: string, content: string) => invoke("specs:update", name, content),
	},
	config: {
		schema: (group?: string) => invoke("config:schema", group ?? ""),
		get: (group?: string) => invoke("config:get", group ?? ""),
		update: (group: string, values: unknown) => invoke("config:update", group, values),
		files: () => invoke("config:files"),
		rawGet: (file: string) => invoke("config:rawGet", file),
		rawSet: (file: string, content: string) => invoke("config:rawSet", file, content),
	},
	friends: {
		get: () => invoke("friends:get"),
		update: (list: unknown) => invoke("friends:update", list),
		updatePage: (page: unknown) => invoke("friends:pageUpdate", page),
	},
	navbar: {
		get: () => invoke("navbar:get"),
		updatePreset: (key: string, name: string, url: string) => invoke("navbar:updatePreset", key, name, url),
		updatePages: (pages: unknown) => invoke("navbar:updatePages", pages),
	},
	media: {
		list: () => invoke("media:list"),
		upload: (filePath?: string) => invoke("media:upload", filePath ?? ""),
		delete: (name: string) => invoke("media:delete", name),
		rename: (oldName: string, newName: string) => invoke("media:rename", oldName, newName),
		references: (name: string) => invoke("media:references", name),
	},
	git: {
		status: () => invoke("git:status"),
		diff: () => invoke("git:diff"),
		stageAll: () => invoke("git:stageAll"),
		commit: (message: string) => invoke("git:commit", message),
		push: () => invoke("git:push"),
		info: () => invoke("git:info"),
		discard: (paths: string[]) => invoke("git:discard", paths),
		pullPreview: () => invoke("git:pullPreview"),
		pull: (mode: "reset" | "ff-only", cleanUntracked: boolean) => invoke("git:pull", mode, cleanUntracked),
	},
	process: {
		checkEnv: () => invoke("process:checkEnv"),
		install: () => invoke("process:install"),
		devStart: () => invoke("process:devStart"),
		devStop: () => invoke("process:devStop"),
		build: () => invoke("process:build"),
		status: () => invoke("process:status"),
		previewInfo: () => invoke("process:previewInfo"),
	},
	assets: {
		overview: () => invoke("assets:overview"),
		browser: () => invoke("assets:browser"),
		upload: (slot: string, filePath: string, index?: number) => invoke("assets:upload", slot, filePath, index),
		setValue: (slot: string, value: string, index?: number) => invoke("assets:setValue", slot, value, index),
		remove: (slot: string, index: number) => invoke("assets:remove", slot, index),
		removeMany: (slot: string, indices: number[]) => invoke("assets:removeMany", slot, indices),
		references: (names: string[]) => invoke("assets:references", names),
		deleteFiles: (names: string[]) => invoke("assets:deleteFiles", names),
		pickFile: () => invoke("assets:pickFile"),
	},
	files: {
		// Electron 45 起 File.path 已废弃，必须用 webUtils 取拖拽文件的本地路径
		pathFor: (file: unknown) => webUtils.getPathForFile(file as Parameters<typeof webUtils.getPathForFile>[0]),
	},
	shell: {
		openPath: (p: string) => invoke("shell:openPath", p),
		openExternal: (url: string) => invoke("shell:openExternal", url),
	},
	app: { info: () => invoke("app:info") },
	on: (channel: string, callback: (payload: unknown) => void) => {
		const allowed = ["process:log", "project:changed"];
		if (!allowed.includes(channel)) return () => {};
		const listener = (_event: unknown, payload: unknown) => callback(payload);
		ipcRenderer.on(channel, listener);
		return () => ipcRenderer.removeListener(channel, listener);
	},
};

contextBridge.exposeInMainWorld("firefly", firefly);

export type FireflyApi = typeof firefly;
