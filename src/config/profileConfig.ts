import type { ProfileConfig } from "../types/profileConfig";

export const profileConfig: ProfileConfig = {
	// 头像
	// 图片路径支持三种格式：
	// 1. public 目录（以 "/" 开头，不优化）："/assets/images/avatar.webp"
	// 2. src 目录（不以 "/" 开头，自动优化但会增加构建时间，推荐）："assets/images/avatar.webp"
	// 3. 远程 URL："https://example.com/avatar.jpg"
	avatar: "/uploads/1797487371661-jc5qgd.png",

	// 名字
	name: "晨小岚",

	// 个人签名
	bio: "自强、自律、自学，奋发向上",

	// 技术栈
	// 纯展示图标，不可点击
	// 格式同 links 的 icon/name，已预装图标集见上方注释
	techStack: [
      {
        "icon": "simple-icons:vuedotjs",
        "name": "Vue"
      },
      {
        "icon": "fa7-brands:css",
        "name": "CSS"
      },
      {
        "icon": "fa7-brands:html5",
        "name": "HTML5"
      },
      {
        "icon": "fa7-brands:js",
        "name": "JavaScript"
      },
      {
        "icon": "simple-icons:nodedotjs",
        "name": "Node.js"
      },
      {
        "icon": "mdi:language-c",
        "name": "C"
      },
      {
        "icon": "mdi:language-cpp",
        "name": "C++"
      },
      {
        "icon": "fa7-brands:java",
        "name": "Java"
      },
      {
        "icon": "simple-icons:python",
        "name": "Python"
      },
      {
        "icon": "fa7-brands:linux",
        "name": "Linux"
      },
      {
        "icon": "simple-icons:spring",
        "name": "Spring"
      },
      {
        "icon": "simple-icons:springboot",
        "name": "Spring Boot"
      },
      {
        "icon": "fa7-brands:git-alt",
        "name": "Git"
      },
      {
        "icon": "lineicons:mysql",
        "name": "MySQL"
      },
      {
        "icon": "fa7-brands:obsidian",
        "name": "Obsidian"
      },
      {
        "icon": "simple-icons:fastapi",
        "name": "FastAPI"
      }
    ],

	// 链接配置
	// 已经预装的图标集：fa7-brands，fa7-regular，fa7-solid，material-symbols，simple-icons
	// 访问https://icones.js.org/ 获取图标代码，
	// 如果想使用尚未包含相应的图标集，则需要安装它
	// `pnpm add @iconify-json/<icon-set-name>`
	// showName: true 时显示图标和名称，false 时只显示图标
	links: [
      {
        "name": "qq",
        "icon": "fa7-brands:qq",
        "url": "/",
        "showName": false,
        "tooltip": "2952847743"
      },
      {
        "name": "GitHub",
        "icon": "fa7-brands:github",
        "url": "https://github.com/gaochenfeng924",
        "showName": false
      },
      {
        "name": "Email",
        "icon": "fa7-solid:envelope",
        "url": "mailto:2952847743@qq.com",
        "showName": false,
        "tooltip": "2952847743@qq.com"
      },
      {
        "name": "Bilibili",
        "icon": "fa7-brands:bilibili",
        "url": "https://space.bilibili.com/237531796?spm_id_from=333.1007.0.0",
        "showName": false
      }
    ],
};
