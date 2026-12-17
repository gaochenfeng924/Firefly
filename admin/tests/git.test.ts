import fs from "node:fs";
import path from "node:path";
import { simpleGit } from "simple-git";
import { afterAll, describe, expect, it } from "vitest";
import { gitCommit, gitDiscard, gitInfo, gitStageAll, gitStatus } from "../src/main/services/git";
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
