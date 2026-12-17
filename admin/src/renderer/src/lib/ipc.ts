import type { FireflyApi } from "../../../preload/index";
import { wrapApi } from "./api";

export interface IpcResult<T> {
	ok: boolean;
	data?: T;
	error?: { code: string; message: string; detail?: string };
}

const api = wrapApi(window.firefly);

/** 统一解包 IPC 返回值，失败时抛出可展示的中文错误 */
export async function ipc<T>(fn: (api: FireflyApi) => Promise<unknown>): Promise<T> {
	const res = (await fn(api)) as IpcResult<T>;
	if (!res || !res.ok) throw new Error(res?.error?.message ?? "操作失败");
	return res.data as T;
}

export interface ProjectInfo {
	root: string;
	name: string;
	branch: string;
	hasNodeModules: boolean;
	isGitRepo: boolean;
}

export interface ConfigField {
	key: string;
	path: (string | number)[];
	label: string;
	type: string;
	file: string;
	exportName: string;
	help?: string;
	default?: unknown;
	options?: { value: string; label: string }[];
	min?: number;
	max?: number;
	step?: number;
	itemFields?: { key: string; label: string; type: string; help?: string }[];
}

export interface ConfigGroup {
	id: string;
	label: string;
	description?: string;
	fields: ConfigField[];
}

export interface PostMeta {
	slug: string;
	title: string;
	published: string;
	updated?: string;
	draft: boolean;
	description: string;
	tags: string[];
	category: string;
	pinned: boolean;
	image: string;
	lang: string;
	author: string;
	password: string;
	comment: boolean;
	fileName: string;
}

export interface PostDetail extends PostMeta {
	content: string;
}

export interface DynamicMeta {
	slug: string;
	published: string;
	pinned: boolean;
	fileName: string;
}

export interface DynamicDetail extends DynamicMeta {
	content: string;
}

export interface MediaItem {
	fileName: string;
	url: string;
	size: number;
	mtime: number;
}

export interface GitStatus {
	isRepo: boolean;
	branch: string;
	remote: string;
	changes: { path: string; status: string }[];
	ahead: number;
	behind: number;
}
