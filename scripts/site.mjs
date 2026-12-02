export const site = {
  name: "Ethan Log",
  description: "记录日常所见，实践中的发现，以及值得留下的思考。一个持续更新的开发者笔记本。",
  url: "https://ethanyu-dev.github.io",
};

function escapeMarkup(value) {
  const replacements = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
  return value.replace(/[<>&"']/g, character => replacements[character]);
}

export function pagesFor(entries) {
  const tags = [...new Set(entries.flatMap(entry => entry.tags))];
  return [
    { path: "/", title: site.name + " · 开发笔记" },
    { path: "/notes/", title: "短笔记" },
    { path: "/archive/", title: "归档" },
    ...entries.map(entry => ({
      path: `/${entry.kind}/${entry.slug}/`, title: entry.title,
      description: entry.description, entry,
    })),
    ...tags.map(tag => ({ path: `/tags/${encodeURIComponent(tag)}/`, title: `标签 · ${tag}` })),
    { path: "/404/", title: "未找到页面", missing: true },
  ];
}

export function pageHead(page, baseUrl) {
  const title = escapeMarkup(page.path === "/" ? page.title : page.title + " · " + site.name);
  const description = escapeMarkup(page.description || site.description);
  const url = escapeMarkup(baseUrl + page.path);
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}">`,
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${description}">`,
    `<meta property="og:locale" content="zh_CN">`,
    ...(page.entry ? [`<meta property="article:published_time" content="${page.entry.date}">`] : []),
    `<meta property="og:type" content="${page.entry ? "article" : "website"}">`,
    `<link rel="alternate" type="application/rss+xml" title="${escapeMarkup(site.name)} RSS" href="${escapeMarkup(baseUrl)}/feed.xml">`,
    page.missing ? '<meta name="robots" content="noindex">' :
      `<link rel="canonical" href="${url}"><meta property="og:url" content="${url}">`,
  ].join("\n    ");
}

export function documentsFor(pages, baseUrl) {
  const xmlHeader = '<?xml version="1.0" encoding="UTF-8"?>';
  const feedItems = pages.filter(page => page.entry).map(({ path, entry }) => {
    const href = escapeMarkup(baseUrl + path);
    const description = escapeMarkup((entry.demo ? "[示例内容] " : "") + entry.description);
    return `<item><title>${escapeMarkup(entry.title)}</title><link>${href}</link><guid>${href}</guid><description>${description}</description><pubDate>${new Date(entry.date).toUTCString()}</pubDate></item>`;
  });
  const sitemapItems = pages.filter(page => !page.missing).map(page =>
    `<url><loc>${escapeMarkup(baseUrl + page.path)}</loc>${page.entry ? `<lastmod>${page.entry.date}</lastmod>` : ""}</url>`);
  return {
    "feed.xml": `${xmlHeader}\n<rss version="2.0"><channel><title>${escapeMarkup(site.name)}</title><link>${escapeMarkup(baseUrl)}/</link><description>${escapeMarkup(site.description)}</description><language>zh-CN</language>\n${feedItems.join("\n")}\n</channel></rss>\n`,
    "sitemap.xml": `${xmlHeader}\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapItems.join("\n")}\n</urlset>\n`,
    "robots.txt": `User-agent: *\nAllow: /\nSitemap: ${baseUrl}/sitemap.xml\n`,
  };
}
