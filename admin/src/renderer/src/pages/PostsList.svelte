<script lang="ts">
	import { onMount } from "svelte";
	import { ipc, type PostMeta } from "../lib/ipc";
	import { notify, showError } from "../lib/stores.svelte";

	let { onEdit }: { onEdit: (slug: string | null) => void } = $props();
	let posts = $state<PostMeta[]>([]);
	let keyword = $state("");
	let filter = $state("all");
	let busy = $state(false);

	let filtered = $derived(
		posts.filter((p) => {
			if (filter === "published" && p.draft) return false;
			if (filter === "draft" && !p.draft) return false;
			if (keyword && !`${p.title} ${p.category} ${p.tags.join(" ")}`.toLowerCase().includes(keyword.toLowerCase())) return false;
			return true;
		}),
	);

	onMount(() => { void load(); });
	async function load() {
		try { posts = await ipc<PostMeta[]>((a) => a.posts.list()); }
		catch (e) { showError(e); }
	}
	async function remove(p: PostMeta) {
		if (!confirm(`确定删除文章「${p.title}」吗？此操作不可撤销。`)) return;
		busy = true;
		try {
			await ipc((a) => a.posts.delete(p.slug));
			notify("已删除文章", "success");
			await load();
		} catch (e) { showError(e); } finally { busy = false; }
	}
	async function importFile() {
		busy = true;
		try {
			const res = await ipc<PostMeta | null>((a) => a.posts.importFile());
			if (res) { notify(`已导入「${res.title}」`, "success"); await load(); }
		} catch (e) { showError(e); } finally { busy = false; }
	}
	async function exportOne(p: PostMeta) {
		try {
			const text = await ipc<string>((a) => a.posts.exportPost(p.slug));
			await navigator.clipboard.writeText(text);
			notify("文章 Markdown 已复制到剪贴板", "success");
		} catch (e) { showError(e); }
	}
</script>

<div class="page-head">
	<h2>文章管理</h2>
	<span class="desc">共 {posts.length} 篇</span>
	<div class="spacer"></div>
	<div class="btn-row">
		<button class="btn" onclick={importFile} disabled={busy}>导入 .md/.mdx</button>
		<button class="btn btn-primary" onclick={() => onEdit(null)}>＋ 新建文章</button>
	</div>
</div>

<div class="card">
	<div class="flex" style="margin-bottom: 12px;">
		<input class="input" style="max-width: 320px;" placeholder="搜索标题、分类、标签…" bind:value={keyword} />
		<select class="select" style="max-width: 160px;" bind:value={filter}>
			<option value="all">全部状态</option>
			<option value="published">已发布</option>
			<option value="draft">草稿</option>
		</select>
		<div class="spacer"></div>
		<button class="btn btn-sm" onclick={() => void load()}>刷新</button>
	</div>
	<div class="list-card">
		<table class="table">
			<thead><tr><th>标题</th><th>发布日期</th><th>分类 / 标签</th><th>状态</th><th style="width: 210px;">操作</th></tr></thead>
			<tbody>
				{#each filtered as p}
					<tr>
						<td>
							<div>{p.title}</div>
							<div class="muted small">{p.slug}</div>
						</td>
						<td class="muted small">{p.published || "—"}</td>
						<td>
							{#if p.category}<span class="tag">{p.category}</span>{/if}
							{#each p.tags.slice(0, 3) as t}<span class="tag">{t}</span>{/each}
						</td>
						<td><span class="tag" class:on={!p.draft}>{p.draft ? "草稿" : "已发布"}</span>{#if p.pinned}<span class="tag">置顶</span>{/if}</td>
						<td>
							<div class="actions">
								<button class="btn btn-sm" onclick={() => onEdit(p.slug)}>编辑</button>
								<button class="btn btn-sm" onclick={() => void exportOne(p)}>复制</button>
								<button class="btn btn-sm btn-danger" onclick={() => void remove(p)}>删除</button>
							</div>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
		{#if filtered.length === 0}<div class="empty">没有匹配的文章</div>{/if}
	</div>
</div>
