import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { loadEntries } from "./content.mjs";
import { findUsedUiSdkComponents, isSlotUsed } from "./prune-ui-sdk-css.mjs";
import { pagesFor, site } from "./site.mjs";

const root = process.cwd();
const dist = path.join(root, "dist");
const MAX_SHELL_RAW_BYTES = 25 * 1024;
const MAX_SHELL_GZIP_BYTES = 7 * 1024;
const ARTICLE_ONLY_SELECTORS = [
  ".reader-grid",
  ".prose",
  ".lightbox-overlay",
  ".toc-drawer-panel",
  ".hljs-keyword",
];
const EXPECTED_USED_SLOTS = [
  "button",
  "toggle",
  "separator",
  "collapsible-trigger",
  "collapsible-panel",
  "dialog-backdrop",
  "dialog-content",
];

const errors = [];
function assert(condition, message) {
  if (!condition) errors.push(message);
}

// 1. Ensure cssCodeSplit: false has not been reintroduced in vite.config.js.
const viteConfig = fs.readFileSync(path.join(root, "vite.config.js"), "utf8");
assert(
  !/cssCodeSplit\s*:\s*false/.test(viteConfig),
  "vite.config.js must not set cssCodeSplit: false",
);

// 2. Ensure internal Vite manifest directory is excluded from dist/.
assert(
  !fs.existsSync(path.join(dist, ".vite")),
  "dist/.vite must be removed after build so internal manifest metadata is not published",
);

// 3. Ensure generated site documents exist.
for (const doc of ["feed.xml", "sitemap.xml", "robots.txt"]) {
  assert(fs.existsSync(path.join(dist, doc)), `Missing generated document: dist/${doc}`);
}

// 4. Inspect all prerendered HTML pages.
const pages = pagesFor(loadEntries(root));
const base = new URL((process.env.SITE_URL || site.url).replace(/\/+$/, "")).pathname.replace(/\/?$/, "/");

function extractHeadStylesheets(html) {
  const headMatch = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i);
  if (!headMatch) return [];
  const head = headMatch[1];
  const links = [];
  const linkRe = /<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi;
  let m;
  while ((m = linkRe.exec(head)) !== null) {
    const hrefMatch = m[0].match(/\bhref=["']([^"']+)["']/i);
    if (hrefMatch) links.push(hrefMatch[1]);
  }
  return links;
}

function hrefToDistPath(href) {
  const rel = href.startsWith(base) ? href.slice(base.length) : href.replace(/^\/+/, "");
  return path.join(dist, rel);
}

let globalShellHref = null;
const articleOnlyHrefs = new Set();
let articlePageCount = 0;
let nonArticlePageCount = 0;

for (const page of pages) {
  const htmlPath = page.missing
    ? path.join(dist, "404.html")
    : path.join(dist, decodeURIComponent(page.path), "index.html");
  const relHtml = path.relative(root, htmlPath);
  assert(fs.existsSync(htmlPath), `Missing prerendered HTML: ${relHtml}`);
  if (!fs.existsSync(htmlPath)) continue;

  const html = fs.readFileSync(htmlPath, "utf8");
  const stylesheets = extractHeadStylesheets(html);

  if (page.entry) {
    articlePageCount++;
    assert(
      stylesheets.length >= 2,
      `Article page ${relHtml} must link both shell CSS and split article CSS (found ${stylesheets.length})`,
    );
    if (stylesheets.length >= 2) {
      if (!globalShellHref) globalShellHref = stylesheets[0];
      assert(
        stylesheets[0] === globalShellHref,
        `Article page ${relHtml} must link global shell CSS (${globalShellHref}) first, found ${stylesheets[0]}`,
      );
      for (const extra of stylesheets.slice(1)) {
        articleOnlyHrefs.add(extra);
      }
    }
  } else {
    nonArticlePageCount++;
    assert(
      stylesheets.length === 1,
      `Non-article page ${relHtml} must link exactly 1 stylesheet (found ${stylesheets.length}: ${stylesheets.join(", ")})`,
    );
    if (stylesheets.length >= 1) {
      if (!globalShellHref) globalShellHref = stylesheets[0];
      assert(
        stylesheets[0] === globalShellHref,
        `Non-article page ${relHtml} linked unexpected stylesheet ${stylesheets[0]} (expected ${globalShellHref})`,
      );
    }
  }
}

assert(pages.length === 23, `Expected 23 prerendered pages, found ${pages.length}`);
assert(articlePageCount >= 1, `Expected at least 1 article page, found ${articlePageCount}`);
assert(nonArticlePageCount >= 1, `Expected at least 1 non-article page, found ${nonArticlePageCount}`);

// 5. Verify global shell CSS budget, cascade order, and pruned selectors.
let shellStats = null;
if (globalShellHref) {
  const shellPath = hrefToDistPath(globalShellHref);
  assert(fs.existsSync(shellPath), `Global shell CSS file does not exist: ${shellPath}`);
  if (fs.existsSync(shellPath)) {
    const buf = fs.readFileSync(shellPath);
    const css = buf.toString("utf8");
    const gzipBytes = zlib.gzipSync(buf, { level: 9 }).length;
    shellStats = { href: globalShellHref, rawBytes: buf.length, gzipBytes };

    assert(
      buf.length < MAX_SHELL_RAW_BYTES,
      `Global shell CSS raw size ${(buf.length / 1024).toFixed(2)} KB exceeds 25 KB budget`,
    );
    assert(
      gzipBytes < MAX_SHELL_GZIP_BYTES,
      `Global shell CSS gzip size ${(gzipBytes / 1024).toFixed(2)} KB exceeds 7 KB budget`,
    );

    const layerIdx = css.indexOf("@layer ui-sdk");
    const unlayeredIdx = css.indexOf("--paper:");
    assert(layerIdx !== -1, "Global shell CSS must preserve @layer ui-sdk");
    assert(
      layerIdx !== -1 && unlayeredIdx !== -1 && layerIdx < unlayeredIdx,
      "Global shell CSS must keep @layer ui-sdk ordered before unlayered rules in src/style.css",
    );

    for (const sel of ARTICLE_ONLY_SELECTORS) {
      assert(
        !css.includes(sel),
        `Global shell CSS must not contain article-only selector "${sel}"`,
      );
    }

    const usedComponents = findUsedUiSdkComponents(path.join(root, "src"));
    const unusedSlots = new Set();
    const presentSlots = new Set();
    for (const m of css.matchAll(/\[data-slot=["']?([a-z0-9-]+)["']?\]/g)) {
      const slot = m[1];
      presentSlots.add(slot);
      if (!isSlotUsed(slot, usedComponents)) {
        unusedSlots.add(slot);
      }
    }
    assert(
      unusedSlots.size === 0,
      `Global shell CSS contains unused @ui-sdk/core data-slot selectors: ${[...unusedSlots].sort().join(", ")}`,
    );

    for (const expectedSlot of EXPECTED_USED_SLOTS) {
      assert(
        presentSlots.has(expectedSlot),
        `Global shell CSS is missing expected used data-slot="${expectedSlot}"`,
      );
    }
  }
}

// 6. Verify split article CSS contains article-only selectors.
const articleCssCombined = [];
const articleStats = [];
for (const href of articleOnlyHrefs) {
  const filePath = hrefToDistPath(href);
  assert(fs.existsSync(filePath), `Split article CSS file does not exist: ${filePath}`);
  if (fs.existsSync(filePath)) {
    const buf = fs.readFileSync(filePath);
    const gzipBytes = zlib.gzipSync(buf, { level: 9 }).length;
    articleStats.push({ href, rawBytes: buf.length, gzipBytes });
    articleCssCombined.push(buf.toString("utf8"));
  }
}
const mergedArticleCss = articleCssCombined.join("\n");
for (const sel of ARTICLE_ONLY_SELECTORS) {
  assert(
    mergedArticleCss.includes(sel),
    `Split article CSS is missing expected article selector "${sel}"`,
  );
}

if (shellStats) {
  console.log(
    `Global shell CSS (${shellStats.href}): ${(shellStats.rawBytes / 1024).toFixed(2)} KB raw / ${(shellStats.gzipBytes / 1024).toFixed(2)} KB gzip`,
  );
}
for (const stat of articleStats) {
  console.log(
    `Split article CSS (${stat.href}): ${(stat.rawBytes / 1024).toFixed(2)} KB raw / ${(stat.gzipBytes / 1024).toFixed(2)} KB gzip`,
  );
}
console.log(
  `Verified ${pages.length} HTML pages (${nonArticlePageCount} non-article, ${articlePageCount} article).`,
);

if (errors.length > 0) {
  console.error("\nCSS verification failed:");
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}
console.log("CSS verification passed.");
