import fs from "node:fs";
import path from "node:path";
import { AppError, resolveInside } from "./types";

export interface MediaItem {
	fileName: string;
	url: string;
	size: number;
	mtime: number;
}

const UPLOAD_DIR = "public/uploads";
const ALLOWED = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".avif"]);
const MAX_SIZE = 10 * 1024 * 1024;

function uploadDir(root: string): string {
	return resolveInside(root, UPLOAD_DIR);
}

export function listMedia(root: string): MediaItem[] {
	const dir = uploadDir(root);
	if (!fs.existsSync(dir)) return [];
	return fs
		.readdirSync(dir)
		.filter((f) => ALLOWED.has(path.extname(f).toLowerCase()))
		.map((f) => {
			const stat = fs.statSync(path.join(dir, f));
			return { fileName: f, url: `/uploads/${f}`, size: stat.size, mtime: stat.mtimeMs };
		})
		.sort((a, b) => b.mtime - a.mtime);
}

function randomSuffix(): string {
	const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
	let out = "";
	for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
	return out;
}

export function uploadMedia(root: string, sourceFile: string): MediaItem {
	const ext = path.extname(sourceFile).toLowerCase();
	if (!ALLOWED.has(ext)) throw new AppError("BAD_TYPE", "只支持 png / jpg / jpeg / gif / webp / avif 图片");
	let stat: fs.Stats;
	try {
		stat = fs.statSync(sourceFile);
	} catch {
		throw new AppError("NOT_FOUND", "要上传的文件不存在");
	}
	if (!stat.isFile()) throw new AppError("BAD_FILE", "只能上传文件");
	if (stat.size > MAX_SIZE) throw new AppError("TOO_LARGE", "图片不能超过 10MB");
	const dir = uploadDir(root);
	fs.mkdirSync(dir, { recursive: true });
	const fileName = `${Date.now()}-${randomSuffix()}${ext}`;
	const target = resolveInside(dir, fileName);
	fs.copyFileSync(sourceFile, target);
	return { fileName, url: `/uploads/${fileName}`, size: stat.size, mtime: Date.now() };
}

function safeName(name: string): string {
	if (!/^[\w.-]+$/.test(name) || name.includes("..")) {
		throw new AppError("BAD_NAME", "文件名不合法");
	}
	return name;
}

export function deleteMedia(root: string, fileName: string): void {
	const target = resolveInside(uploadDir(root), safeName(fileName));
	if (!fs.existsSync(target)) throw new AppError("NOT_FOUND", "图片不存在");
	fs.unlinkSync(target);
}

export function renameMedia(root: string, oldName: string, newName: string): MediaItem {
	const dir = uploadDir(root);
	const from = resolveInside(dir, safeName(oldName));
	const to = resolveInside(dir, safeName(newName));
	if (!fs.existsSync(from)) throw new AppError("NOT_FOUND", "图片不存在");
	if (fs.existsSync(to)) throw new AppError("EXISTS", "目标文件名已存在");
	if (path.extname(from) !== path.extname(to)) throw new AppError("BAD_NAME", "不能修改文件扩展名");
	fs.renameSync(from, to);
	const stat = fs.statSync(to);
	return { fileName: newName, url: `/uploads/${newName}`, size: stat.size, mtime: stat.mtimeMs };
}

/** 检查哪些文章内容引用了该图片（用于删除前提示） */
export function findReferences(root: string, fileName: string): string[] {
	const hits: string[] = [];
	const roots = ["src/content/posts", "src/content/dynamic", "src/content/spec", "src/config"];
	const needle = `/uploads/${fileName}`;
	function walk(dir: string) {
		if (!fs.existsSync(dir)) return;
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			const full = path.join(dir, entry.name);
			if (entry.isDirectory()) walk(full);
			else if (/\.(md|mdx|ts|json)$/i.test(entry.name)) {
				try {
					if (fs.readFileSync(full, "utf8").includes(needle)) {
						hits.push(path.relative(root, full).replace(/\\/g, "/"));
					}
				} catch {
					/* 忽略不可读文件 */
				}
			}
		}
	}
	for (const rel of roots) walk(resolveInside(root, rel));
	return hits;
}
