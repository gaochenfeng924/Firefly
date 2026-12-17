<script lang="ts">
	import { onMount } from "svelte";
	import { ipc, type ProjectInfo } from "./lib/ipc";
	import { appState, clearLogs, pushLog, showError, type LogLine } from "./lib/stores.svelte";
	import Dashboard from "./pages/Dashboard.svelte";
	import DynamicEditor from "./pages/DynamicEditor.svelte";
	import DynamicList from "./pages/DynamicList.svelte";
	import FileBrowser from "./pages/FileBrowser.svelte";
	import ImageManager from "./pages/ImageManager.svelte";
	import MediaLibrary from "./pages/MediaLibrary.svelte";
	import PostEditor from "./pages/PostEditor.svelte";
	import PostsList from "./pages/PostsList.svelte";
	import PublishPage from "./pages/PublishPage.svelte";
	import SettingsPage from "./pages/SettingsPage.svelte";
	import SpecsManager from "./pages/SpecsManager.svelte";
	import Welcome from "./pages/Welcome.svelte";

	let editingPost = $state<string | null>(null);
	let editingDynamic = $state<string | null>(null);
	let showLogs = $state(false);
	let starting = $state(true);
	let fileSlot = $state<string | null>(null);
	let filesFrom = $state("images");

	const NAV = [
		{ id: "dashboard", label: "仪表盘", icon: "▤" },
		{ id: "posts", label: "文章管理", icon: "✎" },
		{ id: "dynamics", label: "动态管理", icon: "◷" },
		{ id: "specs", label: "单页管理", icon: "▣" },
		{ id: "media", label: "媒体库", icon: "▧" },
		{ id: "images", label: "图片与外观", icon: "◈" },
		{ id: "settings", label: "站点设置", icon: "⚙" },
		{ id: "publish", label: "预览与发布", icon: "⇧" },
	];

	onMount(() => {
		const offLog = window.firefly.on("process:log", (p) => {
			pushLog(p as LogLine);
			showLogs = true;
		});
		const offProject = window.firefly.on("project:changed", (p) => {
			appState.project = p as ProjectInfo;
		});
		void (async () => {
			try {
				const cur = await ipc<ProjectInfo | null>((a) => a.project.current());
				if (cur) appState.project = cur;
			} catch (e) {
				showError(e);
			} finally {
				starting = false;
			}
		})();
		return () => { offLog(); offProject(); };
	});

	function navigate(id: string) {
		appState.page = id;
		editingPost = null;
		editingDynamic = null;
	}

	function openPostEditor(slug: string | null) {
		editingPost = slug ?? "new";
		appState.page = "posts";
	}
	function openDynamicEditor(slug: string | null) {
		editingDynamic = slug ?? "new";
		appState.page = "dynamics";
	}
	function onProjectOpened(p: ProjectInfo) {
		appState.project = p;
		navigate("dashboard");
	}
	function previewPost(slug: string) {
		appState.previewPath = `/posts/${slug}/`;
		navigate("publish");
	}
	function switchProject() {
		appState.project = null;
		navigate("dashboard");
	}
	/** 打开文件夹式图片页表；slot 为 null 时是「全部文件」视图 */
	function openFiles(slot: string | null) {
		filesFrom = appState.page === "files" ? "images" : appState.page;
		fileSlot = slot;
		appState.page = "files";
		editingPost = null;
		editingDynamic = null;
	}
	function closeFiles() {
		navigate(filesFrom === "files" ? "images" : filesFrom);
	}
</script>

{#if starting}
	<div class="loading">正在启动…</div>
{:else if !appState.project}
	<Welcome {onProjectOpened} />
{:else}
	<div class="app-shell">
		<div class="topbar">
			<div class="brand">Firefly 管理助手</div>
			<button class="project-chip" onclick={switchProject} title="点击切换博客文件夹">
				<span>📁</span>
				<span class="path">{appState.project.name} · {appState.project.root}</span>
			</button>
			<span class="badge">{appState.project.branch || "非 git 仓库"}</span>
			<div class="spacer"></div>
			<span class="badge {appState.project.hasNodeModules ? 'ok' : 'warn'}">
				{appState.project.hasNodeModules ? "依赖已安装" : "依赖未安装"}
			</span>
			<button class="btn btn-sm btn-ghost" onclick={() => (showLogs = !showLogs)}>日志</button>
		</div>
		<div class="body-row">
			<aside class="sidebar">
				<div class="nav-group-title">管理</div>
				{#each NAV as item}
					<button
						class="nav-item"
						class:active={appState.page === item.id || (appState.page === "files" && item.id === "images")}
						onclick={() => navigate(item.id)}
					>
						<span>{item.icon}</span><span>{item.label}</span>
					</button>
				{/each}
				<div class="nav-group-title">当前项目</div>
				<div class="muted small" style="padding: 0 12px; word-break: break-all;">
					{appState.project.root}
				</div>
			</aside>
			<div class="main">
				<div class="content">
					{#if appState.page === "dashboard"}
						<Dashboard onNewPost={() => openPostEditor(null)} onNewDynamic={() => openDynamicEditor(null)} onNavigate={navigate} />
					{:else if appState.page === "posts"}
						{#if editingPost}
							<PostEditor slug={editingPost === "new" ? null : editingPost} onBack={() => (editingPost = null)} onPreview={previewPost} />
						{:else}
							<PostsList onEdit={openPostEditor} />
						{/if}
					{:else if appState.page === "dynamics"}
						{#if editingDynamic}
							<DynamicEditor slug={editingDynamic === "new" ? null : editingDynamic} onBack={() => (editingDynamic = null)} />
						{:else}
							<DynamicList onEdit={openDynamicEditor} />
						{/if}
					{:else if appState.page === "specs"}
						<SpecsManager />
					{:else if appState.page === "media"}
						<MediaLibrary />
					{:else if appState.page === "images"}
						<ImageManager onOpenFiles={openFiles} />
					{:else if appState.page === "files"}
						<FileBrowser initialSlot={fileSlot} onClose={closeFiles} />
					{:else if appState.page === "settings"}
						<SettingsPage />
					{:else if appState.page === "publish"}
						<PublishPage onOpenFiles={openFiles} />
					{/if}
				</div>
				{#if showLogs}
					<div class="log-panel">
						<div class="head">
							<strong>日志</strong>
							<span>{appState.logs.length} 行</span>
							<div class="spacer"></div>
							<button class="btn btn-sm btn-ghost" onclick={() => navigator.clipboard.writeText(appState.logs.map((l) => l.text).join(""))}>复制</button>
							<button class="btn btn-sm btn-ghost" onclick={clearLogs}>清空</button>
							<button class="btn btn-sm btn-ghost" onclick={() => (showLogs = false)}>收起</button>
						</div>
						<div class="log-body">
							{#each appState.logs as line}
								<div class="log-line {line.stream}">{line.text}</div>
							{/each}
						</div>
					</div>
				{/if}
			</div>
		</div>
		{#if appState.toast}
			<div class="toast {appState.toast.kind}">{appState.toast.message}</div>
		{/if}
	</div>
{/if}
