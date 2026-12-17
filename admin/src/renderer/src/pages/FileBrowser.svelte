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
	interface DeleteResult {
		removed: string[]; cleaned: string[]; remaining: Record<string, string[]>;
	}

	let { initialSlot = null, onClose }: { initialSlot?: string | null; onClose: () => void } = $props();

	let data = $state<BrowserData>({ collections: [], library: [] });
	let current = $state<string | null>(null);
	let loading = $state(true);
	let busy = $state(false);
	let big = $state<BrowserItem | null>(null);
	let dragover = $state(false);
	let uploading = $state<{ done: number; total: number; name: string } | null>(null);
	let selectedKeys = $state<Set<string>>(new Set());
	let menu = $state<{ x: number; y: number } | null>(null);
	let anchorKey: string | null = null;

	let collection = $derived(current ? (data.collections.find((c) => c.id === current) ?? null) : null);
	let groups = $derived(
		[...new Set(data.collections.map((c) => c.group))].map((name) => ({
			name, items: data.collections.filter((c) => c.group === name),
		})),
	);
	let items = $derived(collection ? collection.items : data.library);
	let title = $derived(collection ? collection.label : "全部图片文件");
	let location = $derived(collection ? `${collection.group} / ${collection.label}` : "public / uploads");
	let chosen = $derived(items.filter((i) => selectedKeys.has(i.key)));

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
		selectedKeys = new Set();
		anchorKey = null;
		big = null;
		menu = null;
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

	function clearSelection() {
		selectedKeys = new Set();
		anchorKey = null;
		menu = null;
	}

	/** 文件夹式多选：单击、Ctrl/Cmd 加减、Shift 连选 */
	function onClick(e: MouseEvent, item: BrowserItem, index: number) {
		menu = null;
		if (e.shiftKey && anchorKey) {
			const a = items.findIndex((i) => i.key === anchorKey);
			if (a >= 0) {
				const [lo, hi] = a < index ? [a, index] : [index, a];
				const next = new Set<string>();
				for (let i = lo; i <= hi; i++) next.add(items[i].key);
				selectedKeys = next;
				return;
			}
		}
		if (e.ctrlKey || e.metaKey) {
			const next = new Set(selectedKeys);
			if (next.has(item.key)) next.delete(item.key);
			else next.add(item.key);
			selectedKeys = next;
			anchorKey = item.key;
			return;
		}
		selectedKeys = new Set([item.key]);
		anchorKey = item.key;
	}

	function selectAll() {
		selectedKeys = new Set(items.map((i) => i.key));
		anchorKey = items[0]?.key ?? null;
	}

	function openMenu(e: MouseEvent, item: BrowserItem) {
		e.preventDefault();
		if (!selectedKeys.has(item.key)) {
			selectedKeys = new Set([item.key]);
			anchorKey = item.key;
		}
		menu = {
			x: Math.min(e.clientX, window.innerWidth - 200),
			y: Math.min(e.clientY, window.innerHeight - 190),
		};
	}

	/** 从当前集合移除选中项：只改配置，文件仍保留在 uploads */
	async function removeSelected() {
		const col = collection;
		const list = chosen;
		if (!col || !list.length) { notify("请先选中要移除的图片", "error"); return; }
		const detail = list.map((i) => `  · ${i.name}`).join("\n");
		if (!confirm(
			`确定从「${title}」移除以下 ${list.length} 张图片吗？\n\n${detail}\n\n` +
			"只是从该集合中移除，图片文件仍保留在「全部文件」里，之后可用「彻底删除文件」清理。",
		)) return;
		busy = true;
		try {
			const indices = list.map((i) => Number(i.key.split(":").pop()));
			const n = await ipc<number>((a) => a.assets.removeMany(col.id, indices));
			notify(`已从「${title}」移除 ${n} 张图片（文件仍保留）`, "success");
			clearSelection();
			await refresh();
		} catch (e) { showError(e); } finally { busy = false; }
	}

	/** 把 uploads 里的图片文件移入系统回收站，并自动清理配置集合引用 */
	async function deleteFiles(list: BrowserItem[]) {
		const names = list
			.filter((i) => i.source === "upload" && i.url.startsWith("/uploads/"))
			.map((i) => i.url.slice("/uploads/".length));
		if (!names.length) {
			notify("选中的是仓库自带资源或远程图片，没有可删除的上传文件；可用「移出集合」", "error");
			return;
		}
		busy = true;
		let refs: Record<string, string[]> = {};
		try { refs = await ipc<Record<string, string[]>>((a) => a.assets.references(names)); }
		catch (e) { showError(e); busy = false; return; }
		busy = false;
		// src/config 里的引用会被自动清理，只提示文章等仍需手工处理的位置
		const left = Object.entries(refs)
			.map(([name, hits]) => ({ name, hits: hits.filter((h) => !h.startsWith("src/config/")) }))
			.filter((x) => x.hits.length);
		const detail = names.map((n) => `  · ${n}`).join("\n");
		const refText = left.length
			? `\n仍被以下内容引用（删除后可能出现破图，需自行处理）：\n` +
				left.map((x) => `  · ${x.name}：${x.hits.join("、")}`).join("\n") + "\n"
			: "";
		if (!confirm(
			`确定把以下 ${names.length} 个图片文件移入回收站吗？\n\n${detail}\n${refText}\n` +
			"· 文件进入系统回收站，可还原；未提交前也能在发布页「放弃修改」恢复。\n" +
			"· 配置集合里指向这些图片的条目会自动移除，不会留下破图配置。\n" +
			"· 此操作不可在软件内撤销。",
		)) return;
		busy = true;
		try {
			const r = await ipc<DeleteResult>((a) => a.assets.deleteFiles(names));
			let text = `已删除 ${r.removed.length} 个文件（回收站可恢复）`;
			if (r.cleaned.length) text += `，并同步清理 ${r.cleaned.length} 处集合引用`;
			notify(text, "success");
			clearSelection();
			await refresh();
		} catch (e) { showError(e); } finally { busy = false; }
	}

	/** 主删除按钮：集合视图移出集合，全部文件视图删除文件 */
	function deleteSelected() {
		if (!chosen.length) { notify("请先选中要删除的图片", "error"); return; }
		if (collection) void removeSelected();
		else void deleteFiles(chosen);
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
			if (menu) { menu = null; return; }
			if (big) { big = null; return; }
			onClose();
			return;
		}
		const tag = (e.target as HTMLElement | null)?.tagName ?? "";
		if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
		if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
			e.preventDefault();
			selectAll();
		} else if (e.key === "Delete") {
			e.preventDefault();
			deleteSelected();
		}
	}
</script>

<svelte:window onkeydown={onKeydown} onclick={() => (menu = null)} />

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
		<span class="muted small">单击选中 · Ctrl 多选 · Shift 连选 · Delete 删除 · 拖入图片新增</span>
		<button class="btn btn-sm" onclick={selectAll} disabled={!items.length}>全选</button>
		{#if collection}
			<button class="btn btn-sm btn-danger" onclick={() => void deleteFiles(chosen)} disabled={busy || !chosen.length}>
				彻底删除文件{chosen.length ? `（${chosen.length}）` : ""}
			</button>
		{/if}
		<button class="btn btn-sm btn-danger" onclick={deleteSelected} disabled={busy || !chosen.length}>
			{collection ? "移出集合" : "删除选中文件"}{chosen.length ? `（${chosen.length}）` : ""}
		</button>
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
			{#each items as item, i (item.key)}
				<button
					class="file-item"
					class:selected={selectedKeys.has(item.key)}
					onclick={(e) => onClick(e, item, i)}
					ondblclick={() => (big = item)}
					oncontextmenu={(e) => openMenu(e, item)}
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
		{:else if chosen.length > 1}
			<span>已选中 <strong>{chosen.length}</strong> 张图片 · 按 Delete 或点右上角删除按钮 · 右键查看更多操作</span>
		{:else if chosen.length === 1}
			<span>已选中：<strong>{chosen[0].name}</strong> · {chosen[0].size !== null ? sizeText(chosen[0].size) : "—"} · {sourceText(chosen[0].source)} · 双击可看大图</span>
			<span style="word-break: break-all;">{chosen[0].url}</span>
		{:else}
			<span>{items.length} 个项目 · 单击选中、双击查看大图 · 拖入图片新增{current ? "并自动加入当前集合" : "到 uploads 文件夹"}</span>
		{/if}
	</div>
</div>

{#if menu}
	<div class="fb-menu" style="left: {menu.x}px; top: {menu.y}px;" role="presentation" onclick={(e) => e.stopPropagation()}>
		<button onclick={() => { big = chosen[0] ?? null; menu = null; }}>查看大图</button>
		<button onclick={() => { selectAll(); menu = null; }}>全选</button>
		<div class="fb-menu-sep"></div>
		{#if collection}
			<button class="danger" onclick={() => { menu = null; void removeSelected(); }}>移出集合（{chosen.length}）</button>
		{/if}
		<button class="danger" onclick={() => { menu = null; void deleteFiles(chosen); }}>彻底删除文件（{chosen.length}）</button>
	</div>
{/if}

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
