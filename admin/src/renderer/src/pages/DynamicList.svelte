<script lang="ts">
	import { onMount } from "svelte";
	import { ipc, type DynamicMeta } from "../lib/ipc";
	import { notify, showError } from "../lib/stores.svelte";

	let { onEdit }: { onEdit: (slug: string | null) => void } = $props();
	let list = $state<DynamicMeta[]>([]);

	onMount(() => { void load(); });
	async function load() {
		try { list = await ipc<DynamicMeta[]>((a) => a.dynamics.list()); }
		catch (e) { showError(e); }
	}
	async function remove(item: DynamicMeta) {
		if (!confirm(`确定删除动态 ${item.slug} 吗？`)) return;
		try { await ipc((a) => a.dynamics.delete(item.slug)); notify("已删除", "success"); await load(); }
		catch (e) { showError(e); }
	}
</script>

<div class="page-head">
	<h2>动态管理</h2><span class="desc">共 {list.length} 条</span>
	<div class="spacer"></div>
	<button class="btn btn-primary" onclick={() => onEdit(null)}>＋ 新建动态</button>
</div>
<div class="card">
	<div class="list-card">
		<table class="table">
			<thead><tr><th>标识</th><th>发布时间</th><th>置顶</th><th style="width: 180px;">操作</th></tr></thead>
			<tbody>
				{#each list as d}
					<tr>
						<td>{d.slug}</td>
						<td class="muted small">{d.published}</td>
						<td>{#if d.pinned}<span class="tag on">置顶</span>{/if}</td>
						<td><div class="actions">
							<button class="btn btn-sm" onclick={() => onEdit(d.slug)}>编辑</button>
							<button class="btn btn-sm btn-danger" onclick={() => void remove(d)}>删除</button>
						</div></td>
					</tr>
				{/each}
			</tbody>
		</table>
		{#if !list.length}<div class="empty">还没有动态</div>{/if}
	</div>
</div>
