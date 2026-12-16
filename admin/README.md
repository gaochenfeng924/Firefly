# Firefly 管理助手（admin/）

独立的 Electron 桌面小软件，用于图形化管理 Firefly 博客。它与根目录的 Astro 博客是**同一个 Git 仓库里的两个独立项目**：

- 根目录：博客项目，构建/部署方式不变。
- `admin/`：独立 `package.json`、独立 `pnpm-lock.yaml`，不加入根依赖、不参与 Astro / Pagefind 构建。

## 使用方式（0 代码）

1. 双击安装后的「Firefly 管理助手」或运行便携版 exe。
2. 首次启动点击「选择博客文件夹」，选中 Firefly 博客根目录（需含 `package.json`、`astro.config.mjs`、`src/config/siteConfig.ts`、`src/content/posts`）。
3. 之后可直接用左侧导航管理：仪表盘、文章、动态、单页、媒体库、站点设置、预览与发布。
4. 「预览与发布」页可一键安装依赖、启动/停止 `pnpm dev`、**在软件内嵌面板中预览修改后的页面**、运行 `pnpm build`、查看 git 变更、提交并推送。推送后由仓库既有的 Cloudflare / GitHub Actions 自动部署。

软件需要系统已安装 Node.js ≥ 22 与 pnpm 9.14.4 才能运行博客命令；欢迎页会检测环境并给出中文指引。

## 内嵌预览（推送前看效果）

- 点「启动」后主进程运行 `pnpm dev --host 127.0.0.1`，从 Astro 输出里解析**真实监听端口**（4321 被占用自动递增也能识别），并用本地 HTTP 探测确认服务就绪，就绪后自动把页面加载进内嵌 webview。
- 工具栏支持：输入路径回车前往（如 `/posts/文章名/`）、刷新、切换桌面/390px 手机宽度、在系统浏览器打开当前地址。
- 文章编辑器右上「保存并预览」会先保存，再跳到预览页并自动打开该文章地址；预览读取的是磁盘文件，未保存的编辑不会显示。
- 预览是纯便捷入口，**不强制绑定推送**：是否预览、何时提交推送完全由使用者决定。预览只在本机跑 dev server，不改动线上任何配置或文件。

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
