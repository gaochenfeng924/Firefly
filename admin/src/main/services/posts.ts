import fs from "node:fs";
import path from "node:path";
import { normalizeDate, type Frontmatter, parseDoc, readDoc, stringifyDoc } from "./frontmatter";
import { AppError, ensureDir, resolveInside, writeAtomic } from "./types";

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

export interface PostInput extends Partial<PostMeta> {
	title?: string;
	content?: string;
}

const POSTS_DIR = "src/content/posts";

function postsDir(root: string): string {
	return resolveInside(root, POSTS_DIR);
}

function toPosix(p: string): string {
	return p.replace(/\\/g, "/");
}

function walk(dir: string): string[] {
	const out: string[] = [];
	if (!fs.existsSync(dir)) return out;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) out.push(...walk(full));
		else if (entry.isFile() && /\.(md|mdx)$/i.test(entry.name)) out.push(full);
	}
	return out;
}

function slugOf(root: string, file: string): string {
	return toPosix(path.relative(postsDir(root), file)).replace(/\.(md|mdx)$/i, "");
}

function asString(v: unknown): string {
	if (v == null) return "";
	if (v instanceof Date) return v.toISOString().slice(0, 10);
	return String(v);
}

function asTags(v: unknown): string[] {
	if (Array.isArray(v)) return v.map((x) => asString(x)).filter(Boolean);
	if (typeof v === "string" && v.trim()) return v.split(",").map((s) => s.trim()).filter(Boolean);
	return [];
}

function metaFrom(root: string, file: string, data: Frontmatter): PostMeta {
	const slug = slugOf(root, file);
	return {
		slug,
		fileName: `${slug}.${path.extname(file).slice(1) || "md"}`,
		title: asString(data.title) || slug,
		published: asString(data.published),
		updated: data.updated ? asString(data.updated) : undefined,
		draft: data.draft === true,
		description: asString(data.description),
		tags: asTags(data.tags),
		category: asString(data.category),
		pinned: data.pinned === true,
		image: asString(data.image),
		lang: asString(data.lang),
		author: asString(data.author),
		password: asString(data.password),
		comment: data.comment !== false,
	};
}

export function listPosts(root: string): PostMeta[] {
	const dir = postsDir(root);
	return walk(dir)
		.map((file) => {
			try {
				return metaFrom(root, file, readDoc(file).data);
			} catch {
				return null;
			}
		})
		.filter((x): x is PostMeta => x !== null)
		.sort((a, b) => (b.published || "").localeCompare(a.published || ""));
}

function fileForSlug(root: string, slug: string): string {
	if (!slug || slug.includes("..")) throw new AppError("BAD_SLUG", "文章标识不合法");
	const dir = postsDir(root);
	for (const ext of [".md", ".mdx"]) {
		const candidate = resolveInside(dir, `${slug}${ext}`);
		if (fs.existsSync(candidate)) return candidate;
	}
	return resolveInside(dir, `${slug}.md`);
}

export function getPost(root: string, slug: string): PostDetail {
	const file = fileForSlug(root, slug);
	if (!fs.existsSync(file)) throw new AppError("NOT_FOUND", `文章不存在：${slug}`);
	const doc = readDoc(file);
	return { ...metaFrom(root, file, doc.data), content: doc.body };
}

function buildData(input: PostInput, existing?: Frontmatter): Frontmatter {
	const data: Frontmatter = { ...(existing ?? {}) };
	const set = (key: string, value: unknown) => {
		if (value === undefined) return;
		if (value === "" || value === null) delete data[key];
		else data[key] = value;
	};
	set("title", input.title ?? data.title ?? "");
	set("published", normalizeDate(input.published ?? data.published));
	set("updated", normalizeDate(input.updated ?? data.updated));
	set("description", input.description);
	set("category", input.category);
	set("tags", input.tags);
	set("image", input.image);
	set("lang", input.lang);
	set("author", input.author);
	set("password", input.password);
	for (const key of ["draft", "pinned", "comment"] as const) {
		if (input[key] !== undefined) data[key] = input[key];
	}
	return data;
}

/** 由标题生成 slug：保留中文/日文/字母数字，替换空白与非法字符 */
export function slugify(title: string): string {
	const cleaned = title
		.trim()
		.replace(/[\\/:*?"<>|\r\n\t]+/g, "-")
		.replace(/\s+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "");
	return cleaned || `post-${Date.now()}`;
}

export function createPost(root: string, input: PostInput): PostDetail {
	const dir = postsDir(root);
	ensureDir(dir);
	const title = input.title?.trim() || "未命名文章";
	let slug = slugify(title);
	let file = resolveInside(dir, `${slug}.md`);
	let i = 1;
	while (fs.existsSync(file)) {
		slug = `${slugify(title)}-${i++}`;
		file = resolveInside(dir, `${slug}.md`);
	}
	const data = buildData({ ...input, title, published: input.published || normalizeDate(new Date()) }, {});
	if (data.draft === undefined) data.draft = true;
	writeAtomic(file, stringifyDoc(data, input.content ?? ""));
	return getPost(root, slug);
}

export function updatePost(root: string, slug: string, input: PostInput): PostDetail {
	const file = fileForSlug(root, slug);
	if (!fs.existsSync(file)) throw new AppError("NOT_FOUND", `文章不存在：${slug}`);
	const doc = readDoc(file);
	const data = buildData(input, doc.data);
	writeAtomic(file, stringifyDoc(data, input.content ?? doc.body));
	return getPost(root, slug);
}

export function deletePost(root: string, slug: string): void {
	const file = fileForSlug(root, slug);
	if (!fs.existsSync(file)) throw new AppError("NOT_FOUND", `文章不存在：${slug}`);
	fs.unlinkSync(file);
}

export function importPost(root: string, sourceFile: string, published?: string): PostDetail {
	if (!fs.existsSync(sourceFile)) throw new AppError("NOT_FOUND", "要导入的文件不存在");
	if (!/\.(md|mdx)$/i.test(sourceFile)) throw new AppError("BAD_FILE", "只支持导入 .md / .mdx 文件");
	const raw = fs.readFileSync(sourceFile, "utf8");
	const doc = parseDoc(raw);
	const ext = path.extname(sourceFile).toLowerCase();
	let base = slugify(asString(doc.data.title) || path.basename(sourceFile, ext));
	const dir = postsDir(root);
	ensureDir(dir);
	let file = resolveInside(dir, `${base}${ext}`);
	let i = 1;
	while (fs.existsSync(file)) file = resolveInside(dir, `${base}-${i++}${ext}`);
	const data = { ...doc.data };
	if (published) data.published = normalizeDate(published);
	writeAtomic(file, stringifyDoc(data, doc.body));
	return getPost(root, toPosix(path.relative(dir, file)).replace(/\.(md|mdx)$/i, ""));
}

export function exportPost(root: string, slug: string): string {
	const file = fileForSlug(root, slug);
	if (!fs.existsSync(file)) throw new AppError("NOT_FOUND", `文章不存在：${slug}`);
	return fs.readFileSync(file, "utf8");
}
