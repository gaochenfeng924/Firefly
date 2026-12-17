import fs from "node:fs";
import path from "node:path";
import { simpleGit } from "simple-git";
import { afterAll, describe, expect, it } from "vitest";
import { gitCommit, gitDiscard, gitInfo, gitPull, gitPush, gitStageAll, gitStatus, isTransientPushError, pullPreview } from "../src/main/services/git";
import { cleanupAll, makeTemp } from "./helpers";

afterAll(cleanupAll);

/** Windows 上 git 的 core.autocrlf 会把检出内容转成 CRLF，断言时归一化 */
function readText(p: string): string {
	return fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
}

async function makeRepo(): Promise<string> {
	const root = makeTemp();
	const g = simpleGit(root);
	await g.init();
	await g.addConfig("user.name", "test");
	await g.addConfig("user.email", "test@example.com");
	fs.writeFileSync(path.join(root, "a.txt"), "original a\n");
	fs.writeFileSync(path.join(root, "b.txt"), "original b\n");
	fs.mkdirSync(path.join(root, "src"));
	fs.writeFileSync(path.join(root, "src", "c.txt"), "original c\n");
	await gitStageAll(root);
	await gitCommit(root, "chore: 初始提交");
	return root;
}

/** 制造一整套典型改动：修改 / 删除 / 已暂存新增 / 未跟踪新增 / 子目录修改 */
async function makeDirtyRepo(): Promise<string> {
	const root = await makeRepo();
	const g = simpleGit(root);
	fs.writeFileSync(path.join(root, "a.txt"), "changed a\n");
	fs.rmSync(path.join(root, "b.txt"));
	fs.writeFileSync(path.join(root, "src", "c.txt"), "changed c\n");
	fs.writeFileSync(path.join(root, "staged.txt"), "staged new\n");
	await g.add(["staged.txt"]);
	fs.writeFileSync(path.join(root, "untracked.txt"), "untracked new\n");
	return root;
}

describe("Git 服务", () => {
	it("在临时仓库中 status / stage / commit", async () => {
		const root = makeTemp();
		const g = simpleGit(root);
		await g.init();
		await g.addConfig("user.name", "test");
		await g.addConfig("user.email", "test@example.com");
		fs.writeFileSync(path.join(root, "a.txt"), "hello\n");
		const before = await gitStatus(root);
		expect(before.isRepo).toBe(true);
		expect(before.changes.some((c) => c.path === "a.txt")).toBe(true);
		await gitStageAll(root);
		const hash = await gitCommit(root, "chore: 测试提交");
		expect(hash).toMatch(/^[0-9a-f]+$/);
		const after = await gitStatus(root);
		expect(after.changes.length).toBe(0);
		const info = await gitInfo(root);
		expect(info.isRepo).toBe(true);
		expect(info.branch.length).toBeGreaterThan(0);
	});

	it("放弃全部改动：已跟踪文件还原、新增文件删除、工作区回到干净", async () => {
		const root = await makeDirtyRepo();
		const before = await gitStatus(root);
		expect(before.changes.length).toBe(5);

		const result = await gitDiscard(root, before.changes.map((c) => c.path));

		expect(result.restored.sort()).toEqual(["a.txt", "b.txt", "src/c.txt"]);
		expect(result.removed.sort()).toEqual(["staged.txt", "untracked.txt"]);
		expect(readText(path.join(root, "a.txt"))).toBe("original a\n");
		expect(readText(path.join(root, "b.txt"))).toBe("original b\n");
		expect(readText(path.join(root, "src", "c.txt"))).toBe("original c\n");
		expect(fs.existsSync(path.join(root, "staged.txt"))).toBe(false);
		expect(fs.existsSync(path.join(root, "untracked.txt"))).toBe(false);
		expect((await gitStatus(root)).changes.length).toBe(0);
	});

	it("逐文件放弃：只还原选中文件，其它改动保持不变", async () => {
		const root = await makeDirtyRepo();
		const result = await gitDiscard(root, ["a.txt"]);
		expect(result.restored).toEqual(["a.txt"]);
		expect(result.removed).toEqual([]);
		expect(readText(path.join(root, "a.txt"))).toBe("original a\n");
		expect(fs.existsSync(path.join(root, "b.txt"))).toBe(false);
		expect(fs.existsSync(path.join(root, "untracked.txt"))).toBe(true);
		expect((await gitStatus(root)).changes.map((c) => c.path)).toContain("staged.txt");
	});

	it("放弃未跟踪的新文件（例如误上传的图片）", async () => {
		const root = await makeRepo();
		fs.mkdirSync(path.join(root, "public", "uploads"), { recursive: true });
		fs.writeFileSync(path.join(root, "public", "uploads", "oops.png"), "fake png");
		const before = await gitStatus(root);
		expect(before.changes.some((c) => c.path === "public/uploads/oops.png")).toBe(true);
		const result = await gitDiscard(root, ["public/uploads/oops.png"]);
		expect(result.removed).toEqual(["public/uploads/oops.png"]);
		expect(fs.existsSync(path.join(root, "public", "uploads", "oops.png"))).toBe(false);
		expect((await gitStatus(root)).changes.length).toBe(0);
	});

	it("放弃重命名：来源文件恢复、新文件删除", async () => {
		const root = await makeRepo();
		await simpleGit(root).mv("a.txt", "renamed.txt");
		const before = await gitStatus(root);
		expect(before.changes.some((c) => c.path === "renamed.txt")).toBe(true);
		const result = await gitDiscard(root, before.changes.map((c) => c.path));
		expect(result.restored).toContain("a.txt");
		expect(result.removed).toContain("renamed.txt");
		expect(readText(path.join(root, "a.txt"))).toBe("original a\n");
		expect(fs.existsSync(path.join(root, "renamed.txt"))).toBe(false);
		expect((await gitStatus(root)).changes.length).toBe(0);
	});

	it("拒绝不在变更列表 / 越界的路径，不会删除仓库外文件", async () => {
		const root = await makeDirtyRepo();
		const outside = path.join(path.dirname(root), "outside-secret.txt");
		fs.writeFileSync(outside, "keep me");
		try {
			await expect(gitDiscard(root, [])).rejects.toThrow();
			await expect(gitDiscard(root, ["../outside-secret.txt"])).rejects.toThrow();
			await expect(gitDiscard(root, ["no-such-file.txt"])).rejects.toThrow();
			expect(readText(outside)).toBe("keep me");
			// 未被选中的改动原样保留
			expect(readText(path.join(root, "a.txt"))).toBe("changed a\n");
			expect(fs.existsSync(path.join(root, "untracked.txt"))).toBe(true);
		} finally {
			fs.rmSync(outside, { force: true });
		}
	});

	it("被 .gitignore 排除的文件不会被放弃全部改动误删", async () => {
		const root = await makeDirtyRepo();
		fs.writeFileSync(path.join(root, ".gitignore"), "private/\n");
		fs.mkdirSync(path.join(root, "private"));
		fs.writeFileSync(path.join(root, "private", "note.txt"), "private note");
		const before = await gitStatus(root);
		await gitDiscard(root, before.changes.map((c) => c.path));
		expect(readText(path.join(root, "private", "note.txt"))).toBe("private note");
	});
});

/** 本地仓库 + 本地裸仓库当 origin：远程多一个部署提交，本地多一个未推送提交 + 脏工作区 + 上传图片 */
async function makeRemoteRepo(): Promise<string> {
	const root = await makeRepo();
	const origin = makeTemp();
	await simpleGit(origin).init(true);
	const g = simpleGit(root);
	await g.addRemote("origin", origin);
	await gitPush(root);

	const other = makeTemp();
	await simpleGit().clone(origin, other);
	const og = simpleGit(other);
	await og.addConfig("user.name", "test");
	await og.addConfig("user.email", "test@example.com");
	fs.writeFileSync(path.join(other, "a.txt"), "remote version\n");
	await og.add(["a.txt"]);
	await og.commit("feat: 线上部署版本");
	await og.push("origin", (await og.revparse(["--abbrev-ref", "HEAD"])).trim());

	fs.writeFileSync(path.join(root, "b.txt"), "local commit\n");
	await g.add(["b.txt"]);
	await gitCommit(root, "chore: 本地未推送的提交");
	fs.writeFileSync(path.join(root, "a.txt"), "local dirty\n");
	fs.mkdirSync(path.join(root, "public", "uploads"), { recursive: true });
	fs.writeFileSync(path.join(root, "public", "uploads", "pic.png"), "fake png");
	return root;
}

describe("重新拉取线上版本", () => {
	it("预览能对比本地与远程版本，并列出未跟踪 / 可清理文件", async () => {
		const root = await makeRemoteRepo();
		const p = await pullPreview(root);
		expect(p.isRepo).toBe(true);
		expect(p.remoteHash).not.toBe("");
		expect(p.localHash).not.toBe(p.remoteHash);
		expect(p.remoteMessage).toBe("feat: 线上部署版本");
		expect(p.behind).toBe(1);
		expect(p.ahead).toBe(1);
		expect(p.changes.some((c) => c.path === "a.txt")).toBe(true);
		expect(p.untracked).toContain("public/uploads/pic.png");
		expect(p.cleanable).toContain("public/uploads/pic.png");
	}, 20000);

	it("reset 覆盖：丢弃本地提交与改动、回到远程版本，未跟踪图片默认保留", async () => {
		const root = await makeRemoteRepo();
		const r = await gitPull(root, "reset");
		expect(r.mode).toBe("reset");
		expect(r.discardedCommits).toBe(1);
		expect(r.discardedChanges).toBeGreaterThan(0);
		expect(r.cleaned).toEqual([]);
		expect(readText(path.join(root, "a.txt"))).toBe("remote version\n");
		expect(readText(path.join(root, "b.txt"))).toBe("original b\n");
		expect(fs.existsSync(path.join(root, "public", "uploads", "pic.png"))).toBe(true);
		const status = await gitStatus(root);
		expect(status.changes.map((c) => c.path)).toContain("public/uploads/pic.png");
		expect((await simpleGit(root).raw(["log", "-1", "--pretty=%s"])).trim()).toBe("feat: 线上部署版本");
	}, 20000);

	it("reset 覆盖 + 清理未跟踪：删除上传图片", async () => {
		const root = await makeRemoteRepo();
		const r = await gitPull(root, "reset", true);
		expect(r.cleaned).toContain("public/uploads/pic.png");
		expect(fs.existsSync(path.join(root, "public", "uploads", "pic.png"))).toBe(false);
		expect((await gitStatus(root)).changes.length).toBe(0);
	}, 20000);

	it("ff-only：本地有未提交改动时拒绝覆盖，文件保持原样", async () => {
		const root = await makeRemoteRepo();
		await expect(gitPull(root, "ff-only")).rejects.toThrow(/无法快进/);
		expect(readText(path.join(root, "a.txt"))).toBe("local dirty\n");
		expect(fs.existsSync(path.join(root, "public", "uploads", "pic.png"))).toBe(true);
	}, 20000);

	it("ff-only：干净且可快进时只更新到远程版本", async () => {
		const root = await makeRepo();
		const origin = makeTemp();
		await simpleGit(origin).init(true);
		await simpleGit(root).addRemote("origin", origin);
		await gitPush(root);
		const other = makeTemp();
		await simpleGit().clone(origin, other);
		const og = simpleGit(other);
		await og.addConfig("user.name", "test");
		await og.addConfig("user.email", "test@example.com");
		fs.writeFileSync(path.join(other, "a.txt"), "remote version\n");
		await og.add(["a.txt"]);
		await og.commit("feat: 线上部署版本");
		await og.push("origin", (await og.revparse(["--abbrev-ref", "HEAD"])).trim());

		const r = await gitPull(root, "ff-only");
		expect(r.mode).toBe("ff-only");
		expect(readText(path.join(root, "a.txt"))).toBe("remote version\n");
	}, 20000);
});

describe("推送重试与错误提示", () => {
	it("代理 502 / schannel / RPC failed 等识别为可重试的网络抖动", () => {
		const cases = [
			"RPC failed; curl 22 The requested URL returned error: 502",
			"fatal: schannel: server closed abruptly (missing close_notify)",
			"error: RPC failed; curl 56 OpenSSL SSL_read: Connection was reset",
			"fatal: unable to access 'https://github.com/x/y.git/': Could not resolve host: github.com",
			"fatal: the remote end hung up unexpectedly / early EOF",
			"fatal: unable to access ...: Failed to connect to 127.0.0.1 port 7890: Timed out",
		];
		for (const c of cases) expect(isTransientPushError(new Error(c)), c).toBe(true);
	});

	it("权限、认证与分叉错误不会被盲目重试", () => {
		const cases = [
			"remote: Permission to x/y.git denied to user",
			"fatal: Authentication failed for 'https://github.com/x/y.git/'",
			"error: failed to push some refs (non-fast-forward); hint: fetch first",
			"remote: Repository not found.",
		];
		for (const c of cases) expect(isTransientPushError(new Error(c)), c).toBe(false);
	});

	it("推送失败后能准确看到未推送提交数，重试成功后归零", async () => {
		const root = await makeRepo();
		const origin = makeTemp();
		await simpleGit(origin).init(true);
		await simpleGit(root).addRemote("origin", origin);
		await gitPush(root); // 先建立 origin/master 引用

		fs.writeFileSync(path.join(root, "extra.txt"), "extra\n");
		await gitStageAll(root);
		await gitCommit(root, "chore: 待推送提交");
		// 模拟 commit 成功但 push 被代理中断：本地干净但仍有未推送提交
		expect((await gitStatus(root)).changes.length).toBe(0);
		expect((await gitStatus(root)).ahead).toBe(1);

		const out = await gitPush(root);
		expect(typeof out).toBe("string");
		expect((await gitStatus(root)).ahead).toBe(0);
	}, 20000);

	it("非网络错误直接给出中文推送失败提示，不会长时间重试", async () => {
		const root = await makeRepo();
		await simpleGit(root).addRemote("origin", path.join(makeTemp(), "missing-bare.git"));
		const waits: number[] = [];
		await expect(gitPush(root, { retries: 3, delay: async (ms) => { waits.push(ms); } }))
			.rejects.toThrow(/推送失败/);
		expect(waits).toEqual([]);
	}, 20000);
});
