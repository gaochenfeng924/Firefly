import { loadConfig } from "./config/reader";
import { replaceExport, updateConfig, type WriteResult } from "./config/writer";

export interface FriendLink {
	title: string;
	imgurl: string;
	desc: string;
	siteurl: string;
	tags: string[];
	weight: number;
	enabled: boolean;
}

export interface FriendsPageConfig {
	title: string;
	description: string;
	showCustomContent: boolean;
	showComment: boolean;
	randomizeSort: boolean;
}

export interface FriendsData {
	friends: FriendLink[];
	page: FriendsPageConfig;
}

const FILE = "src/config/friendsConfig.ts";

export async function getFriends(root: string): Promise<FriendsData> {
	const list = await loadConfig(root, FILE, "friendsConfig");
	const page = await loadConfig(root, FILE, "friendsPageConfig");
	return {
		friends: (Array.isArray(list.value) ? list.value : []) as FriendLink[],
		page: (page.value ?? {}) as FriendsPageConfig,
	};
}

export async function saveFriends(root: string, friends: FriendLink[]): Promise<WriteResult> {
	return replaceExport(root, FILE, "friendsConfig", friends);
}

export async function saveFriendsPage(root: string, page: FriendsPageConfig): Promise<WriteResult> {
	const updates = Object.entries(page).map(([key, value]) => ({ path: [key], value }));
	return updateConfig(root, FILE, "friendsPageConfig", updates);
}
