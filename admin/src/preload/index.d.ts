import type { FireflyApi } from "./index";

declare global {
	interface Window {
		firefly: FireflyApi;
	}
}

export {};
