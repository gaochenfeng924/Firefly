import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/main/services/config/reader";
import { CONFIG_GROUPS, valueAt } from "../src/main/services/config/schema";

const root = process.env.FIREFLY_BLOG_ROOT;

describe.skipIf(!root)("设置表单 schema 对真实仓库的回归校验", () => {
	it("每个字段路径都能读到值，且类型与控件匹配", async () => {
		const cache = new Map<string, unknown>();
		async function loaded(file: string, exportName: string): Promise<unknown> {
			const key = `${file}|${exportName}`;
			if (!cache.has(key)) cache.set(key, (await loadConfig(root!, file, exportName)).value);
			return cache.get(key);
		}
		const problems: string[] = [];
		for (const g of CONFIG_GROUPS) {
			for (const f of g.fields) {
				const value = valueAt(await loaded(f.file, f.exportName), f.path);
				const where = `${g.id} / ${f.key}`;
				if (value === undefined) { problems.push(`${where}: 路径不存在`); continue; }
				const kind = Array.isArray(value) ? "array" : typeof value;
				const expected: Record<string, string> = {
					string: "string", text: "string", image: "string", select: "string",
					boolean: "boolean", number: "number", "color-hue": "number",
					"string[]": "array", lines: "array", "object-list": "array",
				};
				if (expected[f.type] && expected[f.type] !== kind) problems.push(`${where}: 期望 ${expected[f.type]}，实际 ${kind}`);
			}
		}
		expect(problems).toEqual([]);
	}, 180000);

	it("object-list 的条目字段覆盖现有所有键（避免保存后丢字段）", async () => {
		const cache = new Map<string, unknown>();
		async function loaded(file: string, exportName: string): Promise<unknown> {
			const key = `${file}|${exportName}`;
			if (!cache.has(key)) cache.set(key, (await loadConfig(root!, file, exportName)).value);
			return cache.get(key);
		}
		const problems: string[] = [];
		for (const g of CONFIG_GROUPS) {
			for (const f of g.fields.filter((x) => x.type === "object-list")) {
				const value = valueAt(await loaded(f.file, f.exportName), f.path) as Record<string, unknown>[];
				const declared = new Set((f.itemFields ?? []).map((x) => x.key));
				for (const item of value) {
					for (const key of Object.keys(item)) {
						if (!declared.has(key)) problems.push(`${g.id} / ${f.key}: 缺少条目字段 ${key}`);
					}
				}
			}
		}
		expect(problems).toEqual([]);
	}, 180000);
});
