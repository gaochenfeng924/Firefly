<script lang="ts">
	import { onDestroy, onMount } from "svelte";
	import { markdown } from "@codemirror/lang-markdown";
	import { EditorView, basicSetup } from "codemirror";
	import { ipc, type PostDetail } from "../lib/ipc";
	import { appState, notify, showError } from "../lib/stores.svelte";

	let { slug, onBack, onPreview }: { slug: string | null; onBack: () => void; onPreview?: (slug: string) => void } = $props();

	interface PostInput {
		title: string; published: string; updated: string; description: string;
		image: string; tags: string[]; category: string; draft: boolean;
		pinned: boolean; lang: string; author: string; password: string;
		comment: boolean; content: string;
	}
	let form = $state<PostInput>({
		title: "", published: new Date().toISOString().slice(0, 10), updated: "", description: "",
		image: "", tags: [], category: "", draft: true, pinned: false, lang: "", author: "",
		password: "", comment: true, content: "",
	});
	let tagText = $state("");
	let host: HTMLDivElement;
	let view: EditorView | null = null;
	let saving = $state(false);
	let loading = $state(!!slug);

	onMount(() => {
		view = new EditorView({
			doc: form.content,
			extensions: [basicSetup, markdown()],
			parent: host,
		});
		void (async () => {
			if (!slug) { loading = false; return; }
			try {
				const p = await ipc<PostDetail>((a) => a.posts.get(slug));
				form = {
					title: p.title, published: p.published, updated: p.updated ?? "",
					description: p.description, image: p.image, tags: [...p.tags], category: p.category,
					draft: p.draft, pinned: p.pinned, lang: p.lang, author: p.author,
					password: p.password, comment: p.comment, content: p.content,
				};
				view?.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: p.content } });
			} catch (e) { showError(e); }
			finally { loading = false; }
		})();
	});
	onDestroy(() => view?.destroy());

	function addTag() {
		const t = tagText.trim();
		if (t && !form.tags.includes(t)) form.tags = [...form.tags, t];
		tagText = "";
	}
	function removeTag(t: string) { form.tags = form.tags.filter((x) => x !== t); }

	async function uploadImage(insert: boolean) {
		try {
			const item = await ipc<{ url: string; fileName: string } | null>((a) => a.media.upload());
			if (!item) return;
			if (insert && view) {
				const pos = view.state.selection.main.head;
				view.dispatch({ changes: { from: pos, insert: `![${item.fileName}](${item.url})` } });
				notify("图片已插入正文", "success");
			} else {
				form.image = item.url;
				notify("已设为封面图", "success");
			}
		} catch (e) { showError(e); }
	}

	async function save(then: "back" | "preview" = "back") {
		if (!form.title.trim()) { notify("请填写文章标题", "error"); return; }
		saving = true;
		try {
			const payload = { ...form, content: view?.state.doc.toString() ?? form.content };
			const result = slug
				? await ipc<PostDetail>((a) => a.posts.update(slug, payload))
				: await ipc<PostDetail>((a) => a.posts.create(payload));
			notify(`已保存「${result.title}」`, "success");
			if (then === "preview" && onPreview) onPreview(result.slug);
			else onBack();
		} catch (e) { showError(e); } finally { saving = false; }
	}
</script>

<div class="page-head">
	<h2>{slug ? "编辑文章" : "新建文章"}</h2>
	<div class="spacer"></div>
	<div class="btn-row">
		<button class="btn" onclick={onBack}>返回列表</button>
		<button class="btn" onclick={() => void save("preview")} disabled={saving || loading} title="先保存，再跳到预览与发布页打开这篇文章">
			保存并预览
		</button>
		<button class="btn btn-primary" onclick={() => void save()} disabled={saving || loading}>
			{saving ? "保存中…" : "保存"}
		</button>
	</div>
</div>

{#if loading}
	<div class="loading">正在读取文章…</div>
{:else}
	<div class="editor-grid">
		<div>
			<div class="card">
				<h3>基本信息</h3>
				<div class="field"><label for="f-title">标题</label><input id="f-title" class="input" bind:value={form.title} placeholder="文章标题" /></div>
				<div class="field"><label for="f-date">发布日期</label><input id="f-date" class="input" bind:value={form.published} placeholder="YYYY-MM-DD" /></div>
				<div class="field"><label for="f-updated">更新日期</label><input id="f-updated" class="input" bind:value={form.updated} placeholder="留空则不写" /></div>
				<div class="field"><label for="f-desc">简介</label><textarea id="f-desc" class="textarea" style="min-height: 60px;" bind:value={form.description}></textarea></div>
				<div class="field">
					<label for="f-cover">封面图</label>
					<div class="flex"><input id="f-cover" class="input" bind:value={form.image} placeholder="/uploads/xxx.png" /><button class="btn btn-sm" onclick={() => void uploadImage(false)}>上传</button></div>
				</div>
				<div class="field"><label for="f-cat">分类</label><input id="f-cat" class="input" bind:value={form.category} /></div>
				<div class="field">
					<label>标签</label>
					<div class="chip-input">
						{#each form.tags as t}<span class="chip">{t}<button onclick={() => removeTag(t)}>×</button></span>{/each}
						<input bind:value={tagText} onkeydown={(e) => e.key === "Enter" && (e.preventDefault(), addTag())} placeholder="回车添加" />
					</div>
				</div>
				<div class="field"><label for="f-author">作者</label><input id="f-author" class="input" bind:value={form.author} /></div>
				<div class="field"><label for="f-lang">语言</label><input id="f-lang" class="input" bind:value={form.lang} placeholder="留空使用默认语言" /></div>
				<div class="field"><label for="f-pwd">文章密码</label><input id="f-pwd" class="input" bind:value={form.password} placeholder="留空表示不加密" /></div>
				<div class="switch-row"><span>草稿</span><label class="switch"><input type="checkbox" bind:checked={form.draft} /><span></span></label></div>
				<div class="switch-row"><span>置顶</span><label class="switch"><input type="checkbox" bind:checked={form.pinned} /><span></span></label></div>
				<div class="switch-row"><span>允许评论</span><label class="switch"><input type="checkbox" bind:checked={form.comment} /><span></span></label></div>
			</div>
		</div>
		<div>
			<div class="card">
				<div class="flex" style="margin-bottom: 10px;">
					<h3 style="margin: 0;">正文（Markdown）</h3>
					<div class="spacer"></div>
					<button class="btn btn-sm" onclick={() => void uploadImage(true)}>上传并插入图片</button>
				</div>
				<div class="cm-host" bind:this={host}></div>
				<div class="muted small" style="margin-top: 8px;">
					保存后可用右上「保存并预览」直接查看这篇文章的渲染效果。当前项目：{appState.project?.name ?? "—"}
				</div>
			</div>
		</div>
	</div>
{/if}
