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
const base = new URL(siteUrl).pathname.replace(/\/?$/, "/");
const entries = loadEntries(root);
const pages = pagesFor(entries);

function collectManifestCss(manifest, entryKey, seen = new Set(), css = new Set()) {
  if (seen.has(entryKey)) return css;
  seen.add(entryKey);
  const chunk = manifest[entryKey];
  if (!chunk) return css;
  for (const file of chunk.css || []) css.add(file);
  for (const imp of chunk.imports || []) collectManifestCss(manifest, imp, seen, css);
  return css;
}

function findManifestEntryKey(manifest, srcKey, chunkName) {
  if (manifest[srcKey]) return srcKey;
  const matched = Object.entries(manifest).find(
    ([, chunk]) => chunk?.src === srcKey || (chunk?.isDynamicEntry && chunk?.name === chunkName),
  );
  return matched ? matched[0] : null;
}

await build();
await writeOptimizedImagesToDist(root, dist, entries);
const manifestDir = path.join(dist, ".vite");
const manifest = JSON.parse(await fs.readFile(path.join(manifestDir, "manifest.json"), "utf8"));
const articleEntryKey = findManifestEntryKey(manifest, "src/Article.tsx", "Article");
const articleCssFiles = articleEntryKey ? [...collectManifestCss(manifest, articleEntryKey)] : [];
if (articleCssFiles.length === 0) {
  throw new Error("Vite manifest 中未找到 src/Article.tsx 对应的拆分 CSS 资源。");
}

const template = await fs.readFile(path.join(dist, "index.html"), "utf8");
const headMarker = "<!--page-head-->";
const rootMarker = '<div id="root"></div>';
const headCloseMarker = "</head>";
if (!template.includes(headMarker) || !template.includes(rootMarker) || !template.includes(headCloseMarker)) {
  throw new Error("index.html 需要保留 <!--page-head-->、</head> 与 React 根元素。");
}

const articleStyleTags = articleCssFiles
  .map((file) => `${base}${file}`)
  .filter((href) => !template.includes(`href="${href}"`))
  .map((href) => `<link rel="stylesheet" crossorigin href="${href}">`)
  .join("\n    ");

// 只把浏览器资源与静态页面放进 dist。Node 渲染产物使用独立的临时目录。
const renderer = await fs.mkdtemp(path.join(root, "node_modules", ".blog-render-"));
try {
  await build({
    build: {
      ssr: "scripts/render.jsx",
      outDir: renderer,
      copyPublicDir: false,
      manifest: false,
      rollupOptions: { output: { entryFileNames: "app.mjs" } },
    },
  });
  const { renderPage } = await import(pathToFileURL(path.join(renderer, "app.mjs")).href);

  for (const page of pages) {
    const body = renderPage(page.path);
    let html = template.replace(headMarker, () => pageHead(page, siteUrl))
      .replace(rootMarker, () => `<div id="root">${body}</div>`);
    if (page.entry && articleStyleTags) {
      html = html.replace(headCloseMarker, () => `  ${articleStyleTags}\n  ${headCloseMarker}`);
    }
    const destination = page.missing ? path.join(dist, "404.html")
      : path.join(dist, decodeURIComponent(page.path), "index.html");
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.writeFile(destination, html);
  }
} finally {
  await fs.rm(renderer, { recursive: true, force: true });
  await fs.rm(manifestDir, { recursive: true, force: true });
}
for (const [name, body] of Object.entries(documentsFor(pages, siteUrl))) {
  await fs.writeFile(path.join(dist, name), body);
}
console.log(`已生成 ${pages.length} 个静态页面、RSS、站点地图与 robots.txt。`);
