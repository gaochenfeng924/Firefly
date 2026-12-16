import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createJiti } from "jiti";
import { Node, Project, SyntaxKind, ts } from "ts-morph";
import { AppError, resolveInside } from "../types";

export interface ConfigLoadResult {
	value: unknown;
	source: "jiti" | "ast";
}

let jitiInstance: ReturnType<typeof createJiti> | null = null;

function jiti() {
	if (!jitiInstance) {
		jitiInstance = createJiti(pathToFileURL(__filename).href);
	}
	return jitiInstance;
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
	return literalValue(unwrapped);
}

function literalValue(node: Node): unknown {
	if (Node.isStringLiteral(node) || Node.isNoSubstitutionTemplateLiteral(node)) return node.getLiteralValue();
	if (Node.isNumericLiteral(node)) return Number(node.getLiteralValue());
	if (Node.isObjectLiteralExpression(node)) {
		const out: Record<string, unknown> = {};
		for (const prop of node.getProperties()) {
			if (Node.isPropertyAssignment(prop)) {
				const key = prop.getName().replace(/^["']|["']$/g, "");
				out[key] = literalValue(prop.getInitializerOrThrow());
			}
		}
		return out;
	}
	if (Node.isArrayLiteralExpression(node)) return node.getElements().map(literalValue);
	if (node.getKind() === SyntaxKind.TrueKeyword) return true;
	if (node.getKind() === SyntaxKind.FalseKeyword) return false;
	if (node.getKind() === SyntaxKind.NullKeyword) return null;
	if (Node.isPrefixUnaryExpression(node)) {
		const operand = literalValue(node.getOperand());
		if (typeof operand === "number") return node.getOperatorToken() === ts.SyntaxKind.MinusToken ? -operand : operand;
		return operand;
	}
	if (Node.isAsExpression(node) || Node.isParenthesizedExpression(node) || Node.isNonNullExpression(node)) {
		return literalValue(node.getExpression());
	}
	if (Node.isIdentifier(node) && node.getText() === "undefined") return undefined;
	// 无法静态求值的表达式返回字符串占位，避免误判
	return undefined;
}

/** 加载 src/config/<file> 中 exportName 的当前值 */
export async function loadConfig(root: string, relFile: string, exportName: string): Promise<ConfigLoadResult> {
	const file = resolveInside(root, relFile);
	if (!fs.existsSync(file)) throw new AppError("NOT_FOUND", `配置文件不存在：${relFile}`);
	try {
		const mod = (await jiti().import(pathToFileURL(file).href)) as Record<string, unknown>;
		const value = mod?.[exportName];
		if (value === undefined) throw new Error(`导出 ${exportName} 不存在`);
		return { value, source: "jiti" };
	} catch (e) {
		try {
			return { value: readObjectLiteral(file, exportName), source: "ast" };
		} catch (astError) {
			throw new AppError(
				"CONFIG_READ",
				`读取配置 ${relFile} 失败`,
				[e instanceof Error ? e.message : String(e), astError instanceof Error ? astError.message : String(astError)].join(" | "),
			);
		}
	}
}

export function configFiles(root: string): string[] {
	const dir = resolveInside(root, "src/config");
	if (!fs.existsSync(dir)) return [];
	return fs.readdirSync(dir).filter((f) => f.endsWith(".ts") && f !== "index.ts").sort();
}
