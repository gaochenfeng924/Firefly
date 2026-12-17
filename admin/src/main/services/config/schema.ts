/** 站点设置表单的字段 schema（中文标签 + 说明 + 校验 + 目标文件） */

export type FieldType =
	| "string"
	| "text"
	| "boolean"
	| "number"
	| "select"
	| "color-hue"
	| "string[]"
	| "lines"
	| "image"
	| "object-list";

export interface ItemField {
	key: string;
	label: string;
	type: "string" | "text" | "boolean" | "number" | "image";
	help?: string;
}

export interface ConfigField {
	key: string;
	path: (string | number)[];
	label: string;
	type: FieldType;
	file: string;
	exportName: string;
	help?: string;
	default?: unknown;
	options?: { value: string; label: string }[];
	min?: number;
	max?: number;
	step?: number;
	/** object-list 类型里每个条目的字段定义 */
	itemFields?: ItemField[];
}

export interface ConfigGroup {
	id: string;
	label: string;
	description?: string;
	fields: ConfigField[];
}

const CFG = "src/config/";

/** 以紧凑元组定义字段：[path, label, type, help?, extra?] */
type FieldTuple = [
	path: (string | number)[],
	label: string,
	type: FieldType,
	helpOrExtra?: string | Partial<ConfigField>,
	extra?: Partial<ConfigField>,
];

function group(
	id: string,
	label: string,
	file: string,
	exportName: string,
	rows: FieldTuple[],
	description?: string,
): ConfigGroup {
	return {
		id,
		label,
		description,
		fields: rows.map(([p, l, t, helpOrExtra, extra]) => ({
			key: `${exportName}.${p.join(".")}`,
			path: p,
			label: l,
			type: t,
			file: CFG + file,
			exportName,
			...(typeof helpOrExtra === "string" ? { help: helpOrExtra } : helpOrExtra),
			...extra,
		})),
	};
}

const select = (...values: string[]) => values.map((v) => ({ value: v, label: v }));

export const CONFIG_GROUPS: ConfigGroup[] = [
	group("site-basic", "站点基础", "siteConfig.ts", "siteConfig", [
		[["title"], "站点标题", "string", "显示在浏览器标签与导航栏的名称"],
		[["subtitle"], "站点副标题", "string"],
		[["description"], "站点描述", "text", "用于 SEO 与分享卡片"],
		[["keywords"], "站点关键词", "string[]", "按回车添加，用于 SEO"],
		[["site_url"], "站点地址", "string", "完整 URL，例如 https://example.com"],
		[["siteStartDate"], "站点创建日期", "string", "格式 YYYY-MM-DD，用于计算运行天数"],
		[["timezone"], "站点时区", "string", "IANA 时区，例如 Asia/Shanghai"],
		[["pageWidth"], "页面宽度", "number", "单位 rem，数值越大内容区越宽", { min: 40, max: 200, step: 1 }],
		[["themeColor", "hue"], "主题色相", "color-hue", "0–360，例如红色 0、青色 200", { min: 0, max: 360, step: 1 }],
		[["themeColor", "defaultMode"], "默认明暗模式", "select", undefined, { options: select("light", "dark", "system") }],
		[["card", "border"], "卡片边框与阴影", "boolean"],
		[["card", "followTheme"], "卡片风格跟随主题色", "boolean"],
		[["categoryBar"], "首页分类快捷导航", "boolean"],
		[["foldArticle"], "归档页折叠非最新年份", "boolean"],
	]),
	group("pages", "页面开关", "siteConfig.ts", "siteConfig", [
		[["pages", "friends"], "友链页", "boolean"],
		[["pages", "sponsor"], "打赏页", "boolean"],
		[["pages", "guestbook"], "留言板", "boolean"],
		[["pages", "bangumi"], "番组计划", "boolean"],
		[["pages", "gallery"], "相册", "boolean"],
		[["pages", "anime"], "追番", "boolean"],
		[["pages", "dynamic"], "动态", "boolean"],
	], "关闭后对应页面返回 404，并自动隐藏导航菜单项"),
	group("navbar", "导航栏", "siteConfig.ts", "siteConfig", [
		[["navbar", "title"], "导航栏标题", "string"],
		[["navbar", "logo", "value"], "Logo 图片路径", "image", "public 目录以 / 开头，src 目录不以 / 开头"],
		[["navbar", "logo", "alt"], "Logo 替代文字", "string"],
		[["navbar", "widthFull"], "全宽导航栏", "boolean"],
		[["navbar", "menuAlign"], "菜单对齐", "select", undefined, { options: select("left", "center") }],
		[["navbar", "followTheme"], "图标标题跟随主题色", "boolean"],
		[["navbar", "stickyNavbar"], "固定在顶部", "boolean"],
	]),
	group("post-settings", "文章与列表", "siteConfig.ts", "siteConfig", [
		[["postListLayout", "defaultMode"], "列表默认布局", "select", undefined, { options: select("list", "grid") }],
		[["postListLayout", "mobileDefaultMode"], "移动端布局", "select", undefined, { options: select("list", "grid") }],
		[["postListLayout", "descriptionLines"], "简介显示行数", "number", "0 表示不截断", { min: 0, max: 10 }],
		[["postListLayout", "showStatsIcons"], "统计信息显示图标", "boolean"],
		[["postListLayout", "tagsPosition"], "标签位置", "select", undefined, { options: select("meta", "bottom") }],
		[["postListLayout", "meta", "showPublished"], "元数据显示日期", "boolean"],
		[["postListLayout", "meta", "showCategory"], "元数据显示分类", "boolean"],
		[["postListLayout", "meta", "showTags"], "元数据显示标签", "boolean"],
		[["postListLayout", "meta", "tagCount"], "标签数量", "number", "0 表示不限制", { min: 0, max: 30 }],
		[["postListLayout", "meta", "showWords"], "元数据显示字数", "boolean"],
		[["postListLayout", "meta", "showReadingTime"], "元数据显示阅读时间", "boolean"],
		[["postListLayout", "stats", "showPublished"], "底部统计显示日期", "boolean"],
		[["postListLayout", "stats", "showWords"], "底部统计显示字数", "boolean"],
		[["postListLayout", "stats", "showReadingTime"], "底部统计显示阅读时间", "boolean"],
		[["postListLayout", "grid", "masonry"], "网格瀑布流", "boolean"],
		[["postListLayout", "grid", "columnWidth"], "网格卡片最小宽度", "number", "单位 px", { min: 200, max: 800 }],
		[["post", "rehypeCallouts", "theme"], "提醒框主题", "select", undefined, { options: select("github", "obsidian", "vitepress", "docusaurus") }],
		[["post", "rehypeCallouts", "enablePythonMarkdownAdmonitions"], "兼容 Python-Markdown 提醒框", "boolean"],
		[["post", "showLastModified"], "显示上次编辑时间", "boolean"],
		[["post", "outdatedThreshold"], "文章过期阈值（天）", "number", { min: 1, max: 3650 }],
		[["post", "sharePoster"], "开启分享海报", "boolean"],
		[["post", "generateOgImages"], "生成 OpenGraph 图片", "boolean", "开启后构建明显变慢"],
		[["pagination", "postsPerPage"], "每页文章数", "number", { min: 1, max: 100 }],
	]),
	group("profile", "个人资料", "profileConfig.ts", "profileConfig", [
		[["avatar"], "头像", "image", "public 目录以 / 开头，src 目录不以 / 开头"],
		[["name"], "名字", "string"],
		[["bio"], "个人签名", "string"],
	]),
	group("announcement", "公告", "announcementConfig.ts", "announcementConfig", [
		[["title"], "公告标题", "string"],
		[["content"], "公告内容", "text"],
		[["closable"], "允许用户关闭", "boolean"],
		[["link", "enable"], "启用公告链接", "boolean"],
		[["link", "text"], "链接文字", "string"],
		[["link", "url"], "链接地址", "string"],
		[["link", "external"], "外部链接", "boolean"],
	]),
	group("comment", "评论系统", "commentConfig.ts", "commentConfig", [
		[["type"], "评论系统", "select", "none 表示不启用评论", { options: select("none", "twikoo", "waline", "giscus", "disqus", "artalk") }],
		[["twikoo", "envId"], "Twikoo 环境 ID", "string"],
		[["twikoo", "lang"], "Twikoo 语言", "string"],
		[["twikoo", "jsUrl"], "Twikoo JS 地址", "string"],
		[["twikoo", "visitorCount"], "Twikoo 访问量统计", "boolean"],
		[["waline", "serverURL"], "Waline 服务地址", "string"],
		[["waline", "lang"], "Waline 语言", "string"],
		[["waline", "login"], "Waline 登录模式", "select", undefined, { options: select("enable", "force", "disable") }],
		[["artalk", "server"], "Artalk 服务地址", "string"],
		[["giscus", "repo"], "Giscus 仓库", "string"],
		[["giscus", "repoId"], "Giscus 仓库 ID", "string"],
		[["giscus", "category"], "Giscus 分类", "string"],
		[["giscus", "categoryId"], "Giscus 分类 ID", "string"],
	]),
	group("analytics", "访问统计", "analyticsConfig.ts", "analyticsConfig", [
		[["googleAnalyticsId"], "Google Analytics ID", "string"],
		[["microsoftClarityId"], "Microsoft Clarity ID", "string"],
		[["umamiAnalytics", "websiteId"], "Umami Website ID", "string"],
		[["umamiAnalytics", "scriptUrl"], "Umami 脚本地址", "string"],
		[["umamiAnalytics", "trackOutboundLinks"], "追踪出站链接", "boolean"],
		[["umamiAnalytics", "collectWebVitals"], "收集性能指标", "boolean"],
		[["umamiAnalytics", "replays", "enabled"], "启用会话回放", "boolean"],
		[["umamiAnalytics", "replays", "sampleRate"], "回放采样率", "number", "0–1", { min: 0, max: 1, step: 0.05 }],
		[["la51Analytics", "Id"], "51la 统计 ID", "string"],
		[["la51Analytics", "sdkUrl"], "51la SDK 地址", "string"],
		[["la51Analytics", "autoTrack"], "51la 事件分析", "boolean"],
	]),
	group("music", "音乐播放器", "musicConfig.ts", "musicPlayerConfig", [
		[["showInNavbar"], "导航栏显示入口", "boolean"],
		[["showInSidebar"], "侧边栏显示组件", "boolean"],
		[["mode"], "播放源", "select", undefined, { options: select("meting", "local") }],
		[["volume"], "默认音量", "number", "0–1", { min: 0, max: 1, step: 0.05 }],
		[["playMode"], "播放模式", "select", undefined, { options: select("list", "one", "random") }],
		[["showLyrics"], "显示歌词", "boolean"],
		[["meting", "api"], "Meting API 地址", "string"],
		[["meting", "server"], "音乐平台", "string"],
		[["meting", "type"], "资源类型", "string"],
		[["meting", "id"], "歌单/单曲 ID", "string"],
	]),
	group("dynamic", "动态页面", "dynamicConfig.ts", "dynamicConfig", [
		[["title"], "页面标题", "string", "留空使用默认翻译"],
		[["description"], "页面描述", "string"],
		[["showComment"], "启用动态评论", "boolean"],
		[["itemsPerPage"], "每页动态数", "number", { min: 1, max: 100 }],
		[["apiUrl"], "动态数据地址", "string"],
		[["memos", "enable"], "启用 Memos 数据源", "boolean"],
		[["memos", "apiUrl"], "Memos 实例地址", "string"],
		[["memos", "parent"], "Memos 用户标识", "string"],
	]),
	group("friends-page", "友链页面", "friendsConfig.ts", "friendsPageConfig", [
		[["title"], "页面标题", "string", "留空使用默认翻译"],
		[["description"], "页面描述", "string"],
		[["showCustomContent"], "显示自定义内容", "boolean"],
		[["showComment"], "显示评论区", "boolean"],
		[["randomizeSort"], "随机排序", "boolean"],
	]),
	group("appearance", "外观设置面板", "displaySettingsConfig.ts", "displaySettingsConfig", [
		[["themeColorSwitchable"], "主题色选择器", "boolean"],
		[["layoutSwitchable"], "文章列表布局切换", "boolean"],
		[["cardBorderSwitchable"], "卡片边框开关", "boolean"],
		[["cardFollowThemeSwitchable"], "卡片跟随主题色开关", "boolean"],
		[["wallpaperModeSwitchable"], "壁纸模式切换", "boolean"],
		[["wavesSwitchable"], "水波纹动画", "boolean"],
		[["gradientSwitchable"], "渐变过渡", "boolean"],
		[["bannerTitleSwitchable"], "横幅标题", "boolean"],
		[["bannerCarouselSwitchable"], "壁纸轮播", "boolean"],
		[["sakuraSwitchable"], "樱花特效", "boolean"],
	], "控制站点前台「显示设置」面板中哪些开关对用户可见"),

	// ---------- 主页图片 / 壁纸 / 横幅 ----------
	group("wallpaper", "壁纸与主页横幅", "backgroundWallpaper.ts", "backgroundWallpaper", [
		[["mode"], "壁纸模式", "select", undefined, { options: select("banner", "fullscreen", "overlay", "none") }],
		[["playerEnable"], "启用背景视频按钮", "boolean"],
		[["src", "desktop"], "桌面壁纸路径列表", "lines", "每行一个路径，可填远程 URL、public 路径或 src 相对路径；图片上传请用「图片与外观」页", { default: [] }],
		[["src", "mobile"], "移动端壁纸路径列表", "lines", "每行一个路径", { default: [] }],
		[["src", "playerUrl"], "背景视频地址列表", "lines", "每行一个视频地址", { default: [] }],
		[["common", "dimOpacity"], "壁纸遮罩暗度", "number", "0–1，越大越暗", { min: 0, max: 1, step: 0.01 }],
		[["common", "playerMode"], "多视频播放模式", "select", undefined, { options: select("order", "random") }],
		[["common", "homeText", "enable"], "启用横幅文字", "boolean"],
		[["common", "homeText", "title"], "横幅主标题", "string"],
		[["common", "homeText", "titleSize"], "主标题字号", "string", "CSS 字号，如 4.5rem"],
		[["common", "homeText", "subtitle"], "横幅副标题", "lines", "每行一条；打字机开启时循环显示，关闭时随机显示一条", { default: [] }],
		[["common", "homeText", "subtitleSize"], "副标题字号", "string"],
		[["common", "homeText", "typewriter", "enable"], "打字机效果", "boolean"],
		[["common", "homeText", "typewriter", "speed"], "打字速度（毫秒）", "number", { min: 10, max: 1000 }],
		[["common", "homeText", "typewriter", "deleteSpeed"], "删除速度（毫秒）", "number", { min: 10, max: 1000 }],
		[["common", "homeText", "typewriter", "pauseTime"], "停顿时间（毫秒）", "number", { min: 0, max: 20000 }],
		[["common", "postInfo", "mode"], "文章横幅信息", "select", undefined, { options: select("description", "meta") }],
		[["common", "navbar", "transparentMode"], "导航栏透明模式", "select", undefined, { options: select("semi", "full", "semifull") }],
		[["common", "navbar", "enableBlur"], "导航栏毛玻璃", "boolean"],
		[["common", "navbar", "blur"], "毛玻璃模糊度", "number", { min: 0, max: 40 }],
		[["common", "waves", "enable", "desktop"], "桌面端水波纹", "boolean"],
		[["common", "waves", "enable", "mobile"], "移动端水波纹", "boolean"],
		[["common", "gradient", "enable", "desktop"], "桌面端渐变过渡", "boolean"],
		[["common", "gradient", "enable", "mobile"], "移动端渐变过渡", "boolean"],
		[["common", "gradient", "height"], "渐变高度", "string", "如 10%"],
		[["common", "carousel", "enable"], "启用壁纸轮播", "boolean"],
		[["common", "carousel", "interval"], "轮播间隔（毫秒）", "number", { min: 500, max: 60000 }],
		[["common", "carousel", "transitionEffect"], "轮播过渡效果", "select", undefined, { options: select("fade", "zoom", "slide", "kenburns") }],
		[["banner", "position"], "横幅图片位置", "string", "CSS object-position，如 center / 0% 20%"],
		[["overlay", "zIndex"], "覆盖层层级", "number"],
		[["overlay", "opacity"], "覆盖层壁纸透明度", "number", { min: 0, max: 1, step: 0.05 }],
		[["overlay", "blur"], "覆盖层背景模糊", "number", { min: 0, max: 40 }],
		[["overlay", "cardOpacity"], "覆盖层卡片透明度", "number", { min: 0, max: 1, step: 0.05 }],
		[["fullscreen", "position"], "全屏壁纸位置", "string"],
	], "主页背景图与横幅文字；图片文件本身在「图片与外观」页拖拽上传"),

	// ---------- 个人资料扩展：技术栈 / 链接 ----------
	group("profile-extra", "技术栈与社交链接", "profileConfig.ts", "profileConfig", [
		[["techStack"], "技术栈图标", "object-list", "图标代码可在 https://icones.js.org 查询，格式如 simple-icons:python", {
			itemFields: [
				{ key: "icon", label: "图标代码", type: "string" },
				{ key: "name", label: "名称", type: "string" },
			],
		}],
		[["links"], "社交链接", "object-list", "可增删排序，showName 控制是否显示名称", {
			itemFields: [
				{ key: "name", label: "名称", type: "string" },
				{ key: "icon", label: "图标代码", type: "string" },
				{ key: "url", label: "链接地址", type: "string" },
				{ key: "showName", label: "显示名称", type: "boolean" },
				{ key: "tooltip", label: "悬停提示", type: "string" },
			],
		}],
	]),

	// ---------- 侧边栏布局 ----------
	group("sidebar", "侧边栏布局", "sidebarConfig.ts", "sidebarLayoutConfig", [
		[["enable"], "启用侧边栏", "boolean"],
		[["position"], "侧边栏位置", "select", undefined, { options: select("left", "right", "both") }],
		[["tabletSidebar"], "平板端显示哪侧", "select", undefined, { options: select("left", "right") }],
		[["hideSidebarOnPostPage"], "文章页隐藏侧边栏", "boolean"],
		[["showBothSidebarsOnPostPage"], "文章页保持双侧栏", "boolean"],
	], "组件顺序与专属配置仍可用「高级文本编辑」修改"),

	// ---------- 文章封面 ----------
	group("cover", "文章封面", "coverImageConfig.ts", "coverImageConfig", [
		[["enableInPost"], "文章页显示封面", "boolean"],
		[["enableInPostOverlay"], "标题叠加在封面上", "boolean"],
		[["showLoading"], "封面加载动画", "boolean"],
		[["randomCoverImage", "enable"], "启用随机封面", "boolean"],
		[["randomCoverImage", "apis"], "随机封面 API 列表", "lines", "每行一个地址", { default: [] }],
		[["randomCoverImage", "fallback"], "封面回退图", "image"],
	]),

	// ---------- 字体 / 页脚 / 相册 / 许可 ----------
	group("font", "字体", "fontConfig.ts", "fontConfig", [
		[["enable"], "启用自定义字体", "boolean"],
		[["selected"], "启用的字体", "string[]", "字体名列表，逗号分隔，如 system, inter"],
		[["bannerTitleFont"], "横幅主标题字体", "string", "CSS 变量，如 --font-zen-maru-gothic"],
		[["bannerSubtitleFont"], "横幅副标题字体", "string"],
		[["navbarTitleFont"], "导航栏标题字体", "string"],
		[["codeFont"], "代码字体", "string"],
		[["subsetFonts", "--font-greatvibes", "extraChars"], "字体子集额外字符", "string"],
	]),
	group("footer", "页脚", "footerConfig.ts", "footerConfig", [
		[["enable"], "启用自定义页脚", "boolean"],
	], "页脚 HTML 内容在 src/config/FooterConfig.html 中，可用高级文本编辑修改"),
	group("gallery", "相册", "galleryConfig.ts", "galleryConfig", [
		[["columnWidth"], "相册列宽", "number", "单位 px", { min: 120, max: 800 }],
	], "相册条目含嵌套字段，请用「高级文本编辑」修改 albums"),
	group("license", "文章许可", "licenseConfig.ts", "licenseConfig", [
		[["enable"], "启用许可声明", "boolean"],
		[["name"], "许可名称", "string"],
		[["url"], "许可链接", "string"],
		[["icon"], "许可图标", "string"],
	]),

	// ---------- 特效与代码 ----------
	group("sakura", "樱花特效", "effectsConfig.ts", "sakuraConfig", [
		[["enable"], "启用樱花特效", "boolean"],
		[["sakuraNum"], "花瓣数量", "number", { min: 1, max: 100 }],
		[["limitTimes"], "循环次数", "number", "-1 表示无限", { min: -1, max: 1000 }],
		[["size", "min"], "最小尺寸", "number", { min: 0.1, max: 5, step: 0.1 }],
		[["size", "max"], "最大尺寸", "number", { min: 0.1, max: 5, step: 0.1 }],
		[["opacity", "min"], "最小透明度", "number", { min: 0, max: 1, step: 0.05 }],
		[["opacity", "max"], "最大透明度", "number", { min: 0, max: 1, step: 0.05 }],
		[["speed", "horizontal", "min"], "水平速度下限", "number", { step: 0.1 }],
		[["speed", "horizontal", "max"], "水平速度上限", "number", { step: 0.1 }],
		[["speed", "vertical", "min"], "垂直速度下限", "number", { step: 0.1 }],
		[["speed", "vertical", "max"], "垂直速度上限", "number", { step: 0.1 }],
		[["speed", "rotation"], "旋转速度", "number", { step: 0.01 }],
		[["speed", "fadeSpeed"], "淡出速度", "number", { step: 0.01 }],
		[["zIndex"], "特效层级", "number"],
	]),
	group("code", "代码块", "expressiveCodeConfig.ts", "expressiveCodeConfig", [
		[["darkTheme"], "深色主题", "string"],
		[["lightTheme"], "浅色主题", "string"],
		[["pluginCollapsible", "enable"], "启用长代码折叠", "boolean"],
		[["pluginCollapsible", "lineThreshold"], "折叠行数阈值", "number", { min: 1, max: 500 }],
		[["pluginCollapsible", "previewLines"], "折叠时预览行数", "number", { min: 1, max: 100 }],
		[["pluginCollapsible", "defaultCollapsed"], "默认折叠", "boolean"],
		[["pluginLanguageBadge", "enable"], "显示语言标签", "boolean"],
		[["pluginLanguageLogo", "enable"], "显示语言图标", "boolean"],
		[["pluginLanguageLogo", "color"], "语言图标配色", "select", undefined, { options: select("mono", "color") }],
		[["pluginLanguageLogo", "excludedLangs"], "排除语言", "string[]", "逗号分隔"],
	]),
	group("diagram", "图表渲染", "mermaidConfig.ts", "mermaidConfig", [
		[["lightTheme"], "Mermaid 浅色主题", "string"],
		[["darkTheme"], "Mermaid 深色主题", "string"],
	]),
	group("plantuml", "PlantUML", "plantumlConfig.ts", "plantumlConfig", [
		[["enable"], "启用 PlantUML", "boolean"],
		[["server"], "渲染服务地址", "string"],
		[["lightTheme"], "浅色主题", "string"],
		[["darkTheme"], "深色主题", "string"],
	]),

	// ---------- 看板娘 / 打赏 ----------
	group("pio-spine", "看板娘（Spine）", "pioConfig.ts", "spineModelConfig", [
		[["enable"], "启用 Spine 模型", "boolean"],
		[["model", "path"], "模型路径", "string"],
		[["model", "scale"], "缩放", "number", { step: 0.1 }],
		[["model", "x"], "X 偏移", "number"],
		[["model", "y"], "Y 偏移", "number"],
		[["position", "corner"], "显示位置", "string"],
		[["position", "offsetX"], "水平偏移", "number"],
		[["position", "offsetY"], "垂直偏移", "number"],
		[["size", "width"], "宽度", "number", { min: 50, max: 600 }],
		[["size", "height"], "高度", "number", { min: 50, max: 600 }],
		[["interactive", "enabled"], "启用互动", "boolean"],
		[["interactive", "messageDisplayTime"], "消息显示时长", "number"],
		[["interactive", "idleInterval"], "待机动画间隔", "number"],
		[["responsive", "hideOnMobile"], "移动端隐藏", "boolean"],
		[["responsive", "mobileBreakpoint"], "移动端断点", "number"],
		[["zIndex"], "层级", "number"],
		[["opacity"], "透明度", "number", { min: 0, max: 1, step: 0.05 }],
	]),
	group("pio-live2d", "看板娘（Live2D）", "pioConfig.ts", "live2dWidgetConfig", [
		[["enable"], "启用 Live2D 组件", "boolean"],
		[["position"], "显示位置", "string"],
		[["size", "width"], "宽度", "number", { min: 50, max: 600 }],
		[["size", "height"], "高度", "number", { min: 50, max: 600 }],
		[["primaryColor"], "主色", "string"],
		[["transitionDuration"], "切换动画时长", "number"],
		[["transitionType"], "切换动画类型", "string"],
		[["tips", "enable"], "启用提示语", "boolean"],
		[["tips", "duration"], "提示显示时长", "number"],
		[["tips", "interval"], "提示间隔", "number"],
		[["responsive", "hideOnMobile"], "移动端隐藏", "boolean"],
		[["responsive", "mobileBreakpoint"], "移动端断点", "number"],
	]),
	group("sponsor", "打赏设置", "sponsorConfig.ts", "sponsorConfig", [
		[["title"], "页面标题", "string", "留空使用默认翻译"],
		[["description"], "页面描述", "string"],
		[["usage"], "打赏说明", "text"],
		[["showSponsorsList"], "显示赞助者列表", "boolean"],
		[["showComment"], "显示评论区", "boolean"],
		[["showButtonInPost"], "文章页显示打赏按钮", "boolean"],
		[["methods"], "打赏方式", "object-list", "可增删排序；二维码图片也可在「图片与外观」页拖拽更换", {
			itemFields: [
				{ key: "name", label: "名称", type: "string" },
				{ key: "icon", label: "图标代码", type: "string" },
				{ key: "qrCode", label: "二维码图片", type: "image" },
				{ key: "link", label: "跳转链接", type: "string" },
				{ key: "description", label: "说明文字", type: "string" },
				{ key: "enabled", label: "启用", type: "boolean" },
			],
		}],
	]),
];

export function getSchema(groupId?: string): ConfigGroup[] {
	return groupId ? CONFIG_GROUPS.filter((g) => g.id === groupId) : CONFIG_GROUPS;
}

/** 按值读取路径上的配置值 */
export function valueAt(obj: unknown, path: (string | number)[]): unknown {
	let cur = obj;
	for (const seg of path) {
		if (cur == null || typeof cur !== "object") return undefined;
		cur = (cur as Record<string | number, unknown>)[seg];
	}
	return cur;
}
