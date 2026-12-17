import fs from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { wrapApi } from "../src/renderer/src/lib/api";
import { loadConfig } from "../src/main/services/config/reader";
import { getSchema, valueAt } from "../src/main/services/config/schema";
import { updateConfig } from "../src/main/services/config/writer";
import { toPlain } from "../src/preload/plain";
import { cleanupAll, makeBlog } from "./helpers";

afterAll(cleanupAll);

/** 模拟 Svelte 5 $state 返回的响应式 Proxy（同一目标复用同一代理） */
const proxies = new WeakMap<object, object>();
function reactive<T extends object>(value: T): T {
	const cached = proxies.get(value);
	if (cached) return cached as T;
	const proxy = new Proxy(value, {
		get(target, key, receiver) {
			const v = Reflect.get(target, key, receiver);
			return v !== null && typeof v === "object" ? reactive(v) : v;
		},
	});
	proxies.set(value, proxy);
	return proxy;
}

function profileFixture(): string {
	const root = makeBlog();
	fs.writeFileSync(path.join(root, "src/config/profileConfig.ts"), `export const profileConfig: ProfileConfig = {
\tavatar: "",
\tname: "测试",
\tbio: "",
\ttechStack: [
\t\t{ icon: "simple-icons:python", name: "Python" },
\t],
\tlinks: [],
};\n`, "utf8");
	return root;
}

describe("渲染层 API 参数净化", () => {
	it("命名空间方法调用前会净化响应式参数", async () => {
		const calls: unknown[][] = [];
		const source = {
			config: { update: (...args: unknown[]) => { calls.push(args); return Promise.resolve({ ok: true }); } },
		};
		const api = wrapApi(source as never);
		const values = reactive({ techStack: [{ icon: "simple-icons:rust", name: "Rust" }] });
		const payload = { "profileConfig.techStack": values.techStack };
		await api.config.update("profile-extra", payload);
		expect(calls[0][0]).toBe("profile-extra");
		expect(calls[0][1]).toEqual({ "profileConfig.techStack": [{ icon: "simple-icons:rust", name: "Rust" }] });
		expect(() => structuredClone(calls[0][1])).not.toThrow();
	});

	it("未净化的响应式参数正是旧版报错的原因", () => {
		const values = reactive({ techStack: [{ icon: "x", name: "X" }] });
		const payload = { "profileConfig.techStack": values.techStack };
		expect(() => structuredClone(payload)).toThrow();
	});

	it("contextBridge 式不可配置属性可安全包装且仍净化参数", async () => {
		// 复现 Electron exposeInMainWorld：不可配置、不可写、可枚举的数据属性
		const projectNs: Record<string, unknown> = {};
		Object.defineProperty(projectNs, "select", {
			enumerable: true, configurable: false, writable: false,
			value: () => Promise.resolve({ ok: true, data: "E:/blog" }),
		});
		let captured: unknown = null;
		Object.defineProperty(projectNs, "validate", {
			enumerable: true, configurable: false, writable: false,
			value: (p: unknown) => { captured = p; return Promise.resolve({ ok: true }); },
		});
		const source: Record<string, unknown> = {};
		Object.defineProperty(source, "project", {
			enumerable: true, configurable: false, writable: false, value: projectNs,
		});

		const api = wrapApi(source as never);
		await expect(api.project.select()).resolves.toEqual({ ok: true, data: "E:/blog" });
		const values = reactive({ techStack: [{ icon: "x", name: "X" }] });
		await api.project.validate(values.techStack as never);
		expect(captured).toEqual([{ icon: "x", name: "X" }]);
		expect(() => structuredClone(captured)).not.toThrow();
	});
});

describe("添加技术栈端到端", () => {
	it("净化后的 payload 能写入 profileConfig.ts 并被重新读取", async () => {
		const root = profileFixture();
		const group = getSchema("profile-extra")[0];
		const f = group.fields.find((x) => x.key === "profileConfig.techStack");
		expect(f?.path).toEqual(["techStack"]);

		// 复现设置页：listOf → 添加一项 → saveGroup 收集 payload
		const values = reactive<Record<string, unknown>>({
			"profileConfig.techStack": [
				{ icon: "simple-icons:python", name: "Python" },
				{ icon: "simple-icons:rust", name: "Rust" },
			],
		});
		const payload: Record<string, unknown> = {};
		payload[f!.key] = values[f!.key];

		// 复现 preload 边界的净化，再复现 config:update 构造 updates
		const clean = toPlain(payload) as Record<string, unknown>;
		const res = await updateConfig(root, f!.file, f!.exportName, [{ path: f!.path, value: clean[f!.key] }]);
		expect(res.diff).toContain("Rust");

		const { value } = await loadConfig(root, f!.file, f!.exportName);
		expect(valueAt(value, ["techStack"])).toEqual([
			{ icon: "simple-icons:python", name: "Python" },
			{ icon: "simple-icons:rust", name: "Rust" },
		]);
		const text = fs.readFileSync(path.join(root, f!.file), "utf8");
		expect(text).toContain('avatar: ""');
		expect(text).toContain('name: "测试"');
	});
});
