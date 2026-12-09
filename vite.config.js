import fs from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { blogContent, loadEntries } from "./scripts/content.mjs";
import { pruneUiSdkCss } from "./scripts/prune-ui-sdk-css.mjs";
import { documentsFor, pageHead, pagesFor, site } from "./scripts/site.mjs";

export default defineConfig(({ command, mode, isPreview }) => {
  const root = process.cwd();
  const env = loadEnv(mode, root, ["SITE_", "PREVIEW_"]);
  const configuredUrl = env.SITE_URL?.replace(/\/+$/, "");
  const base = new URL(configuredUrl || site.url).pathname.replace(/\/?$/, "/");
  const previewDrafts = command === "serve" && !isPreview && env.PREVIEW_DRAFTS === "true";

  return {
    base,
    appType: isPreview ? "mpa" : "spa",
    build: {
      cssCodeSplit: true,
      manifest: true,
    },
    plugins: [
      react(),
      pruneUiSdkCss(root),
      blogContent(root, previewDrafts, { optimize: command === "build" }),
      {
        name: "blog-site-documents",
        transformIndexHtml(html, context) {
          if (!context.server) return;
          const url = new URL(context.originalUrl || context.path, "http://localhost");
          const route = url.pathname.startsWith(base) ? "/" + url.pathname.slice(base.length) : url.pathname;
          const pathname = route.replace(/\/index\.html$/, "/").replace(/\/?$/, "/");
          const pages = pagesFor(loadEntries(root, previewDrafts));
          const page = pages.find(page => page.path === pathname)
            || pages.find(page => page.missing);
          const baseUrl = configuredUrl || (context.server.resolvedUrls?.local[0] || "http://localhost:5173").replace(/\/+$/, "");
          return html.replace("<!--page-head-->", () => pageHead(page, baseUrl));
        },
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const pathname = (req.url || "/").split("?")[0];
            const name = ["feed.xml", "sitemap.xml", "robots.txt"].find(key => pathname === base + key);
            if (!name) return next();
            const url = configuredUrl || `http://${req.headers.host || "localhost:5173"}${base.replace(/\/$/, "")}`;
            const docs = documentsFor(pagesFor(loadEntries(root, previewDrafts)), url);
            res.setHeader("Content-Type", name.endsWith(".xml") ? "application/xml; charset=utf-8" : "text/plain; charset=utf-8");
            res.end(docs[name]);
          });
        },
        configurePreviewServer(server) {
          // Vite 已把已知页面重写到 index.html。其余导航与 Pages 一样返回自定义 404。
          return () => server.middlewares.use((req, res, next) => {
            const pathname = (req.url || "/").split("?")[0];
            if (pathname.endsWith(".html") || !req.headers.accept?.includes("text/html")) return next();
            const errorPage = path.join(root, "dist", "404.html");
            if (!fs.existsSync(errorPage)) return next();
            res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
            res.end(fs.readFileSync(errorPage));
          });
        },
      },
    ],
  };
});
