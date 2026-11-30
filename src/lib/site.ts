// 集中维护品牌和站点地址，预览环境也能生成正确的绝对链接。
export const site = {
  name: "Ethan / log",
  author: "Ethan",
  description:
    "记录日常所见，实践中的发现，以及值得留下的思考。一个持续更新的开发者笔记本。",
};

export function getSiteUrl() {
  return (process.env.SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}

/** Markdown 图片、附件以及普通链接需要手动补上站点的部署路径。 */
export function withBasePath(url: string) {
  return url.startsWith("/") && !url.startsWith("//")
    ? (process.env.NEXT_PUBLIC_BASE_PATH || "") + url
    : url;
}
