import { describe, expect, it } from "vitest";
import { parseDoc, stringifyDoc } from "../src/main/services/frontmatter";

describe("frontmatter round-trip", () => {
	it("保留中文、单引号、数组与日期字符串", () => {
		const raw = `---
title: 中文文章's 标题
published: 2026-07-26
tags: ["Python", "FastAPI"]
draft: false
---

正文内容
`;
		const doc = parseDoc(raw);
		expect(doc.data.title).toBe("中文文章's 标题");
		expect(doc.data.published).toBe("2026-07-26");
		expect(doc.data.tags).toEqual(["Python", "FastAPI"]);
		expect(doc.data.draft).toBe(false);
		expect(doc.body).toBe("正文内容\n");

		const out = stringifyDoc(doc.data, doc.body);
		const back = parseDoc(out);
		expect(back.data).toEqual(doc.data);
		expect(back.body).toBe(doc.body);
		expect(out).not.toContain("\\u");
	});

	it("带时区的 ISO 时间不被改写", () => {
		const data = { published: "2026-07-26T23:35:53+08:00", pinned: true };
		const out = stringifyDoc(data, "一条动态\n");
		expect(parseDoc(out).data.published).toBe("2026-07-26T23:35:53+08:00");
	});

	it("空字段不写入", () => {
		const out = stringifyDoc({ title: "标题", description: "", draft: true }, "正文");
		expect(out).not.toContain("description");
		expect(parseDoc(out).data.title).toBe("标题");
	});
});
