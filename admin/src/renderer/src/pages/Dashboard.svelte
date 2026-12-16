<script lang="ts">
	import { onMount } from "svelte";
	import { ipc, type PostMeta } from "../lib/ipc";
	import { showError } from "../lib/stores.svelte";

	let {
		onNewPost,
		onNewDynamic,
		onNavigate,
	}: { onNewPost: () => void; onNewDynamic: () => void; onNavigate: (p: string) => void } = $props();

	interface Stats {
		totalPosts: number; publishedPosts: number; draftPosts: number;
		totalDynamics: number; totalSpecs: number; totalTags: number;
		totalCategories: number; recentPosts: PostMeta[];
	}
	let stats = $state<Stats | null>(null);

	onMount(() => { void load(); });
	async function load() {
		try { stats = await ipc<Stats>((a) => a.dashboard.stats()); }
		catch (e) { showError(e); }
	}
</script>

<div class="page-head">
	<h2>仪表盘</h2>
	<div class="spacer"></div>
	<button class="btn btn-sm" onclick={() => void load()}>刷新</button>
</div>

{#if stats}
	<div class="stat-grid">
		<div class="stat-card"><div class="label">文章总数</div><div class="num">{stats.totalPosts}</div></div>
		<div class="stat-card"><div class="label">已发布 / 草稿</div><div class="num">{stats.publishedPosts} / {stats.draftPosts}</div></div>
		<div class="stat-card"><div class="label">动态</div><div class="num">{stats.totalDynamics}</div></div>
		<div class="stat-card"><div class="label">单页</div><div class="num">{stats.totalSpecs}</div></div>
		<div class="stat-card"><div class="label">标签 / 分类</div><div class="num">{stats.totalTags} / {stats.totalCategories}</div></div>
	</div>

	<div class="card" style="margin-top: 16px;">
		<h3>快捷操作</h3>
		<div class="btn-row">
			<button class="btn btn-primary" onclick={onNewPost}>新建文章</button>
			<button class="btn" onclick={onNewDynamic}>新建动态</button>
			<button class="btn" onclick={() => onNavigate("media")}>媒体库</button>
			<button class="btn" onclick={() => onNavigate("publish")}>预览与发布</button>
		</div>
	</div>

	<div class="card">
		<h3>最近文章</h3>
		{#if stats.recentPosts.length === 0}
			<div class="empty">还没有文章</div>
		{:else}
			<table class="table">
				<thead><tr><th>标题</th><th>发布日期</th><th>分类</th><th>状态</th></tr></thead>
				<tbody>
					{#each stats.recentPosts as p}
						<tr>
							<td>{p.title}</td>
							<td class="muted">{p.published || "—"}</td>
							<td class="muted">{p.category || "—"}</td>
							<td><span class="tag" class:on={!p.draft}>{p.draft ? "草稿" : "已发布"}</span></td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</div>
{:else}
	<div class="loading">正在加载统计…</div>
{/if}
