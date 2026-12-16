import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/main/services/config/reader";
import { getSchema } from "../src/main/services/config/schema";
import { getStats } from "../src/main/services/dashboard";
import { listDynamics } from "../src/main/services/dynamics";
import { listPosts } from "../src/main/services/posts";
import { listSpecs } from "../src/main/services/specs";

/**
 * 对真实仓库的只读回归：设置 FIREFLY_BLOG_ROOT 后运行 `pnpm test` 即可启用。
 * 不写入任何文件。
 */
const ROOT = process.env.FIREFLY_BLOG_ROOT;
const maybe = ROOT ? describe : describe.skip;

maybe("真实仓库只读回归", () => {
	it("能读出全部文章、动态、单页", () => {
		const posts = listPosts(ROOT!);
		const dynamics = listDynamics(ROOT!);
		const specs = listSpecs(ROOT!);
		expect(posts.length).toBeGreaterThanOrEqual(7);
		expect(dynamics.length).toBeGreaterThanOrEqual(6);
		expect(specs.length).toBeGreaterThanOrEqual(3);
		const stats = getStats(ROOT!);
		expect(stats.totalPosts).toBe(posts.length);
	});

	it("能读出所有已纳入 schema 的配置", async () => {
		for (const group of getSchema()) {
			if (!group.fields.length) continue;
			const { file, exportName } = group.fields[0];
			const { value } = await loadConfig(ROOT!, file, exportName);
			expect(value, `${file} ${exportName}`).toBeDefined();
		}
	});
});
