import fs from "node:fs";
import path from "node:path";

export interface IpcError {
	code: string;
	message: string;
	detail?: string;
}

export type IpcResult<T> =
	| { ok: true; data: T }
	| { ok: false; error: IpcError };

export function ok<T>(data: T): IpcResult<T> {
	return { ok: true, data };
}

export function fail(code: string, message: string, detail?: string): IpcResult<never> {
	return { ok: false, error: { code, message, detail } };
}

export class AppError extends Error {
	constructor(
		public code: string,
		message: string,
		public detail?: string,
	) {
		super(message);
		this.name = "AppError";
	}
}

export function toError(e: unknown): IpcError {
	if (e instanceof AppError) return { code: e.code, message: e.message, detail: e.detail };
	if (e instanceof Error) return { code: "UNKNOWN", message: e.message, detail: e.stack };
	return { code: "UNKNOWN", message: String(e) };
}

/** 当前选择的博客根目录，由 project 服务设置 */
let currentRoot = "";

export function setRoot(root: string): void {
	currentRoot = root;
}

export function getRoot(): string {
	if (!currentRoot) throw new AppError("NO_PROJECT", "尚未选择博客文件夹");
	return currentRoot;
}

export function peekRoot(): string {
	return currentRoot;
}

/**
 * 把相对路径安全地解析到根目录内。
 * 拒绝绝对路径、.. 逃逸与已存在符号链接指向外部的情况。
 */
export function resolveInside(root: string, rel = ""): string {
	if (!rel) return path.resolve(root);
	if (path.isAbsolute(rel)) {
		throw new AppError("PATH_OUTSIDE", "不允许使用绝对路径");
	}
	const target = path.resolve(root, rel);
	const relative = path.relative(path.resolve(root), target);
	if (relative.startsWith("..") || path.isAbsolute(relative)) {
		throw new AppError("PATH_OUTSIDE", "路径超出博客文件夹范围");
	}
	try {
		if (fs.existsSync(target)) {
			const real = fs.realpathSync(target);
			const realRoot = fs.realpathSync(root);
			const realRel = path.relative(realRoot, real);
			if (realRel.startsWith("..") || path.isAbsolute(realRel)) {
				throw new AppError("PATH_OUTSIDE", "符号链接指向博客文件夹之外");
			}
		}
	} catch (e) {
		if (e instanceof AppError) throw e;
	}
	return target;
}

export function ensureDir(dir: string): void {
	fs.mkdirSync(dir, { recursive: true });
}

export function writeAtomic(file: string, content: string): void {
	ensureDir(path.dirname(file));
	const tmp = `${file}.${process.pid}.tmp`;
	fs.writeFileSync(tmp, content, "utf8");
	fs.renameSync(tmp, file);
}
