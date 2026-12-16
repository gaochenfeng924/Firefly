import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const temps: string[] = [];

export function makeTemp(): string {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "firefly-admin-test-"));
	temps.push(dir);
	return dir;
}

export function cleanupAll(): void {
	for (const dir of temps) {
		try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* 忽略 */ }
	}
	temps.length = 0;
}

/** 构造一个最小但结构完整的 Firefly 博客夹具 */
export function makeBlog(): string {
	const root = makeTemp();
	const write = (rel: string, content: string) => {
		const p = path.join(root, rel);
		fs.mkdirSync(path.dirname(p), { recursive: true });
		fs.writeFileSync(p, content, "utf8");
	};
	write("package.json", JSON.stringify({ name: "firefly", type: "module" }));
	write("astro.config.mjs", "export default {};\n");
	write("src/config/siteConfig.ts", `export const siteConfig = {
	title: "测试博客",
	subtitle: "副标题",
	site_url: "https://example.com",
	description: "描述",
	keywords: ["博客", "技术"],
	themeColor: { hue: 165, defaultMode: "system" },
	pageWidth: 100,
	siteStartDate: "2026-07-26",
	timezone: "Asia/Shanghai",
	categoryBar: true,
	foldArticle: true,
	card: { border: true, followTheme: false },
	pages: { friends: true, sponsor: false, guestbook: true },
	navbar: { title: "测试博客", widthFull: false, menuAlign: "center" },
};\n`);
	write("src/config/friendsConfig.ts", `export const friendsPageConfig = {
	title: "", description: "", showCustomContent: true, showComment: true, randomizeSort: false,
};
export const friendsConfig = [
	{ title: "示例", imgurl: "", desc: "", siteurl: "https://example.com", tags: ["Blog"], weight: 10, enabled: true },
];\n`);
	write("src/content/posts/.gitkeep", "");
	write("src/content/posts/中文文章.md", `---
title: 中文文章's 标题
published: 2026-07-26
tags: ["Python", "FastAPI"]
draft: false
---

这是正文，包含中文和 '单引号'。
`);
	fs.mkdirSync(path.join(root, "src/content/dynamic"), { recursive: true });
	fs.mkdirSync(path.join(root, "src/content/spec"), { recursive: true });
	write("src/content/spec/about.md", `---
title: 关于
---

关于我的内容。
`);
	fs.mkdirSync(path.join(root, "public/uploads"), { recursive: true });
	return root;
}
