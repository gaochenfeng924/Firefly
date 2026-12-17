<script lang="ts">
	import { onMount } from "svelte";
	import { ipc } from "../lib/ipc";
	import { notify, showError } from "../lib/stores.svelte";

	interface BrowserItem {
		key: string; name: string; url: string; preview: string;
		size: number | null; source: "upload" | "asset" | "remote";
	}
	interface Collection {
		id: string; label: string; description: string; group: string;
		multiple: boolean; items: BrowserItem[];
	}
	interface BrowserData { collections: Collection[]; library: BrowserItem[] }

	let { initialSlot = null, onClose }: { initialSlot?: string | null; onClose: () => void } = $props();

	let data = $state<BrowserData>({ collections: [], library: [] });
	let current = $state<string | null>(null);
	let loading = $state(true);
	let selectedKey = $state<string | null>(null);
	let big = $state<BrowserItem | null>(null);
	let dragover = $state(false);
	let uploading = $state<{ done: number; total: number; name: string } | null>(null);

	let collection = $derived(current ? (data.collections.find((c) => c.id === current) ?? null) : null);
	let groups = $derived(
		[...new Set(data.collections.map((c) => c.group))].map((name) => ({
			name, items: data.collections.filter((c) => c.group === name),
		})),
	);
	let items = $derived(collection ? collection.items : data.library);
	let title = $derived(collection ? collection.label : "全部图片文件");
	let location = $derived(collection ? `${collection.group} / ${collection.label}` : "public / uploads");
	let selected = $derived(items.find((i) => i.key === selectedKey) ?? null);

	onMount(() => {
		current = initialSlot ?? null;
		void refresh();
	});

	async function refresh() {
		loading = true;
		try { data = await ipc<BrowserData>((a) => a.assets.browser()); }
		catch (e) { showError(e); }
		finally { loading = false; }
	}

	function selectCollection(id: string | null) {
		current = id;
		selectedKey = null;
		big = null;
	}

	function pathFor(file: File): string {
		try { return window.firefly.files.pathFor(file); }
		catch { return ""; }
	}

	function sizeText(n: number): string {
		return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
	}

	function sourceText(s: BrowserItem["source"]): string {
		return s === "upload" ? "上传" : s === "asset" ? "仓库资源" : "远程";
	}

	async function uploadAll(list: { name: string; p: string }[]) {
		let targets = list;
		if (collection && !collection.multiple && targets.length > 1) {
			notify(`「${title}」只使用一张图片，已只取第一张`, "info");
			targets = targets.slice(0, 1);
		}
		uploading = { done: 0, total: targets.length, name: targets[0].name };
		let ok = 0;
		for (let i = 0; i < targets.length; i++) {
			uploading = { done: i, total: targets.length, name: targets[i].name };
			try {
				// 集合视图：上传并追加进该集合的配置；全部文件视图：只上传文件
				const slot = current;
				if (slot) await ipc((a) => a.assets.upload(slot, targets[i].p));
				else await ipc((a) => a.media.upload(targets[i].p));
				ok++;
			} catch (e) { showError(e); }
		}
		uploading = null;
		notify(
			`已新增 ${ok}/${targets.length} 张图片${current ? `并加入「${title}」` : ""}`,
			ok ? "success" : "error",
		);
		await refresh();
	}

	function onDrop(e: DragEvent) {
		e.preventDefault();
		dragover = false;
		const files = Array.from(e.dataTransfer?.files ?? []);
		if (!files.length) return;
		const list = files
			.map((f) => ({ name: f.name, p: pathFor(f) }))
			.filter((x) => x.p && /\.(png|jpe?g|gif|webp|avif)$/i.test(x.p));
		if (!list.length) {
			notify("拖入的不是受支持的图片（png / jpg / gif / webp / avif），或无法读取本地路径", "error");
			return;
		}
		void uploadAll(list);
	}

	function onDragOver(e: DragEvent) {
		e.preventDefault();
		dragover = true;
	}

	function onDragLeave(e: DragEvent) {
		// 只在真正离开容器时取消高亮，避免子元素间移动闪烁
		if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) dragover = false;
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.key === "Escape") {
			if (big) big = null;
			else onClose();
		}
	}
</script>

<svelte:window onkeydown={onKeydown} />

<div class="page-head">
	<h2>图片管理</h2><span class="desc">像文件夹一样管理博客里的图片</span>
	<div class="spacer"></div>
	<button class="btn btn-sm" onclick={() => void refresh()}>刷新</button>
	<button class="btn btn-sm btn-primary" onclick={onClose}>返回</button>
</div>

<div class="card fb-toolbar">
	<div class="btn-row">
		<button class="btn btn-sm" class:btn-primary={current === null} onclick={() => selectCollection(null)}>全部文件</button>
		{#each groups as g}
			<span class="fb-group-label">{g.name}</span>
			{#each g.items as c}
				<button class="btn btn-sm" class:btn-primary={current === c.id} onclick={() => selectCollection(c.id)}>
					{c.label}{c.items.length ? `（${c.items.length}）` : ""}
				</button>
			{/each}
		{/each}
	</div>
	<div class="fb-loc muted small">
		📁 {location} · {items.length} 张图片 · {collection?.description ?? "public/uploads 里的全部上传图片"}
	</div>
</div>

<div class="fb-panel">
	<div class="fb-panel-head">
		<strong>{title}</strong>
		<div class="spacer"></div>
		<span class="muted small">把电脑里的图片拖进下面区域即可新增</span>
	</div>

	<div
		class="file-grid"
		class:dragover
		ondragover={onDragOver}
		ondragleave={onDragLeave}
		ondrop={onDrop}
		role="group"
		aria-label="图片文件列表"
	>
		{#if loading}
			<div class="file-empty">正在读取图片…</div>
		{:else if !items.length}
			<div class="file-empty">
				<div style="font-size: 30px; margin-bottom: 10px;">🖼</div>
				<div>这里还没有图片</div>
				<div class="muted small" style="margin-top: 8px;">从电脑拖一张或多张图片进来就能新增</div>
			</div>
		{:else}
			{#each items as item (item.key)}
				<button
					class="file-item"
					class:selected={selectedKey === item.key}
					onclick={() => (selectedKey = item.key)}
					ondblclick={() => (big = item)}
					title={item.url}
				>
					<div class="file-thumb">
						{#if item.preview}
							<img src={item.preview} alt={item.name} />
						{:else}
							<div class="file-noimg">◫<br /><span class="small">{item.name}</span></div>
						{/if}
					</div>
					<div class="file-name">{item.name}</div>
					<div class="file-meta muted small">{item.size !== null ? sizeText(item.size) : "—"} · {sourceText(item.source)}</div>
				</button>
			{/each}
		{/if}
	</div>

	<div class="fb-status muted small">
		{#if uploading}
			<span>正在上传 {uploading.done + 1}/{uploading.total}：{uploading.name}</span>
			<div class="fb-progress"><div style="width: {Math.round((uploading.done / uploading.total) * 100)}%;"></div></div>
		{:else if selected}
			<span>已选中：<strong>{selected.name}</strong> · {selected.size !== null ? sizeText(selected.size) : "—"} · {sourceText(selected.source)} · 双击可看大图</span>
			<span style="word-break: break-all;">{selected.url}</span>
		{:else}
			<span>{items.length} 个项目 · 单击选中、双击查看大图 · 拖入图片新增{current ? "并自动加入当前集合" : "到 uploads 文件夹"}</span>
		{/if}
	</div>
</div>

{#if big}
	<div class="fb-overlay" role="presentation" onclick={() => (big = null)}>
		<div class="fb-big" role="presentation" onclick={(e) => e.stopPropagation()}>
			<div class="fb-big-head">
				<strong>{big.name}</strong>
				<div class="spacer"></div>
				<span class="muted small">{big.size !== null ? sizeText(big.size) : ""}</span>
				<button class="btn btn-sm" onclick={() => (big = null)}>关闭</button>
			</div>
			{#if big.preview}
				<img src={big.preview} alt={big.name} />
			{:else}
				<div class="file-noimg" style="height: 300px;">无法预览</div>
			{/if}
			<div class="muted small" style="word-break: break-all;">{big.url}</div>
		</div>
	</div>
{/if}
