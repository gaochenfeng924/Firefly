<script lang="ts">
	import { onMount } from "svelte";
	import { ipc, type MediaItem } from "../lib/ipc";
	import { appState, notify, showError } from "../lib/stores.svelte";

	let items = $state<MediaItem[]>([]);
	let busy = $state(false);

	onMount(() => { void load(); });
	async function load() {
		try { items = await ipc<MediaItem[]>((a) => a.media.list()); }
		catch (e) { showError(e); }
	}
	function srcOf(name: string): string {
		const root = (appState.project?.root ?? "").replace(/\\/g, "/");
		return encodeURI(`file:///${root}/public/uploads/${name}`);
	}
	async function upload() {
		busy = true;
		try {
			const r = await ipc<MediaItem | null>((a) => a.media.upload());
			if (r) { notify("上传成功", "success"); await load(); }
		} catch (e) { showError(e); } finally { busy = false; }
	}
	async function copy(item: MediaItem) {
		try { await navigator.clipboard.writeText(`![图片](${item.url})`); notify("Markdown 路径已复制", "success"); }
		catch (e) { showError(e); }
	}
	async function remove(item: MediaItem) {
		try {
			const refs = await ipc<string[]>((a) => a.media.references(item.fileName));
			const msg = refs.length
				? `图片被以下文件引用：\n${refs.join("\n")}\n\n仍要删除吗？`
				: `确定删除 ${item.fileName} 吗？`;
			if (!confirm(msg)) return;
			await ipc((a) => a.media.delete(item.fileName));
			notify("已删除", "success");
			await load();
		} catch (e) { showError(e); }
	}
	async function rename(item: MediaItem) {
		const next = prompt("输入新文件名（含扩展名）", item.fileName);
		if (!next || next === item.fileName) return;
		try { await ipc((a) => a.media.rename(item.fileName, next)); notify("已重命名", "success"); await load(); }
		catch (e) { showError(e); }
	}
</script>

<div class="page-head">
	<h2>媒体库</h2><span class="desc">public/uploads/ · 共 {items.length} 张</span>
	<div class="spacer"></div>
	<button class="btn btn-sm" onclick={() => void load()}>刷新</button>
	<button class="btn btn-primary" onclick={() => void upload()} disabled={busy}>＋ 上传图片</button>
</div>
<div class="card">
	{#if !items.length}
		<div class="empty">还没有图片，点击右上角上传（png/jpg/gif/webp/avif，≤10MB）</div>
	{:else}
		<div class="media-grid">
			{#each items as item}
				<div class="media-card">
					<img src={srcOf(item.fileName)} alt={item.fileName} />
					<div class="meta">
						<div class="name" title={item.fileName}>{item.fileName}</div>
						<div>{(item.size / 1024).toFixed(0)} KB</div>
					</div>
					<div class="ops">
						<button class="btn btn-sm" onclick={() => void copy(item)}>复制</button>
						<button class="btn btn-sm" onclick={() => void rename(item)}>重命名</button>
						<button class="btn btn-sm btn-danger" onclick={() => void remove(item)}>删除</button>
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>
