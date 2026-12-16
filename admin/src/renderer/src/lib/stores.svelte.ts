import type { ProjectInfo } from "./ipc";

export interface Toast {
	id: number;
	message: string;
	kind: "info" | "success" | "error";
}

export interface LogLine {
	stream: string;
	text: string;
}

export const appState = $state<{
	project: ProjectInfo | null;
	page: string;
	logs: LogLine[];
	toast: Toast | null;
	busy: boolean;
	previewPath: string;
}>({
	project: null,
	page: "dashboard",
	logs: [],
	toast: null,
	busy: false,
	previewPath: "/",
});

let toastId = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

export function notify(message: string, kind: Toast["kind"] = "info"): void {
	appState.toast = { id: ++toastId, message, kind };
	if (timer) clearTimeout(timer);
	timer = setTimeout(() => { appState.toast = null; }, 4200);
}

export function showError(e: unknown): void {
	notify(e instanceof Error ? e.message : String(e), "error");
}

export function pushLog(line: LogLine): void {
	appState.logs = [...appState.logs.slice(-600), line];
}

export function clearLogs(): void {
	appState.logs = [];
}
