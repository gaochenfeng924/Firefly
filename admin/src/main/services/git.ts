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
	// status.ahead/behind 依赖本地分支配置了 upstream，很多克隆/浅克隆仓库没有配置，
	// 会一直显示 0。改用与 origin/<branch> 的 rev-list 对比，保证「未推送提交数」可靠。
	let ahead = status.ahead;
	let behind = status.behind;
	const ref = `origin/${info.branch || "master"}`;
	try {
		await g.revparse(["--verify", ref]);
		const counts = (await g.raw(["rev-list", "--left-right", "--count", `HEAD...${ref}`])).trim().split(/\s+/);
		ahead = Number(counts[0] ?? 0) || 0;
		behind = Number(counts[1] ?? 0) || 0;
	} catch { /* 远端分支还不存在或仓库无提交：保留 status 的值 */ }
	return {
		...info,
		changes: changes.sort((a, b) => a.path.localeCompare(b.path)),
		ahead,
		behind,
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

/**
 * 判断是否为可重试的瞬时网络错误。
 * 常见形态：GitHub 走代理时的 502/503/504、schannel 连接被重置、RPC failed / curl 错误、
 * early EOF、连接超时或断开等。权限、认证、non-fast-forward 之类不是网络抖动，不能盲重试。
 */
export function isTransientPushError(e: unknown): boolean {
	const raw = errorText(e);
	if (!raw) return false;
	if (/permission denied|authentication failed|403 forbidden|not authorized|access denied|non-fast-forward|fetch first|repository not found|no_remote/i.test(raw)) {
		return false;
	}
	return /(\b50[234]\b|bad gateway|rpc failed|curl \d+|schannel|server closed abruptly|ssl_read|could not resolve host|unable to access|timed out|timing out|timeout|connection (?:reset|closed|aborted)|early eof|pack-objects died|recv failure|failed to connect|empty reply|unexpected disconnect|proxy|network is unreachable|the remote end hung up)/i.test(raw);
}

function errorText(e: unknown): string {
	if (e === null || e === undefined) return "";
	if (typeof e === "string") return e;
	const obj = e as { message?: unknown; git?: unknown; stderr?: unknown };
	return [obj.message, obj.git, obj.stderr].filter((v) => typeof v === "string").join(" \n ").trim();
}

function pushError(e: unknown, attempts: number): AppError {
	const raw = errorText(e) || String(e);
	if (isTransientPushError(e)) {
		return new AppError(
			"PUSH_NETWORK",
			`推送失败：网络连接被中断（已自动重试 ${attempts} 次）。提交已保存在本地，稍后点「推送到远端」重试即可。`,
			raw,
		);
	}
	return new AppError("PUSH_FAILED", `推送失败：${raw}`, raw);
}

export interface PushOptions {
	/** 失败后的额外重试次数，默认 3（合计最多 4 次尝试） */
	retries?: number;
	/** 可注入的等待函数，便于测试去掉真实延时 */
	delay?: (ms: number) => Promise<void>;
}

/** 推送到 origin；遇到瞬时网络抖动自动重试，其它错误直接抛出中文提示 */
export async function gitPush(root: string, options: PushOptions = {}): Promise<string> {
	const info = await gitInfo(root);
	if (!info.remote) throw new AppError("NO_REMOTE", "未配置 origin 远端，无法推送");
	const retries = Math.max(0, options.retries ?? 3);
	const delay = options.delay ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
	let lastError: unknown;
	let attempts = 0;
	for (let attempt = 0; attempt <= retries; attempt++) {
		attempts = attempt + 1;
		try {
			return (await git(root).push("origin", info.branch || undefined)).toString();
		} catch (e) {
			lastError = e;
			if (attempt === retries || !isTransientPushError(e)) break;
			await delay(1200 * (attempt + 1));
		}
	}
	throw pushError(lastError, attempts);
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

// ---------------------------------------------------------------------------
// 重新拉取：从 origin 取回已部署的版本，覆盖本地现有版本
// ---------------------------------------------------------------------------

export type PullMode = "reset" | "ff-only";

export interface PullPreview {
	isRepo: boolean;
	branch: string;
	remote: string;
	localHash: string;
	localMessage: string;
	remoteHash: string;
	remoteMessage: string;
	remoteDate: string;
	ahead: number;
	behind: number;
	/** 当前工作区的全部变更（含未跟踪） */
	changes: GitChange[];
	/** 未跟踪文件：reset 不会动它们，勾选清理才会删 */
	untracked: string[];
	/** `git clean -fd` 会删掉的文件（不含 .gitignore / exclude 排除项） */
	cleanable: string[];
}

export interface PullResult {
	mode: PullMode;
	from: string;
	to: string;
	/** 被覆盖掉的本地未提交改动数量 */
	discardedChanges: number;
	/** 被丢弃的本地提交数量 */
	discardedCommits: number;
	/** 保留下来的未跟踪文件数量 */
	untrackedKept: number;
	cleaned: string[];
}

function fetchError(e: unknown): AppError {
	const raw = e instanceof Error ? e.message : String(e);
	return new AppError("FETCH_FAILED", `连接远程仓库失败（网络 / 代理 / 权限）：${raw.slice(0, 260)}`, raw);
}

async function fetchOrigin(root: string): Promise<string> {
	const info = await gitInfo(root);
	if (!info.isRepo) throw new AppError("NOT_REPO", "当前文件夹不是 Git 仓库");
	if (!info.remote) throw new AppError("NO_REMOTE", "未配置 origin 远端，无法重新拉取");
	const g = git(root);
	try { await g.raw(["fetch", "origin", "--prune"]); }
	catch (e) { throw fetchError(e); }
	const ref = `origin/${info.branch || "master"}`;
	try { await g.revparse(["--verify", ref]); }
	catch { throw new AppError("NO_REMOTE_BRANCH", `远端没有找到 ${ref} 分支`); }
	return ref;
}

async function commitInfo(root: string, ref: string): Promise<{ hash: string; message: string; date: string }> {
	const g = git(root);
	try {
		const hash = (await g.revparse(["--short", ref])).trim();
		const out = (await g.raw(["log", "-1", "--pretty=%s%n%ci", ref])).trim().split("\n");
		return { hash, message: out[0] ?? "", date: out[1] ?? "" };
	} catch {
		return { hash: "", message: "", date: "" };
	}
}

/** 列出 clean -fd 会删的具体文件；非 dryRun 时执行清理并返回确实被删掉的文件 */
async function cleanList(root: string, dryRun: boolean): Promise<string[]> {
	const g = git(root);
	const before = [...(await g.status()).not_added];
	if (!dryRun) await g.raw(["clean", "-fd"]);
	return dryRun ? before : before.filter((p) => !fs.existsSync(resolveInside(root, p)));
}

/** 检查远程版本：会执行一次 git fetch，返回本地与远端的差异概览 */
export async function pullPreview(root: string): Promise<PullPreview> {
	const empty: PullPreview = {
		isRepo: false, branch: "", remote: "", localHash: "", localMessage: "",
		remoteHash: "", remoteMessage: "", remoteDate: "", ahead: 0, behind: 0,
		changes: [], untracked: [], cleanable: [],
	};
	const info = await gitInfo(root);
	if (!info.isRepo || !info.remote) return { ...empty, isRepo: info.isRepo, branch: info.branch, remote: info.remote };
	const ref = await fetchOrigin(root);
	const g = git(root);
	const [local, remote, status, statusInfo, cleanable] = await Promise.all([
		commitInfo(root, "HEAD"), commitInfo(root, ref), g.status(), gitStatus(root), cleanList(root, true),
	]);
	let ahead = 0;
	let behind = 0;
	try {
		const counts = (await g.raw(["rev-list", "--left-right", "--count", `HEAD...${ref}`])).trim().split(/\s+/);
		ahead = Number(counts[0] ?? 0) || 0;
		behind = Number(counts[1] ?? 0) || 0;
	} catch { /* 无提交的新仓库 */ }
	return {
		isRepo: true,
		branch: info.branch,
		remote: info.remote,
		localHash: local.hash, localMessage: local.message,
		remoteHash: remote.hash, remoteMessage: remote.message, remoteDate: remote.date,
		ahead, behind,
		changes: statusInfo.changes,
		untracked: [...status.not_added],
		cleanable,
	};
}

/**
 * 重新拉取并覆盖本地版本。
 * - reset：fetch 后 `reset --hard origin/<branch>`，丢弃本地提交与已跟踪文件改动，
 *   与「放弃修改」不同，这是显式要求的「覆盖到线上版本」，因此带完整二次确认。
 * - ff-only：只做快进合并，保留本地未提交改动，无法快进时报错不动文件。
 * 默认不执行 `clean -fd`；仅当 cleanUntracked 为真才清理未跟踪文件，
 * 且 git clean 不会触碰 .gitignore / .git/info/exclude 排除的文件。
 */
export async function gitPull(root: string, mode: PullMode, cleanUntracked = false): Promise<PullResult> {
	const ref = await fetchOrigin(root);
	const g = git(root);
	const before = await commitInfo(root, "HEAD");
	const after = await commitInfo(root, ref);
	const status = await g.status();
	const counts = (await g.raw(["rev-list", "--left-right", "--count", `HEAD...${ref}`])).trim().split(/\s+/);
	const ahead = Number(counts[0] ?? 0) || 0;
	const discardedChanges = status.modified.length + status.created.length + status.deleted.length
		+ status.renamed.length + status.conflicted.length;

	if (mode === "ff-only") {
		try { await g.raw(["merge", "--ff-only", ref]); }
		catch (e) {
			throw new AppError("MERGE_FAILED", `无法快进合并（本地有未提交改动或存在分叉）：${(e instanceof Error ? e.message : String(e)).slice(0, 260)}`);
		}
	} else {
		try { await g.raw(["reset", "--hard", ref]); }
		catch (e) {
			throw new AppError("RESET_FAILED", `覆盖失败（可能有未跟踪文件与远程版本冲突）：${(e instanceof Error ? e.message : String(e)).slice(0, 260)}`);
		}
	}
	const cleaned = cleanUntracked && mode === "reset" ? await cleanList(root, false) : [];
	const untrackedAfter = (await g.status()).not_added.length;
	return {
		mode,
		from: before.hash,
		to: after.hash,
		discardedChanges,
		discardedCommits: ahead,
		untrackedKept: untrackedAfter,
		cleaned,
	};
}
