import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { loadConfig, readObjectLiteral } from "../src/main/services/config/reader";
import { getSchema, valueAt } from "../src/main/services/config/schema";
import { replaceExport, updateConfig, writeConfigRaw } from "../src/main/services/config/writer";
import { cleanupAll, makeBlog } from "./helpers";

afterAll(cleanupAll);

describe("配置读取", () => {
	it("loadConfig 能读取站点配置", async () => {
		const root = makeBlog();
		const { value } = await loadConfig(root, "src/config/siteConfig.ts", "siteConfig");
		expect((value as Record<string, unknown>).title).toBe("测试博客");
		expect(valueAt(value, ["themeColor", "hue"])).toBe(165);
	});

	it("AST 降级读取与 jiti 结果一致", async () => {
		const root = makeBlog();
		const { value } = await loadConfig(root, "src/config/siteConfig.ts", "siteConfig");
		const ast = readObjectLiteral(path.join(root, "src/config/siteConfig.ts"), "siteConfig");
		expect(ast).toEqual(value);
	});

	it("schema 中的字段都能在当前配置中取到值", async () => {
		const root = makeBlog();
		const group = getSchema("site-basic")[0];
		const { value } = await loadConfig(root, group.fields[0].file, group.fields[0].exportName);
		for (const f of group.fields) {
			expect(valueAt(value, f.path)).not.toBeUndefined();
		}
	});
});

describe("配置 AST 写入", () => {
	it("写入后重新加载得到期望值且注释/其它导出不变", async () => {
		const root = makeBlog();
		const file = "src/config/siteConfig.ts";
		const before = fs.readFileSync(path.join(root, file), "utf8");
		const res = await updateConfig(root, file, "siteConfig", [
			{ path: ["title"], value: "改过的标题" },
			{ path: ["themeColor", "hue"], value: 210 },
			{ path: ["card", "border"], value: false },
		]);
		expect(res.diff).toContain("改过的标题");
		const after = fs.readFileSync(path.join(root, file), "utf8");
		expect(after).toContain("subtitle: \"副标题\"");
		const { value } = await loadConfig(root, file, "siteConfig");
		expect(valueAt(value, ["title"])).toBe("改过的标题");
		expect(valueAt(value, ["themeColor", "hue"])).toBe(210);
		expect(valueAt(value, ["card", "border"])).toBe(false);
		expect(after.length).toBeGreaterThan(before.length - 40);
	});

	it("含文件内常量引用的配置用 AST 求值，保存后立即读到新值", async () => {
		const root = makeBlog();
		const file = "src/config/siteConfig.ts";
		const p = path.join(root, file);
		const original = fs.readFileSync(p, "utf8");
		// 复现真实 siteConfig.ts 顶部的 const SITE_LANG 与末尾的 lang: SITE_LANG
		fs.writeFileSync(p, `const SITE_LANG = "zh_CN";\n${original.replace(/\n};\s*$/, "\n\tlang: SITE_LANG,\n};\n")}`, "utf8");

		const before = await loadConfig(root, file, "siteConfig");
		expect(before.source).toBe("ast");
		expect(valueAt(before.value, ["lang"])).toBe("zh_CN");

		const res = await updateConfig(root, file, "siteConfig", [{ path: ["title"], value: "改过的标题" }]);
		expect(res.diff).toContain("改过的标题");
		const after = await loadConfig(root, file, "siteConfig");
		expect(after.source).toBe("ast");
		expect(valueAt(after.value, ["title"])).toBe("改过的标题");
		expect(valueAt(after.value, ["lang"])).toBe("zh_CN");
		expect(valueAt(after.value, ["subtitle"])).toBe("副标题");
	});

	it("非法路径写入失败且原文件不变", async () => {
		const root = makeBlog();
		const file = "src/config/siteConfig.ts";
		const before = fs.readFileSync(path.join(root, file), "utf8");
		await expect(updateConfig(root, file, "siteConfig", [{ path: ["不存在", "深层"], value: 1 }])).rejects.toThrow();
		expect(fs.readFileSync(path.join(root, file), "utf8")).toBe(before);
	});

	it("整体替换数组导出（友链）", async () => {
		const root = makeBlog();
		const file = "src/config/friendsConfig.ts";
		const list = [{ title: "新友链", imgurl: "", desc: "", siteurl: "https://a.com", tags: ["A"], weight: 5, enabled: true }];
		await replaceExport(root, file, "friendsConfig", list);
		const { value } = await loadConfig(root, file, "friendsConfig");
		expect(value).toEqual(list);
		expect(fs.readFileSync(path.join(root, file), "utf8")).toContain("friendsPageConfig");
	});

	it("高级文本编辑遇语法错误回滚", () => {
		const root = makeBlog();
		const file = "src/config/siteConfig.ts";
		const before = fs.readFileSync(path.join(root, file), "utf8");
		expect(() => writeConfigRaw(root, file, "export const siteConfig = { 坏语法")).toThrow();
		expect(fs.readFileSync(path.join(root, file), "utf8")).toBe(before);
	});
});
