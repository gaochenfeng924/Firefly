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

/** 惰性包装 contextBridge API：所有命名空间方法在调用前净化参数 */
export function wrapApi(source: FireflyApi): FireflyApi {
	return new Proxy(source, {
		get(target, key) {
			const ns = Reflect.get(target, key);
			if (ns === null || typeof ns !== "object") return ns;
			return new Proxy(ns, {
				get(nsTarget, method) {
					const fn = Reflect.get(nsTarget, method);
					if (typeof fn !== "function") return fn;
					return (...args: unknown[]) => fn.apply(nsTarget, args.map((a) => plain(a)));
				},
			});
		},
	}) as FireflyApi;
}
