import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createJiti } from "jiti";
import { Node, Project, type SourceFile, SyntaxKind, ts } from "ts-morph";
import { AppError, resolveInside } from "../types";

export interface ConfigLoadResult {
	value: unknown;
	source: "jiti" | "ast";
}

interface CacheEntry {
	stamp: string;
	result: ConfigLoadResult;
}

/** 按文件内容修改时间/大小失效的读取缓存，避免 jiti 模块缓存返回旧值 */
const cache = new Map<string, CacheEntry>();

export function invalidateConfigCache(): void {
	cache.clear();
}

/** 用 ts-morph 从源码 AST 提取导出字面量（不执行代码，作为 jiti 失败时的降级） */
export function readObjectLiteral(filePath: string, exportName: string): unknown {
	const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true } });
	const sf = project.createSourceFile(path.basename(filePath), fs.readFileSync(filePath, "utf8"), { overwrite: true });
	const decl = sf.getVariableDeclarations().find((d) => d.getName() === exportName);
	const init = decl?.getInitializer();
	if (!init) throw new AppError("CONFIG_AST", `未在 ${path.basename(filePath)} 找到 ${exportName} 导出`);
	const unwrapped = Node.isAsExpression(init) ? init.getExpression() : init;
	if (!Node.isObjectLiteralExpression(unwrapped) && !Node.isArrayLiteralExpression(unwrapped)) {
		throw new AppError("CONFIG_AST", `${exportName} 不是可直接读取的对象/数组字面量`);
	}
	return literalValue(unwrapped, collectLocals(sf));
}

/**
 * 收集文件内的字面量常量（如 siteConfig.ts 顶部的 `const SITE_LANG = "zh_CN"`），
 * 让 `lang: SITE_LANG` 这类引用也能被 AST 静态求值。
 * 只接受纯字面量，避免依赖声明顺序或产生循环。
 */
function collectLocals(sf: SourceFile): Map<string, unknown> {
	const locals = new Map<string, unknown>();
	for (const decl of sf.getVariableDeclarations()) {
		const init = decl.getInitializer();
		if (!init) continue;
		const value = literalValue(init);
		if (value !== undefined) locals.set(decl.getName(), value);
	}
	return locals;
}

function literalValue(node: Node, locals?: Map<string, unknown>): unknown {
	if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) return node.getLiteralValue();
	if (Node.isNumericLiteral(node)) return Number(node.getLiteralValue());
	if (Node.isObjectLiteralExpression(node)) {
		const out: Record<string, unknown> = {};
		for (const prop of node.getProperties()) {
			if (Node.isPropertyAssignment(prop)) {
				const key = prop.getName().replace(/^["']|["']$/g, "");
				out[key] = literalValue(prop.getInitializerOrThrow(), locals);
			}
		}
		return out;
	}
	if (Node.isArrayLiteralExpression(node)) return node.getElements().map((el) => literalValue(el, locals));
	if (node.getKind() === SyntaxKind.TrueKeyword) return true;
	if (node.getKind() === SyntaxKind.FalseKeyword) return false;
	if (node.getKind() === SyntaxKind.NullKeyword) return null;
	if (Node.isPrefixUnaryExpression(node)) {
		const operand = literalValue(node.getOperand(), locals);
		if (typeof operand === "number") return node.getOperatorToken() === ts.SyntaxKind.MinusToken ? -operand : operand;
		return operand;
	}
	if (Node.isAsExpression(node) || Node.isParenthesizedExpression(node) || Node.isNonNullExpression(node)) {
		return literalValue(node.getExpression(), locals);
	}
	if (Node.isIdentifier(node)) {
		if (node.getText() === "undefined") return undefined;
		if (locals?.has(node.getText())) return locals.get(node.getText());
	}
	// 无法静态求值的表达式返回 undefined，避免误判
	return undefined;
}

/** AST 结果里若含无法静态求值的表达式，则说明该文件需要 jiti 执行 */
function hasUnresolved(value: unknown): boolean {
	if (value === undefined) return true;
	if (Array.isArray(value)) return value.some(hasUnresolved);
	if (value && typeof value === "object") return Object.values(value).some(hasUnresolved);
	return false;
}

/** 加载 src/config/<file> 中 exportName 的当前值；文件被修改后自动重新加载 */
export async function loadConfig(root: string, relFile: string, exportName: string): Promise<ConfigLoadResult> {
	const file = resolveInside(root, relFile);
	if (!fs.existsSync(file)) throw new AppError("NOT_FOUND", `配置文件不存在：${relFile}`);
	const stat = fs.statSync(file);
	const key = `${file}|${exportName}`;
	const stamp = `${stat.mtimeMs}|${stat.size}`;
	const hit = cache.get(key);
	if (hit && hit.stamp === stamp) return hit.result;

	let result: ConfigLoadResult | null = null;
	// 优先 AST：每次读磁盘、无 ESM 模块缓存、不执行配置代码
	try {
		const value = readObjectLiteral(file, exportName);
		if (!hasUnresolved(value)) result = { value, source: "ast" };
	} catch {
		/* 非纯字面量导出，交给 jiti 求值 */
	}
	if (!result) {
		try {
			const mod = (await createJiti(pathToFileURL(__filename).href).import(pathToFileURL(file).href)) as Record<string, unknown>;
			const value = mod?.[exportName];
			if (value === undefined) throw new Error(`导出 ${exportName} 不存在`);
			result = { value, source: "jiti" };
		} catch (e) {
			throw new AppError("CONFIG_READ", `读取配置 ${relFile} 失败`, e instanceof Error ? e.message : String(e));
		}
	}
	cache.set(key, { stamp, result });
	return result;
}

export function configFiles(root: string): string[] {
	const dir = resolveInside(root, "src/config");
	if (!fs.existsSync(dir)) return [];
	return fs.readdirSync(dir).filter((f) => f.endsWith(".ts") && f !== "index.ts").sort();
}
