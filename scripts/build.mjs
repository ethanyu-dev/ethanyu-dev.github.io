import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build, loadEnv } from "vite";
import { loadEntries, writeOptimizedImagesToDist } from "./content.mjs";
import { documentsFor, pageHead, pagesFor, site } from "./site.mjs";

const root = process.cwd();
const dist = path.join(root, "dist");
const env = loadEnv("production", root, "SITE_");
const siteUrl = (env.SITE_URL || site.url).replace(/\/+$/, "");
const entries = loadEntries(root);
const pages = pagesFor(entries);

await build();
await writeOptimizedImagesToDist(root, dist, entries);
const template = await fs.readFile(path.join(dist, "index.html"), "utf8");
const headMarker = "<!--page-head-->";
const rootMarker = '<div id="root"></div>';
if (!template.includes(headMarker) || !template.includes(rootMarker)) {
  throw new Error("index.html 需要保留 <!--page-head--> 与 React 根元素。");
}

// 只把浏览器资源与静态页面放进 dist。Node 渲染产物使用独立的临时目录。
const renderer = await fs.mkdtemp(path.join(root, "node_modules", ".blog-render-"));
try {
  await build({
    build: {
      ssr: "scripts/render.jsx",
      outDir: renderer,
      copyPublicDir: false,
      rollupOptions: { output: { entryFileNames: "app.mjs" } },
    },
  });
  const { renderPage } = await import(pathToFileURL(path.join(renderer, "app.mjs")).href);

  for (const page of pages) {
    const body = renderPage(page.path);
    const html = template.replace(headMarker, () => pageHead(page, siteUrl))
      .replace(rootMarker, () => `<div id="root">${body}</div>`);
    const destination = page.missing ? path.join(dist, "404.html")
      : path.join(dist, decodeURIComponent(page.path), "index.html");
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.writeFile(destination, html);
  }
} finally {
  await fs.rm(renderer, { recursive: true, force: true });
}
for (const [name, body] of Object.entries(documentsFor(pages, siteUrl))) {
  await fs.writeFile(path.join(dist, name), body);
}
console.log(`已生成 ${pages.length} 个静态页面、RSS、站点地图与 robots.txt。`);
