import { join } from "node:path";
import { BrowserWindow, Menu, app } from "electron";
import log from "electron-log";
import { registerIpc } from "./ipc";
import { stopAll } from "./services/process";
import { loadStore } from "./store";

log.initialize();

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
	app.quit();
} else {
	app.on("second-instance", () => {
		const win = BrowserWindow.getAllWindows()[0];
		if (win) {
			if (win.isMinimized()) win.restore();
			win.focus();
		}
	});

	let mainWindow: BrowserWindow | null = null;

	function createWindow(): void {
		mainWindow = new BrowserWindow({
			width: 1320,
			height: 860,
			minWidth: 1040,
			minHeight: 660,
			show: false,
			autoHideMenuBar: true,
			title: "Firefly 管理助手",
			webPreferences: {
				preload: join(__dirname, "../preload/index.js"),
				contextIsolation: true,
				nodeIntegration: false,
				sandbox: false,
				webSecurity: true,
				webviewTag: true,
			},
		});
		mainWindow.on("ready-to-show", () => mainWindow?.show());
		mainWindow.on("closed", () => { mainWindow = null; });
		mainWindow.webContents.setWindowOpenHandler(({ url }) => {
			if (url.startsWith("http://127.0.0.1") || url.startsWith("http://localhost")) {
				void import("electron").then(({ shell }) => shell.openExternal(url));
			}
			return { action: "deny" };
		});
		if (process.env.ELECTRON_RENDERER_URL) {
			void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
		} else {
			void mainWindow.loadFile(join(__dirname, "../renderer/index.html"));
		}
	}

	void app.whenReady().then(() => {
		loadStore();
		Menu.setApplicationMenu(null);
		registerIpc();
		createWindow();
		app.on("activate", () => {
			if (BrowserWindow.getAllWindows().length === 0) createWindow();
		});
	});

	app.on("window-all-closed", () => {
		if (process.platform !== "darwin") app.quit();
	});

	app.on("before-quit", () => {
		stopAll();
	});
}
