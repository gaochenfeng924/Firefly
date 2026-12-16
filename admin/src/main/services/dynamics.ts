import fs from "node:fs";
import path from "node:path";
import { type Frontmatter, readDoc, stringifyDoc } from "./frontmatter";
import { AppError, ensureDir, resolveInside, writeAtomic } from "./types";

export interface DynamicMeta {
	slug: string;
	published: string;
	pinned: boolean;
	fileName: string;
}

export interface DynamicDetail extends DynamicMeta {
	content: string;
}

export interface DynamicInput {
	published?: string;
	pinned?: boolean;
	content?: string;
}

const DYNAMIC_DIR = "src/content/dynamic";

function dynDir(root: string): string {
	return resolveInside(root, DYNAMIC_DIR);
}

function pad(n: number): string {
	return String(n).padStart(2, "0");
}

function localIso(d: Date): string {
	const off = -d.getTimezoneOffset();
	const sign = off >= 0 ? "+" : "-";
	const oh = pad(Math.floor(Math.abs(off) / 60));
	const om = pad(Math.abs(off) % 60);
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${oh}:${om}`;
}

function stamp(d: Date): string {
	return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function metaOf(file: string, data: Frontmatter): DynamicMeta {
	const slug = path.basename(file, path.extname(file));
	return {
		slug,
		fileName: path.basename(file),
		published: data.published == null ? "" : String(data.published),
		pinned: data.pinned === true,
	};
}

export function listDynamics(root: string): DynamicMeta[] {
	const dir = dynDir(root);
	if (!fs.existsSync(dir)) return [];
	return fs
		.readdirSync(dir)
		.filter((f) => /\.md$/i.test(f))
		.map((f) => {
			try {
				return metaOf(path.join(dir, f), readDoc(path.join(dir, f)).data);
			} catch {
				return null;
			}
		})
		.filter((x): x is DynamicMeta => x !== null)
		.sort((a, b) => (b.published || "").localeCompare(a.published || ""));
}

function fileFor(root: string, slug: string): string {
	if (!/^[\w.-]+$/.test(slug)) throw new AppError("BAD_SLUG", "动态标识不合法");
	return resolveInside(dynDir(root), `${slug}.md`);
}

export function getDynamic(root: string, slug: string): DynamicDetail {
	const file = fileFor(root, slug);
	if (!fs.existsSync(file)) throw new AppError("NOT_FOUND", `动态不存在：${slug}`);
	const doc = readDoc(file);
	return { ...metaOf(file, doc.data), content: doc.body };
}

export function createDynamic(root: string, input: DynamicInput): DynamicDetail {
	const dir = dynDir(root);
	ensureDir(dir);
	const now = new Date();
	let slug = stamp(now);
	let file = resolveInside(dir, `${slug}.md`);
	let i = 1;
	while (fs.existsSync(file)) {
		slug = `${stamp(now)}-${i++}`;
		file = resolveInside(dir, `${slug}.md`);
	}
	const data: Frontmatter = {
		published: input.published || localIso(now),
		pinned: input.pinned === true,
	};
	writeAtomic(file, stringifyDoc(data, input.content ?? ""));
	return getDynamic(root, slug);
}

export function updateDynamic(root: string, slug: string, input: DynamicInput): DynamicDetail {
	const file = fileFor(root, slug);
	if (!fs.existsSync(file)) throw new AppError("NOT_FOUND", `动态不存在：${slug}`);
	const doc = readDoc(file);
	const data: Frontmatter = { ...doc.data };
	if (input.published !== undefined) data.published = input.published;
	if (input.pinned !== undefined) data.pinned = input.pinned;
	writeAtomic(file, stringifyDoc(data, input.content ?? doc.body));
	return getDynamic(root, slug);
}

export function deleteDynamic(root: string, slug: string): void {
	const file = fileFor(root, slug);
	if (!fs.existsSync(file)) throw new AppError("NOT_FOUND", `动态不存在：${slug}`);
	fs.unlinkSync(file);
}
