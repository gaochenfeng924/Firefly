<script lang="ts">
	import { onMount } from "svelte";
	import { ipc, type ConfigField, type ConfigGroup } from "../lib/ipc";
	import { notify, showError } from "../lib/stores.svelte";

	interface GroupValues { file: string; exportName: string; values: Record<string, unknown>; source: string }
	interface NavPreset { name: string; url: string; enabled: boolean }
	interface Friend { title: string; imgurl: string; desc: string; siteurl: string; tags: string[]; weight: number; enabled: boolean }
	interface FriendsPage { title: string; description: string; showCustomContent: boolean; showComment: boolean; randomizeSort: boolean }

	let groups = $state<ConfigGroup[]>([]);
	let tab = $state<string>("site-basic");
	let values = $state<Record<string, unknown>>({});
	let loaded = $state(false);
	let saving = $state(false);
	let diffs = $state<{ file: string; diff: string }[]>([]);
	let search = $state("");

	// 导航栏 / 友链 / 高级
	let presets = $state<Record<string, NavPreset>>({});
	let pages = $state<Record<string, boolean>>({});
	let friends = $state<Friend[]>([]);
	let friendPage = $state<FriendsPage | null>(null);
	let configFileList = $state<string[]>([]);
	let rawFile = $state("");
	let rawText = $state("");

	let current = $derived(groups.find((g) => g.id === tab));
	let visibleFields = $derived(
		current?.fields.filter((f) => !search || `${f.label} ${f.key} ${f.help ?? ""}`.toLowerCase().includes(search.toLowerCase())) ?? [],
	);

	onMount(() => {
		void (async () => {
			try {
				groups = await ipc<ConfigGroup[]>((a) => a.config.schema());
				await loadGroup();
			} catch (e) { showError(e); }
		})();
	});

	async function loadGroup() {
		if (!tab || tab.startsWith("__")) return;
		loaded = false;
		diffs = [];
		try {
			const data = await ipc<Record<string, GroupValues>>((a) => a.config.get(tab));
			values = data[tab]?.values ?? {};
		} catch (e) { showError(e); }
		finally { loaded = true; }
	}

	async function selectTab(id: string) {
		tab = id; search = ""; diffs = [];
		if (id === "__navbar") await loadNavbar();
		else if (id === "__friends") await loadFriends();
		else if (id === "__advanced") await loadAdvanced();
		else await loadGroup();
	}

	async function saveGroup() {
		if (!current) return;
		saving = true;
		try {
			const payload: Record<string, unknown> = {};
			for (const f of current.fields) if (f.key in values) payload[f.key] = values[f.key];
			const saved = await ipc<{ file: string; diff: string }[]>((a) => a.config.update(tab, payload));
			notify(saved.some((d) => d.diff) ? "设置已保存，请查看下方变更" : "没有需要保存的变更", "success");
			await loadGroup();
			diffs = saved;
		} catch (e) { showError(e); } finally { saving = false; }
	}

	async function loadNavbar() {
		try {
			const d = await ipc<{ presets: Record<string, NavPreset>; pages: Record<string, boolean> }>((a) => a.navbar.get());
			presets = d.presets; pages = d.pages;
		} catch (e) { showError(e); }
	}
	async function saveNavbar() {
		saving = true;
		try {
			const out: string[] = [];
			for (const [key, p] of Object.entries(presets)) {
				const original = await ipc<{ presets: Record<string, NavPreset> }>((a) => a.navbar.get());
				const orig = original.presets[key];
				if (orig && (orig.name !== p.name || orig.url !== p.url)) {
					out.push(await ipc<string>((a) => a.navbar.updatePreset(key, p.name, p.url)));
				}
			}
			const changed: Record<string, boolean> = {};
			for (const [key, p] of Object.entries(presets)) if (key in pages) changed[key] = p.enabled;
			out.push(await ipc<string>((a) => a.navbar.updatePages(changed)));
			diffs = out.filter(Boolean).map((d, i) => ({ file: `导航栏配置 #${i + 1}`, diff: d }));
			notify("导航栏已保存", "success");
		} catch (e) { showError(e); } finally { saving = false; }
	}

	async function loadFriends() {
		try {
			const d = await ipc<{ friends: Friend[]; page: FriendsPage }>((a) => a.friends.get());
			friends = d.friends; friendPage = d.page;
		} catch (e) { showError(e); }
	}
	function newFriend(): Friend {
		return { title: "", imgurl: "", desc: "", siteurl: "", tags: [], weight: 10, enabled: true };
	}
	async function saveFriends() {
		saving = true;
		try {
			const d1 = await ipc<string>((a) => a.friends.update(friends));
			let d2 = "";
			if (friendPage) d2 = await ipc<string>((a) => a.friends.updatePage(friendPage));
			diffs = [{ file: "src/config/friendsConfig.ts", diff: [d1, d2].filter(Boolean).join("\n") }];
			notify("友链已保存", "success");
		} catch (e) { showError(e); } finally { saving = false; }
	}

	async function loadAdvanced() {
		try { configFileList = await ipc<string[]>((a) => a.config.files()); }
		catch (e) { showError(e); }
	}
	async function openRaw(file: string) {
		try { rawFile = file; rawText = await ipc<string>((a) => a.config.rawGet(`src/config/${file}`)); }
		catch (e) { showError(e); }
	}
	async function saveRaw() {
		if (!rawFile) return;
		saving = true;
		try {
			const r = await ipc<{ file: string; diff: string }>((a) => a.config.rawSet(`src/config/${rawFile}`, rawText));
			diffs = [r];
			notify("文本已保存（写入前已做语法检查）", "success");
		} catch (e) { showError(e); } finally { saving = false; }
	}

	async function uploadForField(key: string) {
		try {
			const item = await ipc<{ url: string } | null>((a) => a.media.upload());
			if (item) { values[key] = item.url; notify("图片已上传并填入路径", "success"); }
		} catch (e) { showError(e); }
	}

	function listOf(key: string): Record<string, unknown>[] {
		const v = values[key];
		return Array.isArray(v) ? (v as Record<string, unknown>[]) : [];
	}
	function setItem(key: string, i: number, sub: string, value: unknown) {
		const arr = listOf(key).map((x) => ({ ...x }));
		if (!arr[i]) return;
		arr[i][sub] = value;
		values[key] = arr;
	}
	function blankItem(f: ConfigField): Record<string, unknown> {
		const out: Record<string, unknown> = {};
		for (const sub of f.itemFields ?? []) out[sub.key] = sub.type === "boolean" ? true : "";
		return out;
	}
	function moveItem(key: string, i: number, delta: number) {
		const arr = listOf(key).map((x) => ({ ...x }));
		const j = i + delta;
		if (j < 0 || j >= arr.length) return;
		[arr[i], arr[j]] = [arr[j], arr[i]];
		values[key] = arr;
	}
</script>

<div class="page-head"><h2>站点设置</h2><span class="desc">表单化编辑 src/config，无需手写代码</span></div>
<div class="settings-layout">
	<div class="settings-tabs">
		{#each groups as g}
			<button class="nav-item" class:active={tab === g.id} onclick={() => void selectTab(g.id)}>{g.label}</button>
		{/each}
		<div class="nav-group-title">专项管理</div>
		<button class="nav-item" class:active={tab === "__navbar"} onclick={() => void selectTab("__navbar")}>导航栏</button>
		<button class="nav-item" class:active={tab === "__friends"} onclick={() => void selectTab("__friends")}>友情链接</button>
		<div class="nav-group-title">兜底</div>
		<button class="nav-item" class:active={tab === "__advanced"} onclick={() => void selectTab("__advanced")}>高级文本编辑</button>
	</div>

	<div>
		{#if tab === "__navbar"}
			<div class="card">
				<h3>导航预设项</h3>
				<div class="muted small" style="margin-bottom: 12px;">修改名称 / 链接会写入 navBarConfig.ts；「启用」列控制 siteConfig.ts 的页面开关。</div>
				{#each Object.entries(presets) as [key, p]}
					<div class="object-item">
						<div class="flex" style="margin-bottom: 8px;"><strong>{key}</strong><div class="spacer"></div>
							{#if key in pages}
								<label class="switch"><input type="checkbox" bind:checked={p.enabled} /><span></span></label>
							{/if}
						</div>
						<div class="row">
							<input class="input" bind:value={p.name} placeholder="显示名称" />
							<input class="input" bind:value={p.url} placeholder="链接地址" />
						</div>
					</div>
				{/each}
				<button class="btn btn-primary" onclick={() => void saveNavbar()} disabled={saving}>保存导航栏</button>
			</div>
		{:else if tab === "__friends"}
			<div class="card">
				<h3>友情链接</h3>
				{#each friends as f}
					<div class="object-item">
						<div class="row">
							<input class="input" bind:value={f.title} placeholder="站点名称" />
							<input class="input" bind:value={f.siteurl} placeholder="站点链接" />
							<input class="input" bind:value={f.imgurl} placeholder="头像 URL" />
							<input class="input" bind:value={f.desc} placeholder="简介" />
							<input class="input" value={f.tags.join(", ")} oninput={(e) => (f.tags = e.currentTarget.value.split(",").map((s) => s.trim()).filter(Boolean))} placeholder="标签（逗号分隔）" />
							<input class="input" type="number" bind:value={f.weight} placeholder="权重" />
						</div>
						<div class="flex" style="margin-top: 8px;">
							<span>启用</span><label class="switch"><input type="checkbox" bind:checked={f.enabled} /><span></span></label>
							<div class="spacer"></div>
							<button class="btn btn-sm btn-danger" onclick={() => (friends = friends.filter((x) => x !== f))}>删除</button>
						</div>
					</div>
				{/each}
				<button class="btn" onclick={() => (friends = [...friends, newFriend()])}>＋ 添加友链</button>
			</div>
			{#if friendPage}
				<div class="card">
					<h3>友链页面配置</h3>
					<div class="form-grid">
						<div class="field"><label for="fp-title">标题</label><input id="fp-title" class="input" bind:value={friendPage.title} /></div>
						<div class="field"><label for="fp-desc">描述</label><input id="fp-desc" class="input" bind:value={friendPage.description} /></div>
					</div>
					<div class="switch-row"><span>显示自定义内容</span><label class="switch"><input type="checkbox" bind:checked={friendPage.showCustomContent} /><span></span></label></div>
					<div class="switch-row"><span>显示评论区</span><label class="switch"><input type="checkbox" bind:checked={friendPage.showComment} /><span></span></label></div>
					<div class="switch-row"><span>随机排序</span><label class="switch"><input type="checkbox" bind:checked={friendPage.randomizeSort} /><span></span></label></div>
				</div>
			{/if}
			<button class="btn btn-primary" onclick={() => void saveFriends()} disabled={saving}>保存友链配置</button>
		{:else if tab === "__advanced"}
			<div class="card">
				<h3>高级文本编辑</h3>
				<div class="muted small" style="margin-bottom: 12px;">对未纳入表单的配置做带语法检查的编辑，校验失败会自动回滚，不会破坏原文件。</div>
				<div class="btn-row" style="margin-bottom: 12px;">
					{#each configFileList as f}
						<button class="btn btn-sm" class:btn-primary={rawFile === f} onclick={() => void openRaw(f)}>{f}</button>
					{/each}
				</div>
				{#if rawFile}
					<textarea class="textarea" style="min-height: 420px; font-family: Consolas, monospace;" bind:value={rawText}></textarea>
					<div style="margin-top: 10px;"><button class="btn btn-primary" onclick={() => void saveRaw()} disabled={saving}>保存 {rawFile}</button></div>
				{/if}
			</div>
		{:else if current}
			<div class="card">
				<div class="flex" style="margin-bottom: 12px;">
					<h3 style="margin: 0;">{current.label}</h3>
					<div class="spacer"></div>
					<input class="input" style="max-width: 220px;" placeholder="搜索配置项" bind:value={search} />
				</div>
				{#if current.description}<div class="muted small" style="margin-bottom: 12px;">{current.description}</div>{/if}
				{#if !loaded}<div class="loading">正在读取当前配置…</div>
				{:else}
					<div class="form-grid">
						{#each visibleFields as f}
							{#if f.type === "boolean"}
								<div class="switch-row" style="grid-column: 1 / -1;">
									<div><div>{f.label}</div>{#if f.help}<div class="help">{f.help}</div>{/if}</div>
									<label class="switch"><input type="checkbox" checked={!!values[f.key]} onchange={(e) => (values[f.key] = e.currentTarget.checked)} /><span></span></label>
								</div>
						{:else if f.type === "object-list"}
							<div class="field" style="grid-column: 1 / -1;">
								<label>{f.label}</label>
								{#if f.help}<div class="help" style="margin-bottom: 10px;">{f.help}</div>{/if}
								{#each listOf(f.key) as item, i}
									<div class="object-item">
										<div class="row">
											{#each f.itemFields ?? [] as sub}
												{#if sub.type === "boolean"}
													<label class="small" style="display: flex; align-items: center; gap: 6px;">
														<input type="checkbox" checked={!!item[sub.key]} onchange={(e) => setItem(f.key, i, sub.key, e.currentTarget.checked)} />
														{sub.label}
													</label>
												{:else}
													<div>
														<div class="small muted" style="margin-bottom: 4px;">{sub.label}</div>
														<input class="input" value={String(item[sub.key] ?? "")} oninput={(e) => setItem(f.key, i, sub.key, e.currentTarget.value)} placeholder={sub.label} />
													</div>
												{/if}
											{/each}
										</div>
										<div class="flex" style="margin-top: 8px;">
											<span class="small muted"># {i + 1}</span>
											<div class="spacer"></div>
											<button class="btn btn-sm btn-ghost" onclick={() => moveItem(f.key, i, -1)}>上移</button>
											<button class="btn btn-sm btn-ghost" onclick={() => moveItem(f.key, i, 1)}>下移</button>
											<button class="btn btn-sm btn-danger" onclick={() => (values[f.key] = listOf(f.key).filter((_, n) => n !== i))}>删除</button>
										</div>
									</div>
								{/each}
								<button class="btn btn-sm" onclick={() => (values[f.key] = [...listOf(f.key), blankItem(f)])}>＋ 添加一项</button>
							</div>
						{:else}
							<div class="field">
								<label for={f.key}>{f.label}</label>
								{#if f.type === "select"}
										<select id={f.key} class="select" value={String(values[f.key] ?? "")} onchange={(e) => (values[f.key] = e.currentTarget.value)}>
											{#each f.options ?? [] as o}<option value={o.value}>{o.label}</option>{/each}
										</select>
									{:else if f.type === "text"}
										<textarea id={f.key} class="textarea" value={String(values[f.key] ?? "")} oninput={(e) => (values[f.key] = e.currentTarget.value)}></textarea>
									{:else if f.type === "number"}
										<input id={f.key} class="input" type="number" min={f.min} max={f.max} step={f.step ?? 1} value={Number(values[f.key] ?? 0)} oninput={(e) => (values[f.key] = Number(e.currentTarget.value))} />
									{:else if f.type === "color-hue"}
										<div class="hue-row">
											<input type="range" min="0" max="360" step="1" value={Number(values[f.key] ?? 0)} oninput={(e) => (values[f.key] = Number(e.currentTarget.value))} />
											<div class="hue-preview" style="background: hsl({Number(values[f.key] ?? 0)}, 70%, 55%);"></div>
											<span class="small muted">{values[f.key]}</span>
										</div>
							{:else if f.type === "string[]"}
								<input id={f.key} class="input" value={(values[f.key] as string[] ?? []).join(", ")} oninput={(e) => (values[f.key] = e.currentTarget.value.split(",").map((s) => s.trim()).filter(Boolean))} placeholder="用逗号分隔" />
							{:else if f.type === "lines"}
								<textarea id={f.key} class="textarea" style="min-height: 100px;" value={(values[f.key] as string[] ?? []).join("\n")} oninput={(e) => (values[f.key] = e.currentTarget.value.split("\n").map((s) => s.trim()).filter(Boolean))} placeholder="每行一项"></textarea>
							{:else if f.type === "image"}
								<div class="flex">
									<input id={f.key} class="input" value={String(values[f.key] ?? "")} oninput={(e) => (values[f.key] = e.currentTarget.value)} placeholder="/uploads/xxx.png 或远程 URL" />
									<button class="btn btn-sm" onclick={() => void uploadForField(f.key)}>上传</button>
								</div>
							{:else}
								<input id={f.key} class="input" value={String(values[f.key] ?? "")} oninput={(e) => (values[f.key] = e.currentTarget.value)} />
							{/if}
									{#if f.help}<div class="help">{f.help}</div>{/if}
								</div>
							{/if}
						{/each}
					</div>
					<button class="btn btn-primary" onclick={() => void saveGroup()} disabled={saving}>{saving ? "保存中…" : "保存本组设置"}</button>
				{/if}
			</div>
		{/if}

		{#if diffs.length && diffs.some((d) => d.diff)}
			<div class="card">
				<h3>本次变更（保存后显示）</h3>
				{#each diffs as d}
					{#if d.diff}<div class="small muted" style="margin: 8px 0 4px;">{d.file}</div><div class="diff">{d.diff}</div>{/if}
				{/each}
			</div>
		{/if}
	</div>
</div>
