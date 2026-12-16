import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { deleteMedia, findReferences, listMedia, renameMedia, uploadMedia } from "../src/main/services/media";
import { getProjectInfo, validateProject } from "../src/main/services/project";
import { resolveInside, setRoot } from "../src/main/services/types";
import { cleanupAll, makeBlog, makeTemp } from "./helpers";

afterAll(cleanupAll);

describe("项目校验与路径安全", () => {
	it("有效博客目录通过，缺文件目录失败", () => {
		const root = makeBlog();
		expect(validateProject(root).valid).toBe(true);
		const empty = makeTemp();
		expect(validateProject(empty).valid).toBe(false);
		expect(validateProject(empty).reason).toContain("package.json");
	});

	it("能获取项目信息", async () => {
		const root = makeBlog();
		fs.mkdirSync(path.join(root, "node_modules"), { recursive: true });
		setRoot(root);
		const info = await getProjectInfo();
		expect(info.name).toBe("firefly");
		expect(info.hasNodeModules).toBe(true);
	});

	it("拒绝路径越界与绝对路径", () => {
		const root = makeBlog();
		expect(() => resolveInside(root, "../outside.md")).toThrow(/超出|PATH_OUTSIDE|不允许/);
		expect(() => resolveInside(root, "C:/Windows/system.ini")).toThrow();
		expect(resolveInside(root, "src/content/posts/x.md")).toBe(path.join(root, "src/content/posts/x.md"));
	});
});

describe("媒体库", () => {
	function pngFile(dir: string, name = "pic.png"): string {
		const p = path.join(dir, name);
		// 1x1 PNG 最小字节
		fs.writeFileSync(p, Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001a5f645400000000049454e44ae426082", "hex"));
		return p;
	}

	it("上传白名单、大小校验与列表", () => {
		const root = makeBlog();
		const tmp = makeTemp();
		const item = uploadMedia(root, pngFile(tmp));
		expect(item.url).toMatch(/^\/uploads\/\d+-[a-z0-9]{6}\.png$/);
		expect(listMedia(root).length).toBe(1);
		expect(() => uploadMedia(root, path.join(tmp, "a.txt"))).toThrow();
		const big = path.join(tmp, "big.png");
		fs.writeFileSync(big, Buffer.alloc(11 * 1024 * 1024));
		expect(() => uploadMedia(root, big)).toThrow(/10MB|TOO_LARGE/);
	});

	it("删除路径校验、重命名与引用检查", () => {
		const root = makeBlog();
		const tmp = makeTemp();
		const item = uploadMedia(root, pngFile(tmp));
		fs.writeFileSync(path.join(root, "src/content/posts/ref.md"), `---\ntitle: 引用\n---\n\n![图](${item.url})\n`);
		expect(findReferences(root, item.fileName)).toContain("src/content/posts/ref.md");
		expect(() => deleteMedia(root, "../siteConfig.ts")).toThrow();
		const renamed = renameMedia(root, item.fileName, "new-name.png");
		expect(renamed.url).toBe("/uploads/new-name.png");
		deleteMedia(root, "new-name.png");
		expect(listMedia(root).length).toBe(0);
	});
});
