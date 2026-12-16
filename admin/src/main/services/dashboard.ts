import { listDynamics } from "./dynamics";
import { listPosts, type PostMeta } from "./posts";
import { listSpecs } from "./specs";

export interface DashboardStats {
	totalPosts: number;
	publishedPosts: number;
	draftPosts: number;
	totalDynamics: number;
	totalSpecs: number;
	totalTags: number;
	totalCategories: number;
	recentPosts: PostMeta[];
}

export function getStats(root: string): DashboardStats {
	const posts = listPosts(root);
	const tags = new Set<string>();
	const categories = new Set<string>();
	for (const p of posts) {
		p.tags.forEach((t) => tags.add(t));
		if (p.category) categories.add(p.category);
	}
	return {
		totalPosts: posts.length,
		publishedPosts: posts.filter((p) => !p.draft).length,
		draftPosts: posts.filter((p) => p.draft).length,
		totalDynamics: listDynamics(root).length,
		totalSpecs: listSpecs(root).length,
		totalTags: tags.size,
		totalCategories: categories.size,
		recentPosts: posts.slice(0, 5),
	};
}
