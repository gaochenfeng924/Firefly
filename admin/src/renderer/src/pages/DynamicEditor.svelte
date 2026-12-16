<script lang="ts">
	import { onMount } from "svelte";
	import { ipc, type DynamicDetail } from "../lib/ipc";
	import { notify, showError } from "../lib/stores.svelte";

	let { slug, onBack }: { slug: string | null; onBack: () => void } = $props();
	let published = $state("");
	let pinned = $state(false);
	let content = $state("");
	let saving = $state(false);

	onMount(() => {
		void (async () => {
			if (!slug) return;
			try {
				const d = await ipc<DynamicDetail>((a) => a.dynamics.get(slug));
				published = d.published; pinned = d.pinned; content = d.content;
			} catch (e) { showError(e); }
		})();
	});
	async function save() {
		saving = true;
		try {
			const payload = { published: published || undefined, pinned, content };
			if (slug) await ipc((a) => a.dynamics.update(slug, payload));
			else await ipc((a) => a.dynamics.create(payload));
			notify("动态已保存", "success");
			onBack();
		} catch (e) { showError(e); } finally { saving = false; }
	}
</script>

<div class="page-head">
	<h2>{slug ? "编辑动态" : "新建动态"}</h2>
	<div class="spacer"></div>
	<button class="btn" onclick={onBack}>返回</button>
	<button class="btn btn-primary" onclick={() => void save()} disabled={saving}>{saving ? "保存中…" : "保存"}</button>
</div>
<div class="card">
	<div class="form-grid">
		<div class="field">
			<label for="d-pub">发布时间</label>
			<input id="d-pub" class="input" bind:value={published} placeholder="留空使用当前时间（带时区 ISO）" />
			<div class="help">新建时留空会自动生成当前时间；编辑时可填 ISO 字符串，如 2026-07-26T23:35:53+08:00</div>
		</div>
	</div>
	<div class="switch-row" style="max-width: 320px;"><span>置顶</span><label class="switch"><input type="checkbox" bind:checked={pinned} /><span></span></label></div>
	<div class="field" style="margin-top: 16px;">
		<label for="d-body">正文（Markdown）</label>
		<textarea id="d-body" class="textarea editor-body" bind:value={content} placeholder="写点什么…"></textarea>
	</div>
</div>
