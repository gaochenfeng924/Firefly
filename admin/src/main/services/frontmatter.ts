import fs from "node:fs";
import matter from "gray-matter";
import YAML from "yaml";
import { AppError, writeAtomic } from "./types";

export type Frontmatter = Record<string, unknown>;

export interface ParsedDoc {
	data: Frontmatter;
	body: string;
	/** 原始分隔符风格，用于尽量保持 round-trip */
	raw: string;
}

/** 用 yaml 包解析，避免 js-yaml 把日期自动转成 Date 对象导致格式漂移 */
const yamlEngine = {
	parse: (input: string) => YAML.parse(input) ?? {},
	stringify: (data: object) =>
		YAML.stringify(data, {
			lineWidth: -1,
			defaultStringType: "PLAIN",
			defaultKeyType: "PLAIN",
		}),
};

export function parseDoc(raw: string): ParsedDoc {
	try {
		const parsed = matter(raw, { engines: { yaml: yamlEngine } });
		return {
			data: (parsed.data ?? {}) as Frontmatter,
			body: parsed.content.replace(/^\r?\n/, ""),
			raw,
		};
	} catch (e) {
		throw new AppError(
			"FRONTMATTER_PARSE",
			"frontmatter 解析失败",
			e instanceof Error ? e.message : String(e),
		);
	}
}

export function readDoc(file: string): ParsedDoc {
	return parseDoc(fs.readFileSync(file, "utf8"));
}

export function stringifyDoc(data: Frontmatter, body: string): string {
	const clean = { ...data };
	for (const key of Object.keys(clean)) {
		if (clean[key] === undefined || clean[key] === null || clean[key] === "") delete clean[key];
	}
	let yamlText = "";
	if (Object.keys(clean).length > 0) {
		yamlText = YAML.stringify(clean, {
			lineWidth: -1,
			defaultStringType: "PLAIN",
			defaultKeyType: "PLAIN",
		});
	}
	// 验证序列化结果可重新解析
	try {
		YAML.parse(yamlText || "{}");
	} catch (e) {
		throw new AppError("FRONTMATTER_WRITE", "YAML 序列化结果无效", String(e));
	}
	const text = `---\n${yamlText}---\n\n${body.replace(/^\n+/, "")}`;
	// 回读校验，保证语义一致
	const back = parseDoc(text);
	for (const key of Object.keys(clean)) {
		if (JSON.stringify(back.data[key]) !== JSON.stringify(clean[key])) {
			throw new AppError("FRONTMATTER_WRITE", `字段 ${key} 写入后校验不一致`);
		}
	}
	return text;
}

export function writeDoc(file: string, data: Frontmatter, body: string): void {
	writeAtomic(file, stringifyDoc(data, body));
}

/** 文章日期统一 YYYY-MM-DD；动态保留带时区 ISO */
export function normalizeDate(value: unknown): string | undefined {
	if (value == null || value === "") return undefined;
	if (value instanceof Date) return value.toISOString().slice(0, 10);
	const s = String(value);
	if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
	const d = new Date(s);
	if (Number.isNaN(d.getTime())) return s;
	return d.toISOString().slice(0, 10);
}
