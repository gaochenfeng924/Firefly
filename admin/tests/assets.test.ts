import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { listSlots, removeSlotValue, setSlotValue, toPreview, uploadToSlot } from "../src/main/services/assets";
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
});
