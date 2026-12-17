/**
 * ipcRenderer.invoke 使用结构化克隆传递参数，Svelte 5 的 `$state` 是 Proxy，
 * 直接传过去会抛 "An object could not be cloned."（DataCloneError）。
 * 统一在 preload 边界把参数净化成纯数据，渲染层无需关心自己传的是不是响应式对象。
 */
export function toPlain(value: unknown, seen?: WeakSet<object>, depth = 0): unknown {
	if (value === null || typeof value !== "object") return value;
	// 某些代理每次读取都返回新对象，WeakSet 抓不住循环，用深度上限兜底
	if (depth > 64) return undefined;
	const stack = seen ?? new WeakSet<object>();
	if (stack.has(value)) return undefined;
	stack.add(value);
	let out: unknown;
	if (Array.isArray(value)) {
		out = value.map((v) => toPlain(v, stack, depth + 1));
	} else {
		const obj: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(value)) {
			if (typeof v === "function" || typeof v === "symbol") continue;
			obj[k] = toPlain(v, stack, depth + 1);
		}
		out = obj;
	}
	stack.delete(value);
	return out;
}
