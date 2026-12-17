# Firefly 管理助手（admin/）

独立的 Electron 桌面小软件，用于图形化管理 Firefly 博客。它与根目录的 Astro 博客是**同一个 Git 仓库里的两个独立项目**：

- 根目录：博客项目，构建/部署方式不变。
- `admin/`：独立 `package.json`、独立 `pnpm-lock.yaml`，不加入根依赖、不参与 Astro / Pagefind 构建。

## 使用方式（0 代码）

1. 双击安装后的「Firefly 管理助手」或运行便携版 exe。
2. 首次启动点击「选择博客文件夹」，选中 Firefly 博客根目录（需含 `package.json`、`astro.config.mjs`、`src/config/siteConfig.ts`、`src/content/posts`）。
3. 之后可直接用左侧导航管理：仪表盘、文章、动态、单页、媒体库、**图片与外观**、站点设置、预览与发布。
4. 「预览与发布」页可一键安装依赖、启动/停止 `pnpm dev`、**在软件内嵌面板中预览修改后的页面**、运行 `pnpm build`、查看 git 变更、**放弃未提交的修改**、提交并推送。推送后由仓库既有的 Cloudflare / GitHub Actions 自动部署。

软件需要系统已安装 Node.js ≥ 22 与 pnpm 9.14.4 才能运行博客命令；欢迎页会检测环境并给出中文指引。

## 图片与外观（拖拽换图）

左侧「图片与外观」页把站点里所有常用图片位列成卡片：头像、导航栏 Logo、桌面/移动端壁纸、封面回退图、侧边栏广告图、支付宝/微信收款码。

- **把电脑上的图片直接拖到卡片或某张缩略图上**即可上传并自动写入对应配置；也可点「选择图片」，或「从媒体库选择」复用之前传过的图。
- 图片存到 `public/uploads`（路径形如 `/uploads/xxx.png`），不覆盖仓库自带示例图；壁纸类卡片支持多张，可逐张替换、追加、删除。
- 站点设置里新增大量分组：壁纸与主页横幅（横幅标题/副标题/打字机/轮播/遮罩等）、技术栈与社交链接（可增删排序）、侧边栏布局、文章封面、字体、页脚、相册、许可、樱花特效、代码块、图表、看板娘、打赏设置等；`techStack`、`links`、`methods` 这类列表用可视化条目编辑，保存时整体写回并做 AST 校验。
- 少数含嵌套/函数逻辑的配置（`albums`、侧边栏组件列表、`FooterConfig.html` 等）仍走「站点设置 → 高级文本编辑」，带语法检查与失败回滚。

## 内嵌预览（推送前看效果）

- 点「启动」后主进程运行 `pnpm dev --host 127.0.0.1`，从 Astro 输出里解析**真实监听端口**（4321 被占用自动递增也能识别），并用本地 HTTP 探测确认服务就绪，就绪后自动把页面加载进内嵌 webview。
- 工具栏支持：输入路径回车前往（如 `/posts/文章名/`）、刷新、切换桌面/390px 手机宽度、在系统浏览器打开当前地址。
- 文章编辑器右上「保存并预览」会先保存，再跳到预览页并自动打开该文章地址；预览读取的是磁盘文件，未保存的编辑不会显示。
- 预览是纯便捷入口，**不强制绑定推送**：是否预览、何时提交推送完全由使用者决定。预览只在本机跑 dev server，不改动线上任何配置或文件。

## 放弃修改（取消本次改动）

在「预览与发布 → Git 变更」中，表格每行可勾选，表头可全选：

- 「放弃选中修改」/「放弃全部修改」会把勾选的文件还原到**上次提交**的状态：已有文件恢复原内容，本次新增（含误上传的图片、已暂存的新文件）会被删除。
- 操作前会弹出确认框，逐条列出受影响的文件与状态；**确认后不可恢复**，请谨慎使用。
- 只处理 `git status` 中实际出现的路径，不使用 `reset --hard` / `clean -fd`，因此不会误删 `.gitignore` 或 exclude 排除的文件（如 `.workbuddy/`、交接文档），也不会影响线上站点。
- 适合「预览后发现改错了」的场景：放弃后若 dev server 仍在运行，内嵌预览会自动反映恢复后的内容。

## 开发

```bash
cd admin
pnpm install
pnpm dev        # electron-vite dev，打开开发窗口
pnpm typecheck  # tsc --noEmit + svelte-check
pnpm test       # vitest 服务层测试（临时夹具，不污染真实仓库）
pnpm build      # electron-vite build -> out/
pnpm dist       # electron-builder -> release/（Windows NSIS + portable）
```

对真实仓库做只读回归（可选）：

```bash
FIREFLY_BLOG_ROOT="E:/Program Files/Firefly/Firefly" pnpm test
```

## 结构

```text
src/main/          主进程：窗口、IPC、服务层（纯 Node，可测试）
  services/        项目/内容/媒体/配置/Git/子进程
    config/         schema（中文表单字段）、reader（jiti + AST 降级）、writer（ts-morph AST 写入 + 校验回滚）
src/preload/       contextBridge 白名单 window.firefly.*
src/renderer/      Svelte 5 界面（欢迎页、各管理页、schema 驱动设置表单）
tests/             vitest 测试与最小博客夹具
resources/         应用图标
```

## 安全与数据

- 所有文件操作限定在用户选定的博客根目录内，路径经 `resolveInside` 校验，拒绝 `..`、绝对路径与符号链接逃逸。
- 配置写入先用 `ts-morph` 在内存中改文本、写临时文件重新解析验证，通过后才原子替换；失败自动回滚，不留半成品。
- IPC 统一返回 `{ ok, data } | { ok: false, error }`，UI 以中文提示展示错误。
- 不上传任何数据；软件自身只把「最近项目 / 上次项目」存在系统 userData 目录，不往博客目录写额外元数据。
- 未纳入表单的配置可用「站点设置 → 高级文本编辑」处理（带语法检查，失败回滚）。

## 打包产物

`pnpm dist` 生成 `release/` 下的 Windows 安装包（NSIS）与便携版 exe。未签名 exe 可能触发杀毒软件提示，属正常现象。
