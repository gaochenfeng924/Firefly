<script lang="ts">
	import { onMount } from "svelte";
	import { ipc } from "../lib/ipc";
	import { showError } from "../lib/stores.svelte";

	interface BrowserItem { key: string; name: string; url: string; preview: string }
	interface Collection {
		id: string; label: string; description: string; group: string;
		multiple: boolean; items: BrowserItem[];
	}
	interface BrowserData { collections: Collection[]; library: BrowserItem[] }

	let { onOpenFiles }: { onOpenFiles: (slot: string | null) => void } = $props();

	let data = $state<BrowserData>({ collections: [], library: [] });
	let loading = $state(true);

	let groups = $derived(
		[...new Set(data.collections.map((c) => c.group))].map((name) => ({
			name, items: data.collections.filter((c) => c.group === name),
		})),
	);

	onMount(() => { void refresh(); });

	async function refresh() {
		loading = true;
		try { data = await ipc<BrowserData>((a) => a.assets.browser()); }
		catch (e) { showError(e); }
		finally { loading = false; }
	}
</script>

<div class="page-head">
	<h2>图片与外观</h2><span class="desc">选一个图片集合，点「管理」打开文件夹式页表</span>
	<div class="spacer"></div>
	<button class="btn btn-sm" onclick={() => void refresh()}>刷新</button>
</div>

<div class="card">
	<h3>使用说明</h3>
	<div class="muted small" style="line-height: 1.9;">
		点下面任意集合的「管理」按钮，会打开<strong>像电脑文件夹一样的图片页表</strong>：能看到该集合当前生效的图片，从电脑把图片拖进去就能新增（自动上传并加入集合）。<br />
		也可以点「管理全部图片文件」浏览 <code>public/uploads</code> 里的所有图片，往里拖图同样能新增文件。<br />
		修改的是本地文件，<strong>不会自动推送</strong>；需要在「预览与发布」里预览效果，确认后再提交推送。
	</div>
	<div class="btn-row" style="margin-top: 12px;">
		<button class="btn btn-primary" onclick={() => onOpenFiles(null)}>
			📁 管理全部图片文件（{data.library.length}）
		</button>
	</div>
</div>

{#if loading}
	<div class="loading">正在读取图片配置…</div>
{:else}
	{#each groups as g}
		<div class="card">
			<h3>{g.name}</h3>
			<div class="im-list">
				{#each g.items as c}
					<div class="im-row">
						<div class="im-thumb">
							{#if c.items[0]?.preview}
								<img src={c.items[0].preview} alt={c.label} />
							{:else}
								<div class="asset-noimg">空</div>
							{/if}
						</div>
						<div class="im-info">
							<strong>{c.label}</strong>
							<div class="muted small">{c.description}</div>
							<div class="muted small">
								当前：{c.multiple ? `${c.items.length} 张（可放多张）` : (c.items[0]?.name ?? "尚未设置")}
							</div>
						</div>
						<div class="spacer"></div>
						<button class="btn" onclick={() => onOpenFiles(c.id)}>管理</button>
					</div>
				{/each}
			</div>
		</div>
	{/each}
{/if}
