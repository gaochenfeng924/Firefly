import fs from "node:fs";
import path from "node:path";
import { simpleGit } from "simple-git";
import { afterAll, describe, expect, it } from "vitest";
import { gitCommit, gitInfo, gitStageAll, gitStatus } from "../src/main/services/git";
import { cleanupAll, makeTemp } from "./helpers";

afterAll(cleanupAll);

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
});
