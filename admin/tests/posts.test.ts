import { afterAll, describe, expect, it } from "vitest";
import { createPost, deletePost, exportPost, getPost, importPost, listPosts, updatePost } from "../src/main/services/posts";
import { cleanupAll, makeBlog, makeTemp } from "./helpers";
import fs from "node:fs";
import path from "node:path";

afterAll(cleanupAll);

describe("文章服务", () => {
	it("能读出中文文件名文章的元数据与正文", () => {
		const root = makeBlog();
		const posts = listPosts(root);
		expect(posts.length).toBe(1);
		expect(posts[0].slug).toBe("中文文章");
		expect(posts[0].tags).toEqual(["Python", "FastAPI"]);
		const detail = getPost(root, "中文文章");
		expect(detail.content).toContain("这是正文");
	});

	it("新建（中文标题、标签数组、草稿）与编辑、删除", () => {
		const root = makeBlog();
		const created = createPost(root, {
			title: "新的中文标题", published: "2026-12-16", tags: ["A", "B"],
			category: "随笔", draft: true, content: "第一段\n",
		});
		expect(created.slug).toBe("新的中文标题");
		expect(created.fileName).toBe("新的中文标题.md");
		const updated = updatePost(root, created.slug, { title: "改过的标题", content: "新正文\n", draft: false });
		expect(updated.title).toBe("改过的标题");
		expect(updated.content).toBe("新正文\n");
		expect(updated.draft).toBe(false);
		expect(updated.tags).toEqual(["A", "B"]);
		const detail = getPost(root, created.slug);
		expect(detail.content).toBe("新正文\n");
		deletePost(root, created.slug);
		expect(listPosts(root).find((p) => p.slug === created.slug)).toBeUndefined();
	});

	it("支持子目录文章", () => {
		const root = makeBlog();
		fs.mkdirSync(path.join(root, "src/content/posts/guide"), { recursive: true });
		fs.writeFileSync(path.join(root, "src/content/posts/guide/教程.md"), "---\ntitle: 教程\npublished: 2026-01-01\n---\n\n内容\n");
		const posts = listPosts(root);
		const sub = posts.find((p) => p.slug === "guide/教程");
		expect(sub).toBeDefined();
		expect(getPost(root, "guide/教程").content).toContain("内容");
	});

	it("导入 .md 保留 frontmatter 且重名自动避让", () => {
		const root = makeBlog();
		const tmp = makeTemp();
		const file = path.join(tmp, "导入文章.md");
		fs.writeFileSync(file, "---\ntitle: 导入文章\ntags: [X, Y]\n---\n\n导入正文\n");
		const imported = importPost(root, file);
		expect(imported.title).toBe("导入文章");
		expect(imported.tags).toEqual(["X", "Y"]);
		expect(imported.content).toContain("导入正文");
		const second = importPost(root, file);
		expect(second.slug).not.toBe(imported.slug);
		expect(exportPost(root, imported.slug)).toContain("导入正文");
	});
});
