import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { createDynamic, deleteDynamic, getDynamic, listDynamics, updateDynamic } from "../src/main/services/dynamics";
import { getSpec, listSpecs, updateSpec } from "../src/main/services/specs";
import { getStats } from "../src/main/services/dashboard";
import { cleanupAll, makeBlog } from "./helpers";

afterAll(cleanupAll);

describe("动态服务", () => {
	it("创建、编辑、删除与时间格式", () => {
		const root = makeBlog();
		const d = createDynamic(root, { content: "第一条动态\n", pinned: true });
		expect(d.slug).toMatch(/^\d{4}-\d{2}-\d{2}-\d{6}$/);
		expect(d.published).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
		expect(d.pinned).toBe(true);
		expect(getDynamic(root, d.slug).content).toContain("第一条动态");

		const updated = updateDynamic(root, d.slug, { content: "改过的动态", pinned: false });
		expect(updated.pinned).toBe(false);
		expect(updated.content).toBe("改过的动态");
		expect(listDynamics(root).length).toBe(1);
		deleteDynamic(root, d.slug);
		expect(listDynamics(root).length).toBe(0);
	});
});

describe("单页服务", () => {
	it("更新正文但保留 frontmatter", () => {
		const root = makeBlog();
		expect(listSpecs(root).map((s) => s.name)).toContain("about");
		const before = getSpec(root, "about");
		expect(before.content).toContain("关于我");
		const after = updateSpec(root, "about", "新的关于内容\n");
		expect(after.content).toBe("新的关于内容\n");
		const raw = fs.readFileSync(path.join(root, "src/content/spec/about.md"), "utf8");
		expect(raw).toContain("title: 关于");
	});
});

describe("仪表盘", () => {
	it("统计与当前内容一致", () => {
		const root = makeBlog();
		const s = getStats(root);
		expect(s.totalPosts).toBe(1);
		expect(s.publishedPosts).toBe(1);
		expect(s.totalSpecs).toBe(1);
		expect(s.totalTags).toBe(2);
		expect(s.recentPosts.length).toBe(1);
	});
});
