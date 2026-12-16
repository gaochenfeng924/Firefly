<script lang="ts">
	import { onMount } from "svelte";
	import { ipc, type ProjectInfo } from "../lib/ipc";
	import { notify, showError } from "../lib/stores.svelte";

	let { onProjectOpened }: { onProjectOpened: (p: ProjectInfo) => void } = $props();

	interface Recent { path: string; valid: boolean }
	interface EnvInfo { node: string; pnpm: string; nodeOk: boolean; pnpmOk: boolean; hasNodeModules: boolean }

	let recent = $state<Recent[]>([]);
	let env = $state<EnvInfo | null>(null);
	let busy = $state(false);

	onMount(() => {
		void (async () => {
			try {
				recent = await ipc<Recent[]>((a) => a.project.recent());
				env = await ipc<EnvInfo>((a) => a.process.checkEnv());
				const last = await ipc<string | null>((a) => a.project.last());
				if (last && recent.find((r) => r.path === last && r.valid)) {
					const info = await ipc<ProjectInfo>((a) => a.project.restore(last));
					onProjectOpened(info);
				}
			} catch (e) {
				showError(e);
			}
		})();
	});

	async function choose() {
		busy = true;
		try {
			const p = await ipc<string | null>((a) => a.project.select());
			if (!p) return;
			const info = await ipc<ProjectInfo>((a) => a.project.open(p));
			onProjectOpened(info);
		} catch (e) {
			showError(e);
		} finally {
			busy = false;
		}
	}

	async function openRecent(p: string) {
		try {
			const info = await ipc<ProjectInfo>((a) => a.project.open(p));
			onProjectOpened(info);
		} catch (e) {
			showError(e);
		}
	}

	async function forget(p: string) {
		await ipc((a) => a.project.forget(p));
		recent = await ipc<Recent[]>((a) => a.project.recent());
		notify("已从最近项目中移除");
	}
</script>

<div class="welcome">
	<div class="welcome-box">
		<h1>Firefly 管理助手</h1>
		<div class="sub">选择你的博客文件夹，图形化管理文章、动态、配置与发布，全程无需打开终端。</div>
		<div class="welcome-card">
			<button class="btn btn-primary big-btn" onclick={choose} disabled={busy}>
				{busy ? "正在校验…" : "📁 选择博客文件夹"}
			</button>

			{#if env}
				<div class="env-row">
					<span class="badge {env.nodeOk ? 'ok' : 'warn'}">Node {env.node || "未检测到"}{env.nodeOk ? "" : "（需 ≥ 22）"}</span>
					<span class="badge {env.pnpmOk ? 'ok' : 'warn'}">pnpm {env.pnpm || "未检测到"}</span>
				</div>
				{#if !env.nodeOk || !env.pnpmOk}
					<div class="muted small" style="margin-top: 10px; line-height: 1.7;">
						缺少运行环境时，软件内的「预览 / 构建 / 安装依赖」不可用。请安装 Node.js 22 及以上，并安装 pnpm 9.14.4（<code>npm i -g pnpm@9.14.4</code>）后重启本软件。
					</div>
				{/if}
			{/if}

			{#if recent.length}
				<hr />
				<h3>最近的项目</h3>
				{#each recent as item}
					<div class="recent-item" onclick={() => item.valid && openRecent(item.path)} role="button" tabindex="0">
						<span>{item.valid ? "📁" : "⚠"}</span>
						<div class="spacer" style="min-width: 0;">
							<div>{item.path.split(/[\\/]/).pop()}</div>
							<div class="p">{item.path}{item.valid ? "" : "（不可用）"}</div>
						</div>
						<button class="btn btn-sm btn-ghost" onclick={(e) => { e.stopPropagation(); void forget(item.path); }}>移除</button>
					</div>
				{/each}
			{/if}
		</div>
		<div class="muted small" style="margin-top: 14px; text-align: center;">
			需要包含 package.json、astro.config.mjs、src/config/siteConfig.ts 与 src/content/posts 的 Firefly 博客目录
		</div>
	</div>
</div>
