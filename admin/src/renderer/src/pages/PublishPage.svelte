<script lang="ts">
	import { onMount } from "svelte";
	import { ipc, type GitStatus } from "../lib/ipc";
	import { appState, notify, showError } from "../lib/stores.svelte";

	let { onOpenFiles }: { onOpenFiles: (slot: string | null) => void } = $props();

	interface EnvInfo { node: string; pnpm: string; nodeOk: boolean; pnpmOk: boolean; hasNodeModules: boolean }
	interface PreviewInfo { running: boolean; url: string | null; ready: boolean }
	interface PullPreview {
		isRepo: boolean; branch: string; remote: string;
		localHash: string; localMessage: string;
		remoteHash: string; remoteMessage: string; remoteDate: string;
		ahead: number; behind: number;
		changes: { path: string; status: string }[];
		untracked: string[]; cleanable: string[];
	}
	interface PullResult {
		mode: "reset" | "ff-only"; from: string; to: string;
		discardedChanges: number; discardedCommits: number; untrackedKept: number; cleaned: string[];
	}
	interface WebviewEl extends HTMLElement {
		src: string;
		reload(): void;
		loadURL(url: string): void;
		getURL(): string;
	}

	let env = $state<EnvInfo | null>(null);
	let git = $state<GitStatus | null>(null);
	let message = $state("chore: 更新博客内容");
	let proc = $state<Record<string, boolean>>({});
	let busy = $state(false);
	let selected = $state<string[]>([]);
	let pull = $state<PullPreview | null>(null);
	let pullMode = $state<"reset" | "ff-only">("reset");
	let cleanUntracked = $state(false);
	let pulling = $state(false);
	let pullCard: HTMLDivElement;

	let preview = $state<PreviewInfo>({ running: false, url: null, ready: false });
	let path = $state("/");
	let loadedPath = "/";
	let loadedUrl = $state<string | null>(null);
	let device = $state<"desktop" | "mobile">("desktop");
	let frameError = $state("");
	let previewHost: HTMLDivElement;
	let wv: WebviewEl | null = null;
	let pollTimer: ReturnType<typeof setInterval> | undefined;

	onMount(() => {
		path = appState.previewPath || "/";
		loadedPath = path;
		void refresh();
		pollTimer = setInterval(() => void poll(), 1500);
		return () => { if (pollTimer) clearInterval(pollTimer); };
	});

	async function refresh() {
		try {
			env = await ipc<EnvInfo>((a) => a.process.checkEnv());
			git = await ipc<GitStatus>((a) => a.git.status());
			proc = await ipc<Record<string, boolean>>((a) => a.process.status());
			// 丢弃已不再存在的勾选（例如改动已被其它方式处理）
			const alive = new Set(git.changes.map((c) => c.path));
			selected = selected.filter((p) => alive.has(p));
		} catch (e) { showError(e); }
		await poll();
	}

	/** 只拼本地预览地址，避免内嵌视图被带到外部站点 */
	function buildUrl(base: string, input: string): string | null {
		const raw = input.trim() || "/";
		if (/^https?:\/\//i.test(raw)) {
			try {
				const u = new URL(raw);
				if (u.hostname !== "127.0.0.1" && u.hostname !== "localhost") {
					notify("内嵌预览只能打开本地预览地址", "error");
					return null;
				}
				return `${base.replace(/\/$/, "")}${u.pathname}${u.search}${u.hash}`;
			} catch {
				notify("地址格式不正确", "error");
				return null;
			}
		}
		return `${base.replace(/\/$/, "")}/${raw.replace(/^\/+/, "")}`;
	}

	function ensureWebview(): WebviewEl {
		if (wv) return wv;
		const el = document.createElement("webview") as unknown as WebviewEl;
		el.style.width = "100%";
		el.style.height = "100%";
		el.style.display = "flex";
		el.addEventListener("new-window", (e) => {
			const url = (e as unknown as { url?: string }).url;
			if (url && /^https?:\/\//i.test(url)) void ipc((a) => a.shell.openExternal(url)).catch(() => {});
		});
		el.addEventListener("did-fail-load", (e) => {
			const detail = e as unknown as { errorCode?: number; errorDescription?: string; isMainFrame?: boolean };
			if (detail.isMainFrame !== false && detail.errorCode && detail.errorCode !== -3) {
				frameError = detail.errorDescription || "页面加载失败";
			}
		});
		el.addEventListener("did-finish-load", () => { frameError = ""; });
		previewHost.appendChild(el);
		wv = el;
		return el;
	}

	function loadPreview(target: string) {
		const el = ensureWebview();
		frameError = "";
		el.src = target;
		previewHost.style.display = "flex";
	}

	/** 轮询 dev 状态：自动接上真实端口、自动在就绪后加载、停止后隐藏 */
	async function poll() {
		try {
			const info = await ipc<PreviewInfo>((a) => a.process.previewInfo());
			preview = info;
			if (info.ready && info.url) {
				const target = buildUrl(info.url, loadedPath);
				if (target && target !== loadedUrl) {
					loadedUrl = target;
					loadPreview(target);
				}
			} else if (!info.running) {
				loadedUrl = null;
				if (previewHost) previewHost.style.display = "none";
			}
		} catch { /* 忽略轮询的瞬时错误 */ }
	}

	async function install() {
		try { await ipc((a) => a.process.install()); notify("已启动依赖安装，请查看日志", "success"); }
		catch (e) { showError(e); }
	}

	async function waitReady() {
		for (let i = 0; i < 40; i++) {
			await new Promise((r) => setTimeout(r, 750));
			await poll();
			if (preview.ready) { notify("预览已就绪，可以边改边看", "success"); return; }
			if (!preview.running && i > 3) { notify("预览进程已退出，请查看日志", "error"); return; }
		}
		notify("预览启动超时，请查看日志中的错误", "error");
	}

	async function devStart() {
		try {
			await ipc((a) => a.process.devStart());
			notify("正在启动预览服务，请稍候…", "info");
			await refresh();
			await waitReady();
		} catch (e) { showError(e); }
	}

	async function devStop() {
		try {
			await ipc((a) => a.process.devStop());
			loadedUrl = null;
			if (previewHost) previewHost.style.display = "none";
			notify("预览已停止", "success");
			await refresh();
		} catch (e) { showError(e); }
	}

	function go() {
		if (!preview.ready || !preview.url) { notify("请先启动预览并等待就绪", "error"); return; }
		const raw = path.trim() || "/";
		const target = buildUrl(preview.url, raw);
		if (!target) return;
		loadedPath = raw;
		loadedUrl = target;
		loadPreview(target);
	}

	function refreshFrame() {
		if (!wv || !loadedUrl) { notify("预览尚未就绪", "error"); return; }
		wv.reload();
	}

	async function openExternal() {
		const url = loadedUrl ?? (preview.url ? buildUrl(preview.url, path) : null);
		if (!url) { notify("请先启动预览", "error"); return; }
		try { await ipc((a) => a.shell.openExternal(url)); }
		catch (e) { showError(e); }
	}

	async function build() {
		try { await ipc((a) => a.process.build()); notify("已启动构建，请查看日志", "success"); }
		catch (e) { showError(e); }
	}

	async function commit(push: boolean) {
		busy = true;
		try {
			await ipc((a) => a.git.stageAll());
			await ipc((a) => a.git.commit(message));
			if (push) await ipc((a) => a.git.push());
			notify(push ? "已提交并推送，部署将由远端自动触发" : "已提交到本地仓库", "success");
			await refresh();
		} catch (e) {
			showError(e);
			// 提交已落到本地，推送失败时提示可以直接重试，不必重新提交
			if (push) notify("提交已保存在本地，可点「推送到远端」重试", "info");
		} finally { busy = false; }
	}

	/** 只推送：用于上一次推送被网络中断后重试，不要求工作区有改动 */
	async function pushOnly() {
		busy = true;
		try {
			await ipc((a) => a.git.push());
			notify("已推送到远端，部署将由远端自动触发", "success");
			await refresh();
		} catch (e) { showError(e); } finally { busy = false; }
	}

	function toggleAll(checked: boolean) {
		selected = checked ? (git?.changes.map((c) => c.path) ?? []) : [];
	}

	function toggleOne(p: string, checked: boolean) {
		selected = checked ? [...new Set([...selected, p])] : selected.filter((x) => x !== p);
	}

	/** 放弃未提交改动：二次确认列出全部受影响文件，确认后不可恢复 */
	async function discard(paths: string[]) {
		if (!paths.length) { notify("请先勾选要放弃的文件", "error"); return; }
		const detail = paths.map((p) => {
			const status = git?.changes.find((c) => c.path === p)?.status ?? "";
			return `  · ${p}${status ? `（${status}）` : ""}`;
		}).join("\n");
		const confirmed = confirm(
			`确定放弃以下 ${paths.length} 项修改吗？\n\n${detail}\n\n` +
			"已跟踪的文件会还原到上次提交的内容，新增/未跟踪的文件会被删除。\n" +
			"此操作不可恢复，也不会影响线上站点。",
		);
		if (!confirmed) return;
		busy = true;
		try {
			const r = await ipc<{ restored: string[]; removed: string[] }>((a) => a.git.discard(paths));
			selected = [];
			notify(`已放弃 ${r.restored.length + r.removed.length} 项修改（还原 ${r.restored.length}、删除 ${r.removed.length}）`, "success");
			await refresh();
		} catch (e) { showError(e); } finally { busy = false; }
	}

	/** 页头快捷入口：滚到重新拉取卡片并立即检查远程 */
	async function jumpToPull() {
		pullCard?.scrollIntoView({ behavior: "smooth", block: "start" });
		await checkPull();
	}

	/** 检查远程（会 fetch 一次），展示本地与线上部署版本的差异 */
	async function checkPull() {
		pulling = true;
		try { pull = await ipc<PullPreview>((a) => a.git.pullPreview()); }
		catch (e) { showError(e); }
		finally { pulling = false; }
	}

	/** 重新拉取并覆盖：二次确认列出会丢弃的改动与要清理的未跟踪文件 */
	async function doPull() {
		const p = pull;
		if (!p || !p.isRepo || !p.remote) { notify("请先点「检查远程版本」", "error"); return; }
		const mode = pullMode;
		const lines = [
			`远端：${p.remote}`,
			`本地 ${p.localHash} ${p.localMessage}`,
			`线上 ${p.remoteHash} ${p.remoteMessage}${p.remoteDate ? `（${p.remoteDate}）` : ""}`,
			"",
		];
		if (mode === "reset") {
			const dirty = p.changes.filter((c) => c.status !== "未跟踪").length;
			lines.push(`会丢弃：${p.ahead} 个本地未推送提交、${dirty} 处已跟踪文件改动。`);
			lines.push(`未跟踪文件默认保留（${p.untracked.length} 个）；.gitignore / exclude 排除的文件永远不会被清理。`);
			if (cleanUntracked && p.cleanable.length) {
				lines.push("", `将额外清理以下 ${p.cleanable.length} 个未跟踪文件：`);
				for (const f of p.cleanable.slice(0, 30)) lines.push(`  · ${f}`);
				if (p.cleanable.length > 30) lines.push(`  · …还有 ${p.cleanable.length - 30} 个`);
			}
			lines.push("", "确认后本地文件内容与线上版本完全一致，不可在软件内撤销。");
		} else {
			lines.push("仅快进合并：保留本地未提交改动；若本地有改动或分支分叉，会自动停止且不改动文件。");
		}
		if (!confirm(`确定重新拉取并覆盖到线上版本吗？\n\n${lines.join("\n")}`)) return;
		pulling = true;
		try {
			const r = await ipc<PullResult>((a) => a.git.pull(mode, mode === "reset" && cleanUntracked));
			let text = `已拉取到 ${r.to}`;
			if (r.mode === "reset") {
				text += `（丢弃 ${r.discardedChanges} 处改动 / ${r.discardedCommits} 个本地提交，保留 ${r.untrackedKept} 个未跟踪文件）`;
			}
			if (r.cleaned.length) text += `，清理 ${r.cleaned.length} 个未跟踪文件`;
			notify(text, "success");
			selected = [];
			await refresh();
			await checkPull();
		} catch (e) { showError(e); } finally { pulling = false; }
	}
</script>

<div class="page-head">
	<h2>预览与发布</h2><span class="desc">先在下方预览改动，再决定是否提交推送</span>
	<div class="spacer"></div>
	<button class="btn btn-sm" onclick={() => void jumpToPull()} disabled={pulling}>⟳ 重新拉取线上版本</button>
	<button class="btn btn-sm" onclick={() => void refresh()}>刷新状态</button>
</div>

{#if env}
	<div class="card">
		<h3>运行环境</h3>
		<div class="btn-row">
			<span class="badge {env.nodeOk ? 'ok' : 'warn'}">Node {env.node || "未检测到"}</span>
			<span class="badge {env.pnpmOk ? 'ok' : 'warn'}">pnpm {env.pnpm || "未检测到"}</span>
			<span class="badge {env.hasNodeModules ? 'ok' : 'warn'}">{env.hasNodeModules ? "依赖已安装" : "依赖未安装"}</span>
		</div>
		{#if !env.nodeOk || !env.pnpmOk}
			<div class="muted small" style="margin-top: 10px;">需要 Node.js ≥ 22 与 pnpm 9.14.4 才能运行博客命令，请先安装后重启软件。</div>
		{/if}
		<div class="btn-row" style="margin-top: 12px;">
			<button class="btn" onclick={() => void install()} disabled={proc.install || !env.pnpmOk}>安装依赖</button>
			<button class="btn" onclick={() => void devStart()} disabled={proc.dev || !env.hasNodeModules || !env.pnpmOk}>启动预览</button>
			<button class="btn" onclick={() => void devStop()} disabled={!proc.dev}>停止预览</button>
			<button class="btn" onclick={() => void build()} disabled={proc.build || !env.hasNodeModules || !env.pnpmOk}>运行构建</button>
		</div>
		<div class="muted small" style="margin-top: 8px;">
			预览状态：{proc.dev ? (preview.ready ? "已就绪" : "启动中") : "未运行"} · 构建状态：{proc.build ? "运行中" : "未运行"} · 子进程输出见底部日志面板
		</div>
	</div>
{/if}

<div class="card">
	<div class="flex" style="margin-bottom: 12px;">
		<h3 style="margin: 0;">页面预览</h3>
		<div class="spacer"></div>
		<span class="badge {preview.ready ? 'ok' : 'warn'}">{preview.ready ? "已就绪" : "未就绪"}</span>
	</div>
	<div class="preview-toolbar btn-row">
		<button class="btn btn-sm" onclick={() => void devStart()} disabled={preview.running || !env?.hasNodeModules}>启动</button>
		<button class="btn btn-sm" onclick={() => void devStop()} disabled={!preview.running}>停止</button>
		<button class="btn btn-sm" onclick={refreshFrame}>刷新</button>
		<input class="input" bind:value={path} onkeydown={(e) => e.key === "Enter" && go()} placeholder="/ 或 /posts/文章名/" aria-label="预览路径" />
		<button class="btn btn-sm btn-primary" onclick={go}>前往</button>
		<button class="btn btn-sm" onclick={() => (device = device === "desktop" ? "mobile" : "desktop")}>
			{device === "desktop" ? "手机宽度" : "桌面宽度"}
		</button>
		<button class="btn btn-sm" onclick={() => void openExternal()}>在浏览器打开</button>
	</div>
	<div class="preview-meta muted small">
		{#if preview.url}
			预览服务：{preview.url} · 当前：{loadedUrl ?? "—"} · 自动探测真实端口，端口被占用也能用
		{:else}
			预览服务未启动。点击「启动」后会运行 pnpm dev，就绪后自动在此显示页面；保存内容后点「刷新」即可看到改动。
		{/if}
		{#if frameError}<span style="color: var(--danger);"> · 加载提示：{frameError}</span>{/if}
	</div>
	<div class="preview-stage" class:mobile={device === "mobile"}>
		<div class="preview-host" bind:this={previewHost} style="display: none;"></div>
		{#if !preview.ready}
			<div class="preview-placeholder">
				<div style="font-size: 28px; margin-bottom: 10px;">◫</div>
				<div>{preview.running ? "预览服务启动中，请稍候…" : "尚未启动预览服务"}</div>
				<div class="muted small" style="margin-top: 8px;">启动后改动会实时反映在这里，不会影响线上站点</div>
			</div>
		{/if}
	</div>
	<div class="btn-row" style="margin-top: 12px;">
		<button class="btn btn-primary" onclick={() => onOpenFiles("desktop")}>🖼 管理主页图片</button>
		<button class="btn" onclick={() => onOpenFiles("mobile")}>管理手机壁纸</button>
		<button class="btn" onclick={() => onOpenFiles(null)}>管理全部图片</button>
		<span class="muted small" style="margin-left: 6px;">点开是文件夹式页表，往里拖图片就能新增</span>
	</div>
	<div class="muted small" style="margin-top: 10px; line-height: 1.7;">
		提示：预览读取的是磁盘上的文件，未保存的编辑不会显示；文章编辑器里可用「保存并预览」直接跳到对应文章页。草稿文章若被主题过滤，预览可能显示 404。
	</div>
</div>

{#if git}
	<div class="card">
		<h3>Git 变更</h3>
		{#if !git.isRepo}
			<div class="empty">当前博客文件夹不是 Git 仓库，请先在仓库中配置 Git 与远端。</div>
		{:else}
			<div class="flex small muted" style="margin-bottom: 10px;">
				<span>分支：{git.branch}</span><span>远端：{git.remote || "未配置 origin"}</span>
				<span>领先 {git.ahead} / 落后 {git.behind}</span>
			</div>
			<div class="list-card">
				<table class="table">
					<thead><tr>
						<th style="width: 38px;">
							<input type="checkbox" aria-label="全选变更" checked={git.changes.length > 0 && selected.length === git.changes.length}
								onchange={(e) => toggleAll(e.currentTarget.checked)} />
						</th>
						<th>文件</th><th style="width: 100px;">状态</th>
					</tr></thead>
					<tbody>
						{#each git.changes as c}
							<tr>
								<td>
									<input type="checkbox" aria-label={"选择 " + c.path} checked={selected.includes(c.path)}
										onchange={(e) => toggleOne(c.path, e.currentTarget.checked)} />
								</td>
								<td class="small">{c.path}</td><td><span class="tag">{c.status}</span></td>
							</tr>
						{/each}
					</tbody>
				</table>
				{#if !git.changes.length}<div class="empty">工作区干净，没有待提交的变更</div>{/if}
			</div>
			<div class="field" style="margin-top: 14px; max-width: 520px;">
				<label for="commit-msg">提交信息</label>
				<input id="commit-msg" class="input" bind:value={message} />
			</div>
			{#if git.ahead > 0}
				<div class="push-hint">
					有 <strong>{git.ahead}</strong> 个本地提交还没推送到远端{git.changes.length ? "" : "（工作区已干净）"}。
					直接点「推送到远端」即可重试，不需要重新提交；网络波动会自动重试几次。
				</div>
			{/if}
			<div class="btn-row">
				<button class="btn" onclick={() => void commit(false)} disabled={busy || !git.changes.length}>提交</button>
				<button class="btn btn-primary" onclick={() => void commit(true)} disabled={busy || !git.changes.length}>
					{busy ? "处理中…" : "提交并推送"}
				</button>
				<button class="btn" onclick={() => void pushOnly()} disabled={busy || !git.remote}>
					⇧ 推送到远端{git.ahead ? `（${git.ahead}）` : ""}
				</button>
				<div class="spacer"></div>
				<button class="btn btn-danger" onclick={() => void discard(selected)} disabled={busy || !selected.length}>
					放弃选中修改{selected.length ? `（${selected.length}）` : ""}
				</button>
				<button class="btn btn-danger" onclick={() => void discard(git?.changes.map((c) => c.path) ?? [])}
					disabled={busy || !git.changes.length}>放弃全部修改</button>
			</div>
			<div class="muted small" style="margin-top: 10px; line-height: 1.7;">
				「放弃修改」会把勾选的文件还原到上次提交的状态：已跟踪文件恢复原内容，误上传的新文件会被删除。操作前会列出文件并二次确认，<strong>确认后不可恢复</strong>；不会触碰 .gitignore 排除的文件，也不会影响线上站点。
			</div>
		{/if}
	</div>
{/if}

<div class="card" id="pull-card" bind:this={pullCard}>
	<h3>重新拉取线上版本</h3>
	<div class="muted small" style="line-height: 1.7;">
		从 origin 拉取仓库里<strong>已部署上线的版本</strong>，覆盖本地现有版本。适合「本地改乱了 / 想与线上保持一致」；需要联网访问远程仓库，不会改动线上站点本身。
	</div>
	<div class="btn-row" style="margin-top: 10px;">
		<button class="btn" onclick={() => void checkPull()} disabled={pulling}>{pulling ? "处理中…" : "检查远程版本"}</button>
		<button class="btn btn-primary" onclick={() => void doPull()} disabled={pulling || !pull?.isRepo || !pull.remote}>重新拉取并覆盖</button>
		{#if pull?.isRepo}
			<span class="muted small">分支 {pull.branch} · 领先 {pull.ahead} / 落后 {pull.behind}</span>
		{/if}
	</div>
	{#if pull}
		{#if !pull.isRepo}
			<div class="empty">当前文件夹不是 Git 仓库</div>
		{:else if !pull.remote}
			<div class="empty">未配置 origin 远端，无法重新拉取</div>
		{:else}
			<div class="pull-compare">
				<div class="pull-box">
					<div class="muted small">本地当前</div>
					<strong>{pull.localHash || "无提交"}</strong>
					<div class="small">{pull.localMessage || "—"}</div>
				</div>
				<div class="pull-arrow">→</div>
				<div class="pull-box primary">
					<div class="muted small">线上（origin/{pull.branch}）</div>
					<strong>{pull.remoteHash}</strong>
					<div class="small">{pull.remoteMessage || "—"}</div>
					<div class="muted small">{pull.remoteDate}</div>
				</div>
			</div>
			<div class="field" style="margin-top: 14px; max-width: 520px;">
				<label for="pull-mode">拉取方式</label>
				<select id="pull-mode" class="select" bind:value={pullMode}>
					<option value="reset">与线上完全一致（覆盖本地改动与未推送提交）</option>
					<option value="ff-only">仅快进合并（保留本地未提交改动）</option>
				</select>
			</div>
			<label class="pull-check">
				<input type="checkbox" bind:checked={cleanUntracked} disabled={pullMode !== "reset"} />
				同时清理未跟踪文件（{pull.cleanable.length} 个，含已上传但未提交的图片）
			</label>
			<div class="muted small" style="margin-top: 10px; line-height: 1.7;">
				默认只覆盖 Git 已跟踪的文件，上传但未提交的图片会保留；勾选清理后才会一并删除。清理不会触碰 .gitignore 或 .git/info/exclude 排除的文件。拉取后下方 Git 变更与内嵌预览会自动刷新。
			</div>
		{/if}
	{/if}
</div>

<div class="card">
	<h3>说明</h3>
	<div class="muted small" style="line-height: 1.8;">
		预览只在本机运行 pnpm dev，不改动任何线上文件；确认效果后再提交并推送，部署由仓库已配置的 Cloudflare / GitHub Actions 自动触发。<br />
		当前项目：{appState.project?.root ?? "—"}
	</div>
</div>
