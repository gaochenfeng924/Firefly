import { describe, expect, it } from "vitest";
import { toPlain } from "../src/preload/plain";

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

describe("IPC 参数净化", () => {
	it("响应式数组变成普通数组且可被结构化克隆", () => {
		const proxy = reactive(["a.png", "b.png"]);
		const plain = toPlain(proxy) as string[];
		expect(Array.isArray(plain)).toBe(true);
		expect(plain).toEqual(["a.png", "b.png"]);
		expect(structuredClone(plain)).toEqual(["a.png", "b.png"]);
	});

	it("嵌套响应式对象递归净化，结果不含 Proxy", () => {
		const proxy = reactive({
			title: "博客",
			items: [{ name: "a", tags: ["x", "y"] }, { name: "b", tags: [] }],
			enabled: true,
			weight: 10,
		});
		const plain = toPlain(proxy) as Record<string, unknown>;
		expect(plain).toEqual({
			title: "博客",
			items: [{ name: "a", tags: ["x", "y"] }, { name: "b", tags: [] }],
			enabled: true,
			weight: 10,
		});
		expect(structuredClone(plain)).toEqual(plain);
	});

	it("基本类型与 undefined 原样返回", () => {
		expect(toPlain("hello")).toBe("hello");
		expect(toPlain(3)).toBe(3);
		expect(toPlain(true)).toBe(true);
		expect(toPlain(null)).toBeNull();
		expect(toPlain(undefined)).toBeUndefined();
	});

	it("跳过函数与 symbol 属性", () => {
		const plain = toPlain({ a: 1, fn: () => 1, sym: Symbol("x") }) as Record<string, unknown>;
		expect(plain).toEqual({ a: 1 });
	});

	it("循环引用不会无限递归，且仍可克隆", () => {
		const obj: Record<string, unknown> = { name: "root" };
		obj.self = obj;
		const plain = toPlain(reactive(obj)) as Record<string, unknown>;
		expect(plain.name).toBe("root");
		expect(plain.self).toBeUndefined();
		expect(() => structuredClone(plain)).not.toThrow();
	});

	it("同一对象出现在多个分支不会被误判为循环", () => {
		const shared = { tag: "shared" };
		const plain = toPlain(reactive({ a: shared, b: shared })) as Record<string, unknown>;
		expect(plain).toEqual({ a: { tag: "shared" }, b: { tag: "shared" } });
	});
});
