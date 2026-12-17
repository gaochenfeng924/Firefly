<script lang="ts">
	import { onMount } from "svelte";
	import { ipc } from "../lib/ipc";
	import { notify, showError } from "../lib/stores.svelte";

	interface Slot {
		id: string; label: string; description: string; file: string; exportName: string;
		path: (string | number)[]; multiple: boolean; group: string;
		values: string[]; previews: string[];
	}
	interface LibItem { fileName: string; url: string; size: number; preview: string }
	interface Overview { slots: Slot[]; library: LibItem[] }

	let data = $state<Overview>({ slots: [], library: [] });
	let loading = $state(true);
	let busy = $state<string | null>(null);
	let dragOver = $state<string | null>(null);
	let picking = $state<{ slot: string; index?: number } | null>(null);

	let groups = $derived(
		[...new Set(data.slots.map((s) => s.group))].map((name) => ({
			name,
			slots: data.slots.filter((s) => s.group === name),
		})),
	);

	onMount(() => { void refresh(); });

	async function refresh() {
		loading = true;
		try { data = await ipc<Overview>((a) => a.assets.overview()); }
		catch (e) { showError(e); }
		finally { loading = false; }
	}

	function pathFor(file: File): string {
		try { return window.firefly.files.pathFor(file); }
		catch { return ""; }
	}

	async function doUpload(slot: Slot, filePath: string, index?: number) {
		busy = slot.id;
		try {
			await ipc((a) => a.assets.upload(slot.id, filePath, index));
			notify(`${slot.label} 已更新，保存后可用预览查看效果`, "success");
			await refresh();
		} catch (e) { showError(e); }
		finally { busy = null; }
	}

	async function pickAndUpload(slot: Slot, index?: number) {
		try {
			const p = await ipc<string | null>((a) => a.assets.pickFile());
			if (p) await doUpload(slot, p, index);
		} catch (e) { showError(e); }
	}

	function onDrop(e: DragEvent, slot: Slot, index?: number) {
		e.preventDefault();
		dragOver = null;
		const file = e.dataTransfer?.files?.[0];
		if (!file) return;
		const p = pathFor(file);
		if (!p) { notify("无法读取拖入文件的本地路径，请改用「选择图片」按钮", "error"); return; }
		void doUpload(slot, p, index);
	}

	function onDragOver(e: DragEvent, key: string) {
		e.preventDefault();
		dragOver = key;
	}

	async function remove(slot: Slot, index: number) {
		try {
			await ipc((a) => a.assets.remove(slot.id, index));
			notify(slot.multiple ? "已移除该张图片" : "已清空图片", "success");
			await refresh();
		} catch (e) { showError(e); }
	}

	async function chooseFromLibrary(item: LibItem) {
		const target = picking;
		if (!target) return;
		try {
			await ipc((a) => a.assets.setValue(target.slot, item.url, target.index));
			notify("已应用媒体库图片", "success");
			picking = null;
			await refresh();
		} catch (e) { showError(e); }
	}

	function sizeText(n: number): string {
		return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;
	}
</script>

<div class="page-head">
	<h2>图片与外观</h2><span class="desc">拖拽图片到卡片即可上传并自动写入配置</span>
	<div class="spacer"></div>
	<button class="btn btn-sm" onclick={() => void refresh()}>刷新</button>
</div>

<div class="card">
	<h3>使用说明</h3>
	<div class="muted small" style="line-height: 1.9;">
		把电脑上的图片<strong>直接拖到下面任意卡片</strong>，或点击「选择图片」上传；图片会存到 <code>public/uploads</code>，路径自动写入对应的配置文件。<br />
		多张图片的卡片（桌面/移动端壁纸）可逐张替换、删除，也可以继续拖入追加；「从媒体库选择」可复用之前上传过的图片。<br />
		修改的是本地文件，<strong>不会自动推送</strong>；需要在「预览与发布」里预览效果，确认后再提交推送。
	</div>
</div>

{#if loading}
	<div class="loading">正在读取图片配置…</div>
{:else}
	{#each groups as g}
		<div class="asset-group-title">{g.name}</div>
		<div class="asset-grid">
			{#each g.slots as slot}
				<div
					class="asset-card"
					class:dragover={dragOver === slot.id}
					ondragover={(e) => onDragOver(e, slot.id)}
					ondragleave={() => (dragOver = null)}
					ondrop={(e) => onDrop(e, slot)}
					role="group"
					aria-label={slot.label}
				>
					<div class="asset-head">
						<strong>{slot.label}</strong>
						<div class="spacer"></div>
						<span class="badge">{slot.multiple ? `${slot.values.length} 张` : "单图"}</span>
					</div>
					<div class="muted small" style="margin-bottom: 10px;">{slot.description}</div>

					{#if slot.values.length}
						<div class="asset-previews" class:multi={slot.multiple}>
							{#each slot.values as value, i}
								<div
									class="asset-thumb"
									class:dragover={dragOver === `${slot.id}:${i}`}
									ondragover={(e) => { e.stopPropagation(); onDragOver(e, `${slot.id}:${i}`); }}
									ondragleave={() => (dragOver = null)}
									ondrop={(e) => { e.stopPropagation(); onDrop(e, slot, i); }}
									role="group"
									aria-label={`${slot.label} 第 ${i + 1} 张`}
								>
									{#if slot.previews[i]}
										<img src={slot.previews[i]} alt={value} />
									{:else}
										<div class="asset-noimg">无预览<br /><span class="small">{value.split("/").pop()}</span></div>
									{/if}
									<div class="asset-thumb-bar">
										<span class="small" title={value}>{value.split("/").pop()}</span>
										<div class="spacer"></div>
										<button class="btn btn-sm btn-ghost" title="替换这张" onclick={() => void pickAndUpload(slot, i)}>换</button>
										<button class="btn btn-sm btn-ghost" title="从媒体库选一张" onclick={() => (picking = { slot: slot.id, index: i })}>库</button>
										<button class="btn btn-sm btn-danger" title={slot.multiple ? "移除这张" : "清空"} onclick={() => void remove(slot, i)}>×</button>
									</div>
								</div>
							{/each}
						</div>
					{:else}
						<div class="asset-empty">把图片拖到这里，或点下方按钮上传</div>
					{/if}

					<div class="btn-row" style="margin-top: 10px;">
						<button class="btn btn-sm" onclick={() => void pickAndUpload(slot)} disabled={busy === slot.id}>
							{busy === slot.id ? "上传中…" : "选择图片"}
						</button>
						<button class="btn btn-sm" onclick={() => (picking = { slot: slot.id })}>从媒体库选择</button>
					</div>
					<div class="muted small" style="margin-top: 8px; word-break: break-all;">
						{#if slot.values.length}{slot.values.join(" · ")}{:else}当前未设置{/if}
					</div>
				</div>
			{/each}
		</div>
	{/each}

	{#if picking}
		<div class="card" style="margin-top: 16px;">
			<div class="flex" style="margin-bottom: 12px;">
				<h3 style="margin: 0;">从媒体库选择图片</h3>
				<div class="spacer"></div>
				<button class="btn btn-sm" onclick={() => (picking = null)}>收起</button>
			</div>
			{#if data.library.length}
				<div class="library-grid">
					{#each data.library as item}
						<button class="library-item" onclick={() => void chooseFromLibrary(item)} title={item.url}>
							{#if item.preview}<img src={item.preview} alt={item.fileName} />{:else}<div class="asset-noimg">{item.fileName}</div>{/if}
							<div class="small muted" style="margin-top: 6px;">{item.fileName} · {sizeText(item.size)}</div>
						</button>
					{/each}
				</div>
			{:else}
				<div class="empty">媒体库还没有图片，先往卡片里拖一张吧</div>
			{/if}
		</div>
	{/if}
{/if}
