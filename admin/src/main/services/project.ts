import fs from "node:fs";
import path from "node:path";
import { simpleGit } from "simple-git";
import { AppError, getRoot, resolveInside, setRoot } from "./types";

export interface ProjectValidation {
	valid: boolean;
	reason?: string;
}

export interface ProjectInfo {
	root: string;
	name: string;
	branch: string;
	hasNodeModules: boolean;
	isGitRepo: boolean;
}

/** 校验一个目录是否为可管理的 Firefly 博客根目录 */
export function validateProject(root: string): ProjectValidation {
	if (!root || !fs.existsSync(root)) return { valid: false, reason: "文件夹不存在" };
	let stat: fs.Stats;
	try {
		stat = fs.statSync(root);
	} catch {
		return { valid: false, reason: "无法访问该文件夹" };
	}
	if (!stat.isDirectory()) return { valid: false, reason: "请选择文件夹而不是文件" };

	const required = [
		"package.json",
		"src/config/siteConfig.ts",
		"src/content/posts",
	];
	for (const rel of required) {
		if (!fs.existsSync(path.join(root, rel))) {
			return { valid: false, reason: `缺少 ${rel}，不是有效的 Firefly 博客文件夹` };
		}
	}
	if (!fs.existsSync(path.join(root, "astro.config.mjs")) && !fs.existsSync(path.join(root, "astro.config.ts"))) {
		return { valid: false, reason: "缺少 astro.config.mjs，不是有效的 Firefly 博客文件夹" };
	}
	try {
		const probe = path.join(root, ".firefly-admin-write-probe");
		fs.writeFileSync(probe, "ok");
		fs.unlinkSync(probe);
	} catch {
		return { valid: false, reason: "该文件夹不可写，请更换目录或检查权限" };
	}
	return { valid: true };
}

/** 校验并设为当前项目（同步返回基本信息；完整 git 信息用 getProjectInfo） */
export function openProject(root: string): ProjectInfo {
	const check = validateProject(root);
	if (!check.valid) throw new AppError("INVALID_PROJECT", check.reason ?? "不是有效的 Firefly 博客文件夹");
	const abs = path.resolve(root);
	setRoot(abs);
	const gitDir = path.join(abs, ".git");
	const isGitRepo = fs.existsSync(gitDir);
	let branch = "";
	if (isGitRepo) {
		try {
			const head = fs.readFileSync(path.join(gitDir, "HEAD"), "utf8").trim();
			branch = head.startsWith("ref:") ? head.split("/").pop() ?? "" : head.slice(0, 7);
		} catch { /* 忽略 */ }
	}
	let name = path.basename(abs);
	try {
		const pkg = JSON.parse(fs.readFileSync(path.join(abs, "package.json"), "utf8"));
		if (pkg.name) name = String(pkg.name);
	} catch { /* 保持目录名 */ }
	return { root: abs, name, branch, isGitRepo, hasNodeModules: fs.existsSync(path.join(abs, "node_modules")) };
}

export async function getProjectInfo(): Promise<ProjectInfo> {
	const root = getRoot();
	let branch = "";
	let isGitRepo = false;
	try {
		const git = simpleGit(root);
		isGitRepo = await git.checkIsRepo();
		if (isGitRepo) branch = (await git.revparse(["--abbrev-ref", "HEAD"])).trim();
	} catch {
		/* 不是 git 仓库时忽略 */
	}
	let name = path.basename(root);
	try {
		const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
		if (pkg.name) name = String(pkg.name);
	} catch {
		/* 保持目录名 */
	}
	return {
		root,
		name,
		branch,
		hasNodeModules: fs.existsSync(path.join(root, "node_modules")),
		isGitRepo,
	};
}

export function configFile(root: string, rel: string): string {
	return resolveInside(root, rel);
}
