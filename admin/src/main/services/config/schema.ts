/** 站点设置表单的字段 schema（中文标签 + 说明 + 校验 + 目标文件） */

export type FieldType =
	| "string"
	| "text"
	| "boolean"
	| "number"
	| "select"
	| "color-hue"
	| "string[]"
	| "image"
	| "object-list";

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
