import { describe, expect, it } from "vitest";
import { extractDevUrl, previewInfo } from "../src/main/services/process";

describe("dev 预览地址探测", () => {
	it("把 Astro 的 localhost 地址统一成 127.0.0.1", () => {
		expect(extractDevUrl("  ┃ Local    http://localhost:4321/")).toBe("http://127.0.0.1:4321");
	});

	it("端口被占用而递增时解析真实端口", () => {
		expect(extractDevUrl("http://127.0.0.1:4323/")).toBe("http://127.0.0.1:4323");
	});

	it("带 ANSI 颜色码的输出也能解析", () => {
		expect(extractDevUrl("\u001b[36mhttp://localhost:4330/\u001b[0m")).toBe("http://127.0.0.1:4330");
	});

	it("普通日志与外网地址不会被误判", () => {
		expect(extractDevUrl("watching for file changes...")).toBeNull();
		expect(extractDevUrl("see https://docs.astro.build/en/guides/")).toBeNull();
	});

	it("未启动预览时返回未就绪且无地址", async () => {
		const info = await previewInfo();
		expect(info).toEqual({ running: false, url: null, ready: false });
	});
});
