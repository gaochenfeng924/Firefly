import type { FireflyApi } from "../../../preload/index";

/**
 * contextBridge 与 ipcRenderer.invoke 都使用结构化克隆，Svelte 5 `$state` 的 Proxy
 * 无法被克隆，会抛 "An object could not be cloned."。
 * 在参数进入 contextBridge 之前先转成纯数据（preload 侧 toPlain 是第二道保险）。
 */
export function plain(value: unknown, seen?: WeakSet<object>, depth = 0): unknown {
	if (value === null || typeof value !== "object") return value;
	if (depth > 64) return undefined;
	const stack = seen ?? new WeakSet<object>();
	if (stack.has(value)) return undefined;
	stack.add(value);
	let out: unknown;
	if (Array.isArray(value)) {
		out = value.map((v) => plain(v, stack, depth + 1));
	} else {
		const obj: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(value)) {
			if (typeof v === "function" || typeof v === "symbol") continue;
			obj[k] = plain(v, stack, depth + 1);
		}
		out = obj;
	}
	stack.delete(value);
	return out;
}

/**
 * 用普通对象包装 contextBridge API（不能用 Proxy 包 source）：
 * Electron 暴露的属性是不可配置、不可写的数据属性，Proxy 的 get 返回新值会触发
 * 代理不变量错误，导致所有按钮失效。
 */
export function wrapApi(source: FireflyApi): FireflyApi {
	const wrapped: Record<string, unknown> = {};
	for (const [name, ns] of Object.entries(source)) {
		if (ns === null || typeof ns !== "object") {
			wrapped[name] = ns;
			continue;
		}
		const methods: Record<string, unknown> = {};
		for (const [key, fn] of Object.entries(ns)) {
			methods[key] = typeof fn === "function"
				? (...args: unknown[]) => fn.apply(ns, args.map((a) => plain(a)))
				: fn;
		}
		wrapped[name] = methods;
	}
	// contextBridge 万一不可枚举，退回原对象（preload 侧仍有第二道净化）
	if (Object.keys(wrapped).length === 0) return source;
	return wrapped as unknown as FireflyApi;
}
