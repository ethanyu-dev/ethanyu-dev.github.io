import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { cache } from "react";

// 内容固定从仓库读取；路径不直接接收浏览器参数。
const CONTENT_ROOT = path.join(process.cwd(), "content");
const CONTENT_KINDS = ["posts", "notes"] as const;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// 仅允许开发服务显式预览草稿；生产构建即使设置同名变量也不会发布草稿。
const PREVIEW_DRAFTS =
  process.env.NODE_ENV === "development" && process.env.PREVIEW_DRAFTS === "true";

/** 一篇内容的公共字段；正文只在服务端阅读页使用。 */
export type Entry = {
  /** 文件名，同时作为稳定的文章地址。 */
  slug: string;
  /** 长文章与短笔记共用格式，分目录保存。 */
  kind: "posts" | "notes";
  /** 列表与阅读页共用的文章标题。 */
  title: string;
  /** 用于列表、分享元信息与 RSS 的简短摘要。 */
  description: string;
  /** 明确的发布日期，固定为 YYYY-MM-DD。 */
  date: string;
  /** 跨文章和笔记的话题索引。 */
  tags: string[];
  /** 首页筛选使用的内容类别。 */
  category: string;
  /** 保留旧内容兼容；当前首页不使用精选排序或封面。 */
  featured: boolean;
  /** 示例内容始终显式标记，避免被误认为作者真实经历。 */
  demo: boolean;
  /** 根据中英文内容量估算的阅读分钟数。 */
  minutes: number;
  /** 不包含 frontmatter 的 Markdown 原文。 */
  body: string;
};
export type EntrySummary = Omit<Entry, "body">;

/** 校验基础字段；生产环境过滤草稿，本地显式预览时允许读取。 */
export const getEntries = cache((kind: Entry["kind"]): Entry[] => {
  if (!CONTENT_KINDS.includes(kind)) return [];
  const directory = path.join(CONTENT_ROOT, kind);
  return fs
    .readdirSync(directory)
    .filter((name) => name.endsWith(".md"))
    .flatMap((name) => {
      const slug = name.replace(/\.md$/, "");
      const { data, content } = matter(
        fs.readFileSync(path.join(directory, name), "utf8"),
      );
      // 拒绝带引号的 "true" 等字符串，避免草稿因类型误写被意外发布。
      if (data.draft !== undefined && typeof data.draft !== "boolean") {
        throw new Error(
          `${kind}/${name} 的 draft 必须为布尔值 true 或 false。`,
        );
      }
      if (data.draft === true && !PREVIEW_DRAFTS) return [];
      if (
        !SLUG_PATTERN.test(slug) ||
        typeof data.title !== "string" ||
        !data.title.trim() ||
        typeof data.description !== "string" ||
        typeof data.date !== "string" ||
        !DATE_PATTERN.test(data.date) ||
        Number.isNaN(Date.parse(data.date)) ||
        new Date(data.date).toISOString().slice(0, 10) !== data.date ||
        !Array.isArray(data.tags) ||
        !data.tags.every((tag: unknown) => typeof tag === "string") ||
        typeof data.category !== "string"
      ) {
        throw new Error(
          `文章元信息不合法：${kind}/${name}，请检查 README 中的内容格式。`,
        );
      }
      // 中英文混排按汉字数和英文词数估算阅读时长，避免仅按空格统计。
      const chinese = (content.match(/[\u3400-\u9fff]/g) || []).length;
      const words = (content.match(/[a-zA-Z0-9]+/g) || []).length;
      return [
        {
          slug,
          kind,
          title: data.title,
          description: data.description,
          date: data.date,
          tags: data.tags,
          category: data.category,
          featured: data.featured === true,
          demo: data.demo === true,
          minutes: Math.max(1, Math.ceil(chinese / 300 + words / 200)),
          body: content,
        },
      ];
    })
    .sort(
      (a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug),
    );
});

/** 从已经校验和过滤的集合查找，未知地址不能直接读取任意文件。 */
export function getEntry(kind: Entry["kind"], slug: string) {
  return getEntries(kind).find((entry) => entry.slug === slug);
}

/** 生成客户端筛选需要的摘要，避免把整篇正文放进首页数据。 */
export function summarize(entry: Entry): EntrySummary {
  const { body: _body, ...summary } = entry;
  return summary;
}

/** 集中定义文章链接，RSS、归档和站点地图保持一致。 */
export function entryUrl(entry: Pick<Entry, "kind" | "slug">) {
  return `/${entry.kind}/${entry.slug}`;
}

/** Next 静态导出要求至少生成一个参数；空目录的占位参数由阅读页交给 404。 */
export function staticRouteParams(key: "slug" | "tag", values: string[]) {
  return (values.length ? values : ["__empty__"]).map((value) => ({ [key]: value }));
}

/** 仅聚合已发布的内容，按使用次数生成话题索引。 */
export function getAllTags() {
  const counts = new Map<string, number>();
  [...getEntries("posts"), ...getEntries("notes")].forEach((entry) =>
    entry.tags.forEach((tag) => counts.set(tag, (counts.get(tag) || 0) + 1)),
  );
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}
