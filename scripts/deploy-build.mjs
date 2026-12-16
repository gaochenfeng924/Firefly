import fs from "node:fs";
// 旧 /admin 面板已迁移到 admin/ 桌面软件，博客运行时不再包含管理页面。
// RSS 两项保留原有排除逻辑：当初排除原因未在仓库中注明，线上 /rss.xml 状态待核实，暂不改动。
const excludeList = ["src/pages/rss.xml.ts", "src/pages/rss.astro"];
const tempDir = "./.build-exclude";
const moved = [];
function mv(s, d) { try { fs.renameSync(s, d); return true; } catch { return false; } }
if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
for (const item of excludeList) {
    if (fs.existsSync(item)) {
        const dest = tempDir + "/" + item.replace(/[/]/g, "_");
        if (mv(item, dest)) { moved.push(item); console.log("  [exclude]", item); }
    }
}
if (moved.length > 0) {
    fs.writeFileSync(tempDir + "/.moved.json", JSON.stringify(moved));
    console.log("Moved", moved.length, "file(s)");
}
