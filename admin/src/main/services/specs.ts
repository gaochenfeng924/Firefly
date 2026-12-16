import fs from "node:fs";
import path from "node:path";
import { parseDoc, stringifyDoc } from "./frontmatter";
import { AppError, resolveInside, writeAtomic } from "./types";

export interface SpecMeta {
	name: string;
	fileName: string;
}

export interface SpecDetail extends SpecMeta {
	content: string;
}

const SPEC_DIR = "src/content/spec";

function specDir(root: string): string {
	return resolveInside(root, SPEC_DIR);
}

export function listSpecs(root: string): SpecMeta[] {
	const dir = specDir(root);
	if (!fs.existsSync(dir)) return [];
	return fs
		.readdirSync(dir)
		.filter((f) => /\.(md|mdx)$/i.test(f))
		.map((f) => ({ name: path.basename(f, path.extname(f)), fileName: f }));
}

function fileFor(root: string, name: string): string {
	if (!/^[\w.-]+$/.test(name)) throw new AppError("BAD_NAME", "单页标识不合法");
	const dir = specDir(root);
	for (const ext of [".md", ".mdx"]) {
		const candidate = resolveInside(dir, `${name}${ext}`);
		if (fs.existsSync(candidate)) return candidate;
	}
	throw new AppError("NOT_FOUND", `单页不存在：${name}`);
}

export function getSpec(root: string, name: string): SpecDetail {
	const file = fileFor(root, name);
	const doc = parseDoc(fs.readFileSync(file, "utf8"));
	return { name, fileName: path.basename(file), content: doc.body };
}

/** 只更新正文，保留原有 frontmatter 不变 */
export function updateSpec(root: string, name: string, content: string): SpecDetail {
	const file = fileFor(root, name);
	const doc = parseDoc(fs.readFileSync(file, "utf8"));
	writeAtomic(file, stringifyDoc(doc.data, content));
	return getSpec(root, name);
}
