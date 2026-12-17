import fs from "node:fs";
import { simpleGit } from "simple-git";
import { AppError, resolveInside } from "./types";

export interface GitChange {
	path: string;
	status: string;
}

export interface GitStatus {
	isRepo: boolean;
	branch: string;
	remote: string;
	changes: GitChange[];
	ahead: number;
	behind: number;
}

export interface GitInfo {
	isRepo: boolean;
	branch: string;
	remote: string;
}

function git(root: string) {
	return simpleGit(root);
}

export async function gitInfo(root: string): Promise<GitInfo> {
	const g = git(root);
	const isRepo = await g.checkIsRepo();
	if (!isRepo) return { isRepo: false, branch: "", remote: "" };
	let branch = "";
	try {
		branch = (await g.revparse(["--abbrev-ref", "HEAD"])).trim();
	} catch {
		/* 新仓库尚无提交 */
	}
	let remote = "";
	try {
		remote = String(await g.remote(["get-url", "origin"])).trim();
	} catch {
		/* 未配置 origin */
	}
	return { isRepo, branch, remote };
}

export async function gitStatus(root: string): Promise<GitStatus> {
	const info = await gitInfo(root);
	if (!info.isRepo) {
		return { ...info, changes: [], ahead: 0, behind: 0 };
	}
	const g = git(root);
	const status = await g.status();
	const changes: GitChange[] = [];
	const groups: Array<[string[], string]> = [
		[status.modified, "修改"],
		[status.created, "新增"],
		[status.deleted, "删除"],
		[status.renamed.map((r) => r.to ?? r.from), "重命名"],
		[status.not_added, "未跟踪"],
	];
	for (const [files, label] of groups) for (const f of files) changes.push({ path: f, status: label });
	return {
		...info,
		changes: changes.sort((a, b) => a.path.localeCompare(b.path)),
		ahead: status.ahead,
		behind: status.behind,
	};
}

export async function gitDiff(root: string): Promise<string> {
	return git(root).diff(["--stat"]);
}

export async function gitStageAll(root: string): Promise<void> {
	await git(root).add(["-A"]);
}

export async function gitCommit(root: string, message: string): Promise<string> {
	if (!message.trim()) throw new AppError("BAD_MESSAGE", "提交信息不能为空");
	const res = await git(root).commit(message.trim());
	return res.commit || "";
}

export async function gitPush(root: string): Promise<string> {
	const info = await gitInfo(root);
	if (!info.remote) throw new AppError("NO_REMOTE", "未配置 origin 远端，无法推送");
	return (await git(root).push("origin", info.branch || undefined)).toString();
}

export interface DiscardResult {
	/** 从 HEAD 恢复到上次提交内容的文件 */
	restored: string[];
	/** 被删除的新增/未跟踪文件 */
	removed: string[];
}

/**
 * 放弃指定的未提交改动，把工作区还原到 HEAD 状态。
 *
 * 安全边界（重要）：
 * - 只接受 git status 中实际出现的路径，且经 resolveInside 校验，不能传入任意路径；
 * - 不用 `reset --hard` / `clean -fd`，因此不会碰 .gitignore 或 exclude 里的文件
 *   （例如 .workbuddy/、交接文档）以及其它未跟踪但未被选中的文件；
 * - HEAD 中已有的文件用 git restore --staged --worktree 恢复（含被删除、被修改、已暂存的改动）；
 * - HEAD 中不存在的文件（新增/未跟踪）先从暂存区移除，再删除磁盘文件；
 * - 重命名的来源文件一并恢复。
 */
export async function gitDiscard(root: string, paths: string[]): Promise<DiscardResult> {
	if (!Array.isArray(paths) || paths.length === 0) {
		throw new AppError("NO_CHANGES", "没有需要放弃的改动");
	}
	const g = git(root);
	const status = await g.status();

	const renameFrom = new Map<string, string>();
	for (const r of status.renamed) {
		const to = r.to ?? "";
		const from = r.from ?? "";
		if (to && from) renameFrom.set(to, from);
	}

	const allowed = new Set<string>([
		...status.modified,
		...status.created,
		...status.deleted,
		...status.not_added,
		...status.conflicted,
		...status.renamed.map((r) => r.to ?? r.from),
	]);
	// 只允许放弃当前 status 中列出的文件，杜绝路径注入
	const selected = [...new Set(paths.map((p) => String(p)))].filter((p) => allowed.has(p));
	if (!selected.length) throw new AppError("NO_CHANGES", "所选文件没有待放弃的改动，请刷新状态后重试");
	for (const p of selected) resolveInside(root, p);

	let trackedInHead: Set<string>;
	try {
		trackedInHead = new Set(
			(await g.raw(["ls-tree", "-r", "--name-only", "HEAD"]))
				.split("\n")
				.map((s) => s.trim())
				.filter(Boolean),
		);
	} catch {
		// 尚无提交的新仓库：没有任何文件属于 HEAD
		trackedInHead = new Set();
	}

	const toRestore: string[] = [];
	const toRemove: string[] = [];
	for (const p of selected) {
		if (trackedInHead.has(p)) toRestore.push(p);
		else toRemove.push(p);
		const from = renameFrom.get(p);
		if (from && trackedInHead.has(from)) toRestore.push(from);
	}
	const restoreList = [...new Set(toRestore)];
	const removeList = [...new Set(toRemove)];

	// 1) 把 HEAD 中已有的文件恢复到上次提交状态（同时清理暂存区）
	if (restoreList.length) {
		await g.raw(["restore", "--staged", "--worktree", "--", ...restoreList]);
	}
	// 2) HEAD 中不存在的文件：先移出暂存区（未跟踪的文件不在 index 中，忽略报错）
	if (removeList.length) {
		try {
			await g.raw(["restore", "--staged", "--", ...removeList]);
		} catch {
			for (const p of removeList) {
				try { await g.raw(["restore", "--staged", "--", p]); } catch { /* 未跟踪文件不在暂存区 */ }
			}
		}
		for (const p of removeList) {
			const target = resolveInside(root, p);
			if (!fs.existsSync(target)) continue;
			const stat = fs.lstatSync(target);
			if (stat.isSymbolicLink() || stat.isFile()) fs.rmSync(target, { force: true });
			else if (stat.isDirectory()) fs.rmSync(target, { recursive: true, force: true });
		}
	}
	return { restored: restoreList, removed: removeList };
}
