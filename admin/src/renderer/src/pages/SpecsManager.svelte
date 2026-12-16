<script lang="ts">
	import { onMount } from "svelte";
	import { ipc } from "../lib/ipc";
	import { notify, showError } from "../lib/stores.svelte";

	interface SpecMeta { name: string; fileName: string }
	interface SpecDetail extends SpecMeta { content: string }

	let list = $state<SpecMeta[]>([]);
	let current = $state<string | null>(null);
	let content = $state("");
	let saving = $state(false);

	onMount(() => { void load(); });
	async function load() {
		try { list = await ipc<SpecMeta[]>((a) => a.specs.list()); }
		catch (e) { showError(e); }
	}
	async function open(name: string) {
		try {
			const d = await ipc<SpecDetail>((a) => a.specs.get(name));
			current = name; content = d.content;
		} catch (e) { showError(e); }
	}
	async function save() {
		if (!current) return;
		saving = true;
		try {
			await ipc((a) => a.specs.update(current!, content));
			notify(`已保存 ${current}`, "success");
		} catch (e) { showError(e); } finally { saving = false; }
	}
</script>

<div class="page-head"><h2>单页管理</h2><span class="desc">关于 / 友链 / 留言板等静态页面</span></div>
<div class="card">
	<div class="btn-row" style="margin-bottom: 14px;">
		{#each list as s}
			<button class="btn" class:btn-primary={current === s.name} onclick={() => void open(s.name)}>{s.name}</button>
		{/each}
	</div>
	{#if current}
		<div class="field">
			<label for="spec-body">{current} 正文（保留原有 frontmatter）</label>
			<textarea id="spec-body" class="textarea editor-body" bind:value={content}></textarea>
		</div>
		<button class="btn btn-primary" onclick={() => void save()} disabled={saving}>{saving ? "保存中…" : "保存"}</button>
	{:else}
		<div class="empty">请选择一个单页</div>
	{/if}
</div>
