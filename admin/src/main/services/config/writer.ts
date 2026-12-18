import fs from "node:fs";
import path from "node:path";
import { Node, Project, type ObjectLiteralExpression, type Node as MorphNode } from "ts-morph";
import { invalidateConfigCache, readObjectLiteral } from "./reader";
import { AppError, resolveInside, writeAtomic } from "../types";

export interface ConfigUpdate {
	path: (string | number)[];
	value?: unknown;
	/** 删除该路径对应的属性或数组元素 */
	remove?: boolean;
}

export interface WriteResult {
	file: string;
	oldText: string;
	newText: string;
	diff: string;
}

function serialize(value: unknown): string {
	if (value === undefined) return "undefined";
	if (value === null) return "null";
	if (value instanceof Date) return `new Date(${JSON.stringify(value.toISOString())})`;
	return JSON.stringify(value, null, 2);
}

function unwrap(node: MorphNode): MorphNode {
	if (Node.isAsExpression(node) || Node.isParenthesizedExpression(node) || Node.isNonNullExpression(node)) {
		return unwrap(node.getExpression());
	}
	return node;
}

function childOf(node: MorphNode, segment: string | number): MorphNode | undefined {
	const n = unwrap(node);
	if (Node.isObjectLiteralExpression(n)) {
		const prop = n.getProperty(String(segment));
		if (prop && Node.isPropertyAssignment(prop)) return prop.getInitializerOrThrow();
		return undefined;
	}
	if (Node.isArrayLiteralExpression(n)) {
		if (typeof segment === "number") return n.getElements()[segment];
		if (String(segment).includes("=")) {
			const [key, val] = String(segment).split(/=(.*)/s);
			for (const el of n.getElements()) {
				const obj = unwrap(el);
				if (Node.isObjectLiteralExpression(obj)) {
					const p = obj.getProperty(key);
					if (p && Node.isPropertyAssignment(p)) {
						const init = unwrap(p.getInitializerOrThrow());
						if (Node.isStringLiteral(init) && init.getLiteralValue() === val) return el;
						if (Node.isNumericLiteral(init) && String(init.getLiteralValue()) === val) return el;
					}
				}
			}
		}
	}
	return undefined;
}

function valueAt(obj: unknown, segments: (string | number)[]): unknown {
	let cur: unknown = obj;
	for (const seg of segments) {
		if (cur == null) return undefined;
		if (typeof seg === "number") cur = Array.isArray(cur) ? cur[seg] : undefined;
		else if (String(seg).includes("=")) {
			const [key, val] = String(seg).split(/=(.*)/s);
			cur = Array.isArray(cur) ? cur.find((x) => x && typeof x === "object" && String((x as Record<string, unknown>)[key]) === val) : undefined;
		} else cur = (cur as Record<string, unknown>)[String(seg)];
	}
	return cur;
}

function simpleDiff(before: string, after: string): string {
	const a = before.split("\n");
	const b = after.split("\n");
	const out: string[] = [];
	const max = Math.max(a.length, b.length);
	for (let i = 0; i < max; i++) {
		if (a[i] !== b[i]) {
			if (a[i] !== undefined) out.push(`- ${a[i]}`);
			if (b[i] !== undefined) out.push(`+ ${b[i]}`);
		}
	}
	return out.slice(0, 200).join("\n");
}

interface RemovalRecord {
	index: number;
	parentPath: (string | number)[];
	/** 删除前父数组的长度；删除对象属性时为 null */
	parentLength: number | null;
}

function applyUpdates(
	sf: ReturnType<Project["createSourceFile"]>,
	exportName: string,
	updates: ConfigUpdate[],
): { root: ObjectLiteralExpression; removals: RemovalRecord[] } {
	const decl = sf.getVariableDeclarations().find((d) => d.getName() === exportName);
	const init = decl?.getInitializer();
	if (!init || !Node.isObjectLiteralExpression(unwrap(init))) {
		throw new AppError("CONFIG_AST", `未找到 ${exportName} 的对象字面量`);
	}
	const rootObj = unwrap(init) as ObjectLiteralExpression;
	const removals: RemovalRecord[] = [];
	for (const [index, u] of updates.entries()) {
		if (u.path.length === 0) throw new AppError("CONFIG_PATH", "配置路径不能为空");
		const parentSegs = u.path.slice(0, -1);
		const last = u.path[u.path.length - 1];
		let parent: MorphNode = rootObj;
		for (const seg of parentSegs) {
			const next = childOf(parent, seg);
			if (!next) throw new AppError("CONFIG_PATH", `配置路径不存在：${u.path.join(".")}`);
			parent = next;
		}
		const p = unwrap(parent);
		if (Node.isObjectLiteralExpression(p)) {
			const prop = p.getProperty(String(last));
			if (u.remove) {
				if (prop) {
					prop.remove();
					removals.push({ index, parentPath: parentSegs, parentLength: null });
				}
				continue;
			}
			const text = serialize(u.value);
			if (prop && Node.isPropertyAssignment(prop)) prop.getInitializerOrThrow().replaceWithText(text);
			else if (prop) prop.remove();
			if (!p.getProperty(String(last))) p.addPropertyAssignment({ name: JSON.stringify(String(last)), initializer: text });
		} else if (Node.isArrayLiteralExpression(p)) {
			if (typeof last !== "number") throw new AppError("CONFIG_PATH", "数组路径最后一段必须是索引");
			const elements = p.getElements();
			if (u.remove) {
				if (elements[last]) {
					p.removeElement(last);
					removals.push({ index, parentPath: parentSegs, parentLength: elements.length });
				}
			} else if (elements[last]) {
				elements[last].replaceWithText(serialize(u.value));
			} else {
				p.addElement(serialize(u.value));
			}
		} else {
			throw new AppError("CONFIG_PATH", `无法在 ${p.getKindName()} 上设置属性`);
		}
	}
	return { root: rootObj, removals };
}

/**
 * AST 安全写入：内存改文本 → 临时文件重新解析验证 → 通过后原子替换。
 * 任何失败都不会改动原文件。
 */
export async function updateConfig(
	root: string,
	relFile: string,
	exportName: string,
	updates: ConfigUpdate[],
): Promise<WriteResult> {
	const file = resolveInside(root, relFile);
	if (!fs.existsSync(file)) throw new AppError("NOT_FOUND", `配置文件不存在：${relFile}`);
	const oldText = fs.readFileSync(file, "utf8");
	const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true } });
	const sf = project.createSourceFile(path.basename(file), oldText, { overwrite: true });
	const { removals } = applyUpdates(sf, exportName, updates);
	let newText = sf.getFullText();
	// ts-morph 会保留原始格式，仅去掉尾部多余空行差异
	if (!newText.endsWith("\n") && oldText.endsWith("\n")) newText += "\n";
	if (newText === oldText) return { file: relFile, oldText, newText, diff: "" };

	const tmp = path.join(path.dirname(file), `.${path.basename(file)}.firefly-check.ts`);
	try {
		fs.writeFileSync(tmp, newText, "utf8");
		const check = readObjectLiteral(tmp, exportName);
		const recs = new Map(removals.map((r) => [r.index, r]));
		const groups = new Map<string, { before: number; count: number }>();
		for (const r of removals) {
			if (r.parentLength === null) continue;
			const key = r.parentPath.join(".");
			const g = groups.get(key) ?? { before: r.parentLength, count: 0 };
			g.before = Math.max(g.before, r.parentLength);
			g.count++;
			groups.set(key, g);
		}
		for (const [index, u] of updates.entries()) {
			const actual = valueAt(check, u.path);
			if (u.remove) {
				const rec = recs.get(index);
				if (!rec) continue; // 目标原本就不存在，无需校验
				if (rec.parentLength !== null) {
					// 数组元素删除后索引会前移，按「父数组长度减少了多少」校验才准确
					const g = groups.get(rec.parentPath.join("."));
					const parent = valueAt(check, rec.parentPath);
					if (!g || !Array.isArray(parent) || parent.length !== g.before - g.count) {
						throw new AppError("CONFIG_VERIFY", `删除校验失败：${u.path.join(".")}`);
					}
				} else if (actual !== undefined && actual !== null) {
					throw new AppError("CONFIG_VERIFY", `删除校验失败：${u.path.join(".")}`);
				}
			} else if (JSON.stringify(actual ?? null) !== JSON.stringify(u.value ?? null)) {
				throw new AppError("CONFIG_VERIFY", `字段 ${u.path.join(".")} 写入后校验不一致`);
			}
		}
	} catch (e) {
		try { fs.unlinkSync(tmp); } catch { /* 忽略 */ }
		throw new AppError(
			"CONFIG_WRITE",
			"配置写入校验失败，原文件保持不变",
			e instanceof Error ? e.message : String(e),
		);
	}
	try { fs.unlinkSync(tmp); } catch { /* 忽略 */ }
	writeAtomic(file, newText);
	invalidateConfigCache();
	return { file: relFile, oldText, newText, diff: simpleDiff(oldText, newText) };
}

/** 整体替换某个导出值（用于友链数组、壁纸列表等 object-list 编辑） */
export async function replaceExport(
	root: string,
	relFile: string,
	exportName: string,
	value: unknown,
): Promise<WriteResult> {
	const file = resolveInside(root, relFile);
	if (!fs.existsSync(file)) throw new AppError("NOT_FOUND", `配置文件不存在：${relFile}`);
	const oldText = fs.readFileSync(file, "utf8");
	const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true } });
	const sf = project.createSourceFile(path.basename(file), oldText, { overwrite: true });
	const decl = sf.getVariableDeclarations().find((d) => d.getName() === exportName);
	if (!decl) throw new AppError("CONFIG_AST", `未找到导出 ${exportName}`);
	const init = decl.getInitializerOrThrow();
	const start = init.getStart();
	const end = init.getEnd();
	let newText = oldText.slice(0, start) + serialize(value) + oldText.slice(end);
	if (!newText.endsWith("\n") && oldText.endsWith("\n")) newText += "\n";
	if (newText === oldText) return { file: relFile, oldText, newText, diff: "" };
	const tmp = path.join(path.dirname(file), `.${path.basename(file)}.firefly-check.ts`);
	try {
		fs.writeFileSync(tmp, newText, "utf8");
		const check = readObjectLiteral(tmp, exportName);
		if (JSON.stringify(check) !== JSON.stringify(value)) {
			throw new AppError("CONFIG_VERIFY", `${exportName} 写入后校验不一致`);
		}
	} catch (e) {
		try { fs.unlinkSync(tmp); } catch { /* 忽略 */ }
		throw new AppError("CONFIG_WRITE", "配置写入校验失败，原文件保持不变", e instanceof Error ? e.message : String(e));
	}
	try { fs.unlinkSync(tmp); } catch { /* 忽略 */ }
	writeAtomic(file, newText);
	invalidateConfigCache();
	return { file: relFile, oldText, newText, diff: simpleDiff(oldText, newText) };
}

/** 高级文本编辑：带 AST 语法检查，失败回滚 */
export function writeConfigRaw(root: string, relFile: string, content: string): WriteResult {
	const file = resolveInside(root, relFile);
	const oldText = fs.readFileSync(file, "utf8");
	const project = new Project({ useInMemoryFileSystem: true });
	const tmpName = path.basename(file);
	const sf = project.createSourceFile(tmpName, content, { overwrite: true });
	const diagnostics = sf.getPreEmitDiagnostics().filter((d) => d.getCategory() === 1 /* error */);
	if (diagnostics.length > 0) {
		throw new AppError("CONFIG_SYNTAX", "文本存在语法错误，未保存", diagnostics.slice(0, 3).map((d) => d.getMessageText()).join("; "));
	}
	writeAtomic(file, content);
	invalidateConfigCache();
	return { file: relFile, oldText, newText: content, diff: simpleDiff(oldText, content) };
}
