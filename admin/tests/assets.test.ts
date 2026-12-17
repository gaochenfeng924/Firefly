import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
	browser, deleteLibraryFiles, deletionRefs, listSlots,
	removeSlotValue, removeSlotValues, setSlotValue, toPreview, uploadToSlot,
} from "../src/main/services/assets";
import { loadConfig } from "../src/main/services/config/reader";
import { valueAt } from "../src/main/services/config/schema";
import { makeBlog, cleanupAll } from "./helpers";

afterAll(() => cleanupAll());

function setup(): { root: string; image: string } {
	const root = makeBlog();
	const write = (rel: string, content: string | Uint8Array) => {
		const p = path.join(root, rel);
		fs.mkdirSync(path.dirname(p), { recursive: true });
		fs.writeFileSync(p, content, "utf8");
	};
	write("src/config/profileConfig.ts", `export const profileConfig = {
	avatar: "assets/images/head.avif",
	name: "测试", bio: "签名",
	techStack: [{ icon: "simple-icons:python", name: "Python" }],
	links: [],
};\n`);
	write("src/config/backgroundWallpaper.ts", `export const backgroundWallpaper = {
	mode: "fullscreen",
	src: { desktop: ["assets/images/DesktopWallpaper/d1.avif"], mobile: [], playerUrl: [] },
	common: {}, banner: {}, overlay: {}, fullscreen: {},
};\n`);
	write("src/config/siteConfig.ts", fs.readFileSync(path.join(root, "src/config/siteConfig.ts"), "utf8").replace(
		`navbar: { title: "测试博客", widthFull: false, menuAlign: "center" },`,
		`navbar: { title: "测试博客", widthFull: false, menuAlign: "center", logo: { value: "", alt: "" } },`,
	));
	write("src/config/coverImageConfig.ts", `export const coverImageConfig = {
	enableInPost: true, randomCoverImage: { enable: false, apis: [], fallback: "assets/images/cover.avif" },
};\n`);
	write("src/assets/images/head.avif", Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"));
	const image = path.join(root, "sample.png");
	fs.writeFileSync(image, Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"));
	return { root, image };
}

async function valueOf(root: string, file: string, exportName: string, p: (string | number)[]) {
	return valueAt((await loadConfig(root, file, exportName)).value, p);
}

describe("图片槽位服务", () => {
	it("列出槽位并读取当前值", async () => {
		const { root } = setup();
		const slots = await listSlots(root);
		expect(slots.find((s) => s.id === "avatar")?.values).toEqual(["assets/images/head.avif"]);
		expect(slots.find((s) => s.id === "desktop")?.values).toEqual(["assets/images/DesktopWallpaper/d1.avif"]);
		expect(slots.every((s) => s.previews.length === s.values.length)).toBe(true);
	});

	it("本地图片可生成 data URL 预览", () => {
		const { root } = setup();
		expect(toPreview(root, "assets/images/head.avif")).toMatch(/^data:image\/avif;base64,/);
		expect(toPreview(root, "https://example.com/a.png")).toBe("https://example.com/a.png");
		expect(toPreview(root, "")).toBe("");
	});

	it("上传头像与壁纸并自动写入配置", async () => {
		const { root, image } = setup();
		await uploadToSlot(root, "avatar", image);
		expect(await valueOf(root, "src/config/profileConfig.ts", "profileConfig", ["avatar"]))
			.toMatch(/^\/uploads\/\d+-[a-z0-9]{6}\.png$/);

		await uploadToSlot(root, "desktop", image);
		const desktop = await valueOf(root, "src/config/backgroundWallpaper.ts", "backgroundWallpaper", ["src", "desktop"]);
		expect((desktop as string[]).length).toBe(2);
		expect((desktop as string[])[1]).toMatch(/^\/uploads\//);
	});

	it("替换、选取与删除墙纸项", async () => {
		const { root, image } = setup();
		await setSlotValue(root, "avatar", "https://example.com/me.png");
		expect(await valueOf(root, "src/config/profileConfig.ts", "profileConfig", ["avatar"])).toBe("https://example.com/me.png");

		await uploadToSlot(root, "desktop", image, 0);
		let desktop = await valueOf(root, "src/config/backgroundWallpaper.ts", "backgroundWallpaper", ["src", "desktop"]);
		expect((desktop as string[]).length).toBe(1);
		expect((desktop as string[])[0]).toMatch(/^\/uploads\//);

		await removeSlotValue(root, "desktop", 0);
		desktop = await valueOf(root, "src/config/backgroundWallpaper.ts", "backgroundWallpaper", ["src", "desktop"]);
		expect(desktop).toEqual([]);
	});

	it("浏览器数据：集合视图列出当前生效图片，全部文件视图列出 uploads", async () => {
		const { root, image } = setup();
		const before = await browser(root);
		expect(before.collections.length).toBeGreaterThan(4);
		const avatar = before.collections.find((c) => c.id === "avatar");
		expect(avatar?.items[0]?.name).toBe("head.avif");
		expect(avatar?.items[0]?.source).toBe("asset");
		expect(avatar?.items[0]?.size).toBeGreaterThan(0);
		expect(avatar?.items[0]?.preview).toMatch(/^data:image\/avif;base64,/);
		expect(before.library.length).toBe(0);

		await uploadToSlot(root, "desktop", image);
		const after = await browser(root);
		const desktop = after.collections.find((c) => c.id === "desktop");
		expect(desktop?.items.length).toBe(2);
		expect(desktop?.items[1]?.source).toBe("upload");
		expect(desktop?.items[1]?.url).toMatch(/^\/uploads\//);
		expect(after.library.length).toBe(1);
		expect(after.library[0].url).toBe(desktop?.items[1]?.url);
		expect(after.library[0].size).toBeGreaterThan(0);
		expect(after.library[0].preview).toMatch(/^data:image\/png;base64,/);
	});

	it("浏览器数据：远程图片标为 remote 且没有本地大小", async () => {
		const { root } = setup();
		await setSlotValue(root, "avatar", "https://example.com/me.png");
		const item = (await browser(root)).collections.find((c) => c.id === "avatar")?.items[0];
		expect(item?.source).toBe("remote");
		expect(item?.size).toBeNull();
		expect(item?.preview).toBe("https://example.com/me.png");
	});
});

describe("图片删除", () => {
	it("批量移出集合：倒序删除多张，不会因索引漂移删错", async () => {
		const { root, image } = setup();
		await uploadToSlot(root, "desktop", image);
		await uploadToSlot(root, "desktop", image);
		const n = await removeSlotValues(root, "desktop", [0, 2]);
		expect(n).toBe(2);
		const desktop = await valueOf(root, "src/config/backgroundWallpaper.ts", "backgroundWallpaper", ["src", "desktop"]);
		expect(desktop).toHaveLength(1);
		expect((desktop as string[])[0]).toMatch(/^\/uploads\//);
	});

	it("删除上传图片：自动清理配置引用，移入回收站，并报告文章里的剩余引用", async () => {
		const { root, image } = setup();
		await uploadToSlot(root, "avatar", image);
		const url = await valueOf(root, "src/config/profileConfig.ts", "profileConfig", ["avatar"]);
		const name = path.basename(String(url));
		expect(deletionRefs(root, [name])[name]).toContain("src/config/profileConfig.ts");

		fs.mkdirSync(path.join(root, "src/content/posts"), { recursive: true });
		fs.writeFileSync(path.join(root, "src/content/posts/demo.md"), `![图](${url})\n`, "utf8");
		const trashDir = path.join(root, ".trash-test");
		fs.mkdirSync(trashDir, { recursive: true });

		const res = await deleteLibraryFiles(root, [name], async (file) => {
			fs.renameSync(file, path.join(trashDir, path.basename(file)));
		});
		expect(res.removed).toEqual([name]);
		expect(res.cleaned.join(" ")).toContain("头像");
		expect(await valueOf(root, "src/config/profileConfig.ts", "profileConfig", ["avatar"])).toBe("");
		expect(fs.existsSync(path.join(root, "public/uploads", name))).toBe(false);
		expect(fs.existsSync(path.join(trashDir, name))).toBe(true);
		expect(res.remaining[name]).toContain("src/content/posts/demo.md");
		expect(res.remaining[name]).not.toContain("src/config/profileConfig.ts");
		expect((await browser(root)).library).toHaveLength(0);
	});

	it("拒绝删除不存在或名字不合法的上传图片", async () => {
		const { root } = setup();
		const trash = async () => {};
		await expect(deleteLibraryFiles(root, ["../evil.png"], trash)).rejects.toThrow(/文件名不合法/);
		await expect(deleteLibraryFiles(root, ["nope.png"], trash)).rejects.toThrow(/图片不存在/);
	});
});
