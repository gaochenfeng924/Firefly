import { simpleGit } from "simple-git";
import { AppError } from "./types";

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
