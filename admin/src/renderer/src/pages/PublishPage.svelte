<script lang="ts">
	import { onMount } from "svelte";
	import { ipc, type GitStatus } from "../lib/ipc";
	import { appState, notify, showError } from "../lib/stores.svelte";

	interface EnvInfo { node: string; pnpm: string; nodeOk: boolean; pnpmOk: boolean; hasNodeModules: boolean }
	let env = $state<EnvInfo | null>(null);
	let git = $state<GitStatus | null>(null);
	let message = $state("chore: 更新博客内容");
	let proc = $state<Record<string, boolean>>({});
	let busy = $state(false);

	onMount(() => { void refresh(); });
	async function refresh() {
		try {
			env = await ipc<EnvInfo>((a) => a.process.checkEnv());
			git = await ipc<GitStatus>((a) => a.git.status());
			proc = await ipc<Record<string, boolean>>((a) => a.process.status());
		} catch (e) { showError(e); }
	}
	async function install() {
		try { await ipc((a) => a.process.install()); notify("已启动依赖安装，请查看日志", "success"); }
		catch (e) { showError(e); }
	}
	async function devStart() {
		try { await ipc((a) => a.process.devStart()); notify("预览已启动，请查看日志中的地址", "success"); await refresh(); }
		catch (e) { showError(e); }
	}
	async function devStop() {
		try { await ipc((a) => a.process.devStop()); notify("预览已停止", "success"); await refresh(); }
		catch (e) { showError(e); }
	}
	async function openPreview() {
		try { await ipc((a) => a.shell.openExternal("http://127.0.0.1:4321/")); }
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
		} catch (e) { showError(e); } finally { busy = false; }
	}
</script>

<div class="page-head">
	<h2>预览与发布</h2><span class="desc">启动预览、构建校验、提交并推送</span>
	<div class="spacer"></div><button class="btn btn-sm" onclick={() => void refresh()}>刷新状态</button>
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
			<button class="btn" onclick={() => void openPreview()}>在浏览器打开</button>
			<button class="btn" onclick={() => void build()} disabled={proc.build || !env.hasNodeModules || !env.pnpmOk}>运行构建</button>
		</div>
		<div class="muted small" style="margin-top: 8px;">
			预览状态：{proc.dev ? "运行中" : "未运行"} · 构建状态：{proc.build ? "运行中" : "未运行"} · 子进程输出见底部日志面板
		</div>
	</div>
{/if}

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
					<thead><tr><th>文件</th><th style="width: 100px;">状态</th></tr></thead>
					<tbody>
						{#each git.changes as c}
							<tr><td class="small">{c.path}</td><td><span class="tag">{c.status}</span></td></tr>
						{/each}
					</tbody>
				</table>
				{#if !git.changes.length}<div class="empty">工作区干净，没有待提交的变更</div>{/if}
			</div>
			<div class="field" style="margin-top: 14px; max-width: 520px;">
				<label for="commit-msg">提交信息</label>
				<input id="commit-msg" class="input" bind:value={message} />
			</div>
			<div class="btn-row">
				<button class="btn" onclick={() => void commit(false)} disabled={busy || !git.changes.length}>提交</button>
				<button class="btn btn-primary" onclick={() => void commit(true)} disabled={busy || !git.changes.length}>
					{busy ? "处理中…" : "提交并推送"}
				</button>
			</div>
		{/if}
	</div>
{/if}

<div class="card">
	<h3>说明</h3>
	<div class="muted small" style="line-height: 1.8;">
		提交并推送后，站点部署由仓库已配置的 Cloudflare / GitHub Actions 自动触发；本软件不改动任何线上部署配置。<br />
		当前项目：{appState.project?.root ?? "—"}
	</div>
</div>
