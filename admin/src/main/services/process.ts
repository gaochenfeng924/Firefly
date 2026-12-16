import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import kill from "tree-kill";
import { AppError } from "./types";

export interface LogLine {
	stream: "stdout" | "stderr" | "system";
	text: string;
}

export interface EnvInfo {
	node: string;
	pnpm: string;
	nodeOk: boolean;
	pnpmOk: boolean;
	hasNodeModules: boolean;
}

interface Running {
	pid: number;
	proc: ChildProcess;
	kind: string;
}

const running = new Map<string, Running>();

/** dev server 实际监听地址（端口可能被占用而递增，不能写死 4321） */
let devUrl: string | null = null;

export interface PreviewInfo {
	running: boolean;
	url: string | null;
	ready: boolean;
}

/** 从 Astro dev 输出里提取本地地址，统一成 127.0.0.1 以便 webview 加载与 HTTP 探测 */
export function extractDevUrl(text: string): string | null {
	const m = text.match(/https?:\/\/(?:localhost|127\.0\.0\.1):(\d+)\/?/i);
	if (!m) return null;
	return `http://127.0.0.1:${m[1]}`;
}

/** 轻量 HTTP 探测：确认端口确实在响应，而不是进程刚拉起还没监听 */
function probe(url: string): Promise<boolean> {
	return new Promise((resolve) => {
		const req = http.get(url, (res) => {
			res.resume();
			resolve((res.statusCode ?? 500) < 500);
		});
		req.setTimeout(1500, () => { req.destroy(); resolve(false); });
		req.on("error", () => resolve(false));
	});
}

export async function previewInfo(): Promise<PreviewInfo> {
	const runningDev = running.has("dev");
	const url = devUrl;
	const ready = runningDev && url ? await probe(url) : false;
	return { running: runningDev, url, ready };
}

function commandVersion(cmd: string, args: string[]): string {
	try {
		return execFileSync(cmd, args, { encoding: "utf8", timeout: 15000, windowsHide: true }).trim();
	} catch {
		return "";
	}
}

export function checkEnv(root: string): EnvInfo {
	const node = commandVersion(process.platform === "win32" ? "node.exe" : "node", ["-v"]);
	let pnpm = "";
	if (process.platform === "win32") {
		pnpm = commandVersion("pnpm.cmd", ["-v"]);
		if (!pnpm) pnpm = commandVersion("cmd.exe", ["/c", "npx.cmd --yes pnpm -v"]);
	} else {
		pnpm = commandVersion("pnpm", ["-v"]);
	}
	const major = Number(node.replace(/^v/, "").split(".")[0]);
	return {
		node,
		pnpm,
		nodeOk: major >= 22,
		pnpmOk: !!pnpm,
		hasNodeModules: fs.existsSync(path.join(root, "node_modules")),
	};
}

/** 解析 pnpm 可执行文件：优先 pnpm.cmd，回退 npx.cmd --yes pnpm */
function pnpmCommand(): { cmd: string; prefix: string[] } {
	if (process.platform === "win32") {
		try {
			const where = execFileSync("cmd.exe", ["/c", "where pnpm"], { encoding: "utf8", timeout: 15000, windowsHide: true });
			const line = where.split(/\r?\n/).find((l) => /pnpm\.cmd$/i.test(l.trim()));
			if (line) return { cmd: line.trim(), prefix: [] };
		} catch {
			/* 继续回退 */
		}
		return { cmd: "npx.cmd", prefix: ["--yes", "pnpm"] };
	}
	return { cmd: "pnpm", prefix: [] };
}

interface StartHooks {
	onOutput?: (text: string) => void;
	onExit?: () => void;
}

function start(
	root: string,
	kind: string,
	args: string[],
	onLog: (line: LogLine) => void,
	hooks: StartHooks = {},
): { runId: string; pid: number } {
	if (running.has(kind)) throw new AppError("ALREADY_RUNNING", `${kind} 已在运行中`);
	const { cmd, prefix } = pnpmCommand();
	// Node 20.12+/22 在 Windows 上禁止以 shell:false 直接 spawn .cmd/.bat，否则抛 EINVAL
	const needsShell = process.platform === "win32" && /\.(cmd|bat)$/i.test(cmd);
	const proc = spawn(cmd, [...prefix, ...args], {
		cwd: root,
		shell: needsShell,
		windowsHide: true,
		env: { ...process.env, FORCE_COLOR: "0" },
	});
	const runId = `${kind}-${Date.now()}`;
	running.set(kind, { pid: proc.pid ?? 0, proc, kind });
	onLog({ stream: "system", text: `> ${cmd} ${[...prefix, ...args].join(" ")} (cwd: ${root})\n` });
	const onData = (d: Buffer) => {
		const text = d.toString("utf8");
		hooks.onOutput?.(text);
		onLog({ stream: "stdout", text });
	};
	proc.stdout?.on("data", onData);
	proc.stderr?.on("data", (d: Buffer) => {
		const text = d.toString("utf8");
		hooks.onOutput?.(text);
		onLog({ stream: "stderr", text });
	});
	proc.on("exit", (code) => {
		running.delete(kind);
		hooks.onExit?.();
		onLog({ stream: "system", text: `\n[进程退出] ${kind} 退出码 ${code ?? 0}\n` });
	});
	proc.on("error", (e) => {
		running.delete(kind);
		hooks.onExit?.();
		onLog({ stream: "stderr", text: `[启动失败] ${e.message}\n` });
	});
	return { runId, pid: proc.pid ?? 0 };
}

export async function runOnce(
	root: string,
	kind: string,
	args: string[],
	onLog: (line: LogLine) => void,
): Promise<number> {
	return new Promise((resolve) => {
		const { proc } = (() => {
			const r = start(root, kind, args, onLog);
			return { proc: running.get(kind)?.proc };
		})();
		if (!proc) return resolve(-1);
		proc.on("exit", (code) => resolve(code ?? 0));
		proc.on("error", () => resolve(-1));
	});
}

export function devStart(root: string, onLog: (line: LogLine) => void) {
	devUrl = null;
	return start(root, "dev", ["dev", "--host", "127.0.0.1"], onLog, {
		onOutput: (text) => {
			const url = extractDevUrl(text);
			if (url) devUrl = url;
		},
		onExit: () => { devUrl = null; },
	});
}

export function buildStart(root: string, onLog: (line: LogLine) => void) {
	return start(root, "build", ["build"], onLog);
}

export function installStart(root: string, onLog: (line: LogLine) => void) {
	return start(root, "install", ["install"], onLog);
}

export function stop(kind: string): boolean {
	const r = running.get(kind);
	if (!r) return false;
	if (kind === "dev") devUrl = null;
	try {
		kill(r.pid, "SIGTERM", () => {});
	} catch {
		try { r.proc.kill(); } catch { /* 忽略 */ }
	}
	running.delete(kind);
	return true;
}

export function status(): Record<string, boolean> {
	return { dev: running.has("dev"), build: running.has("build"), install: running.has("install") };
}

export function stopAll(): void {
	for (const kind of [...running.keys()]) stop(kind);
}
