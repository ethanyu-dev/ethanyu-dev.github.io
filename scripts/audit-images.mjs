import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { loadEnv } from "vite";
import { collectReferencedImages, loadEntries } from "./content.mjs";
import { site } from "./site.mjs";

const root = process.cwd();
const dist = path.join(root, "dist");
const publicImagesDir = path.join(root, "public", "images");
const distImagesDir = path.join(dist, "images");

const env = loadEnv("production", root, "SITE_");
const configuredUrl = (env.SITE_URL || site.url).replace(/\/+$/, "");
const basePath = new URL(configuredUrl).pathname.replace(/\/?$/, "/");
const EXPECTED_SIZES = "(max-width: 860px) 100vw, 720px";

function formatKB(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function pctReduction(baseline, optimized) {
  return baseline > 0 ? ((1 - optimized / baseline) * 100) : 0;
}

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, dirent.name);
    if (dirent.isDirectory()) results.push(...walkFiles(full));
    else results.push(full);
  }
  return results;
}

function stripBase(url) {
  if (basePath !== "/" && url.startsWith(basePath)) {
    return "/" + url.slice(basePath.length);
  }
  return url;
}

function parseAttributes(tag) {
  const attrs = {};
  const attrRegex = /([a-zA-Z0-9:-]+)(?:="([^"]*)")?/g;
  let match;
  while ((match = attrRegex.exec(tag)) !== null) {
    attrs[match[1].toLowerCase()] = match[2] ?? "";
  }
  return attrs;
}

function parseSrcSet(srcset) {
  return srcset
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [url, descriptor] = part.split(/\s+/);
      const width = Number.parseInt(descriptor?.replace(/w$/i, "") ?? "0", 10);
      return { url, width };
    });
}

function resolveDistFile(url) {
  const rel = stripBase(url);
  if (!rel.startsWith("/")) return null;
  return path.join(dist, decodeURIComponent(rel).replace(/^\/+/, ""));
}

const errors = [];
const entries = loadEntries(root);
const allReferenced = collectReferencedImages(root, entries);
const referencedRelPaths = new Set(allReferenced.map((item) => item.relPath));

if (!fs.existsSync(dist)) {
  console.error("Error: dist/ directory not found. Run `npm run build` first.");
  process.exit(1);
}

// 1. Check that unreferenced public/images files are absent from dist/images
const allPublicImages = walkFiles(publicImagesDir).map(
  (file) => "/" + path.relative(path.join(root, "public"), file).split(path.sep).join("/"),
);
for (const rel of allPublicImages) {
  if (!referencedRelPaths.has(rel)) {
    const distFile = path.join(dist, rel.replace(/^\/+/, ""));
    if (fs.existsSync(distFile)) {
      errors.push(`Unreferenced image leaked into dist: ${rel}`);
    }
  }
}

// 2. Audit each published entry's prerendered HTML and image variants
const reportRows = [];

for (const entry of entries) {
  const entryImages = collectReferencedImages(root, [entry]).filter((item) => item.optimizable);
  if (entryImages.length === 0) continue;

  const htmlPath = path.join(dist, entry.kind, entry.slug, "index.html");
  if (!fs.existsSync(htmlPath)) {
    errors.push(`Missing prerendered HTML: ${htmlPath}`);
    continue;
  }

  const html = fs.readFileSync(htmlPath, "utf8");
  const pictureBlocks = [...html.matchAll(/<picture\b[^>]*>([\s\S]*?)<\/picture>/gi)].map((m) => m[1]);

  let baselineBytes = 0;
  let avif1xBytes = 0;
  let avif2xBytes = 0;
  let webp1xBytes = 0;
  let webp2xBytes = 0;

  for (const item of entryImages) {
    const origStats = fs.statSync(item.filePath);
    baselineBytes += origStats.size;
    const origMeta = await sharp(item.filePath).metadata();
    const origSwapped = (origMeta.orientation ?? 1) >= 5;
    const origW = origSwapped ? origMeta.height : origMeta.width;
    const origH = origSwapped ? origMeta.width : origMeta.height;
    const origRatio = origW / origH;

    const expectedFallbackUrl = basePath.replace(/\/$/, "") + item.relPath;
    const matchingBlock = pictureBlocks.find((block) => block.includes(`src="${expectedFallbackUrl}"`));
    if (!matchingBlock) {
      errors.push(`[${entry.slug}] Missing <picture> element for ${item.relPath} (expected src="${expectedFallbackUrl}")`);
      continue;
    }

    const imgMatch = matchingBlock.match(/<img\b[^>]*>/i);
    if (!imgMatch) {
      errors.push(`[${entry.slug}] Missing <img> inside <picture> for ${item.relPath}`);
      continue;
    }

    const imgAttrs = parseAttributes(imgMatch[0]);
    const attrW = Number.parseInt(imgAttrs.width ?? "", 10);
    const attrH = Number.parseInt(imgAttrs.height ?? "", 10);
    if (!attrW || !attrH) {
      errors.push(`[${entry.slug}] Missing explicit width/height on <img> for ${item.relPath}`);
    } else if (attrW !== origW || attrH !== origH) {
      errors.push(`[${entry.slug}] <img> width/height (${attrW}x${attrH}) does not match natural size (${origW}x${origH}) for ${item.relPath}`);
    }

    const fallbackDiskPath = resolveDistFile(imgAttrs.src ?? "");
    if (!fallbackDiskPath || !fs.existsSync(fallbackDiskPath)) {
      errors.push(`[${entry.slug}] Fallback img src missing on disk: ${imgAttrs.src}`);
    }

    const sources = [...matchingBlock.matchAll(/<source\b[^>]*>/gi)].map((m) => parseAttributes(m[0]));
    const avifSource = sources.find((s) => s.type === "image/avif");
    const webpSource = sources.find((s) => s.type === "image/webp");

    if (!avifSource) errors.push(`[${entry.slug}] Missing AVIF <source> for ${item.relPath}`);
    if (!webpSource) errors.push(`[${entry.slug}] Missing WebP <source> for ${item.relPath}`);

    for (const [label, source] of [["avif", avifSource], ["webp", webpSource]]) {
      if (!source) continue;
      if (source.sizes !== EXPECTED_SIZES) {
        errors.push(`[${entry.slug}] Unexpected sizes="${source.sizes}" on ${label} <source> for ${item.relPath}`);
      }
      const variants = parseSrcSet(source.srcset ?? "");
      if (variants.length === 0) {
        errors.push(`[${entry.slug}] Empty srcset on ${label} <source> for ${item.relPath}`);
        continue;
      }

      for (const variant of variants) {
        if (basePath !== "/" && !variant.url.startsWith(basePath)) {
          errors.push(`[${entry.slug}] Variant URL missing basePath "${basePath}": ${variant.url}`);
        }
        const diskPath = resolveDistFile(variant.url);
        if (!diskPath || !fs.existsSync(diskPath)) {
          errors.push(`[${entry.slug}] Variant missing on disk: ${variant.url}`);
          continue;
        }
        const vMeta = await sharp(diskPath).metadata();
        if (vMeta.width > origW) {
          errors.push(`[${entry.slug}] Upscaled variant ${variant.url} (${vMeta.width}px > ${origW}px)`);
        }
        const vRatio = vMeta.width / vMeta.height;
        if (Math.abs(vRatio - origRatio) / origRatio > 0.01) {
          errors.push(`[${entry.slug}] Aspect ratio drift on ${variant.url}: ${vRatio.toFixed(4)} vs ${origRatio.toFixed(4)}`);
        }
      }

      const pickVariant = (targetW) => variants.find((v) => v.width >= targetW) ?? variants[variants.length - 1];
      const v1xPath = resolveDistFile(pickVariant(720).url);
      const v2xPath = resolveDistFile(pickVariant(1440).url);
      const bytes1x = v1xPath && fs.existsSync(v1xPath) ? fs.statSync(v1xPath).size : 0;
      const bytes2x = v2xPath && fs.existsSync(v2xPath) ? fs.statSync(v2xPath).size : 0;
      if (label === "avif") {
        avif1xBytes += bytes1x;
        avif2xBytes += bytes2x;
      } else {
        webp1xBytes += bytes1x;
        webp2xBytes += bytes2x;
      }
    }
  }

  const avif2xDrop = pctReduction(baselineBytes, avif2xBytes);
  const webp2xDrop = pctReduction(baselineBytes, webp2xBytes);

  if (avif2xDrop < 70) {
    errors.push(`[${entry.slug}] AVIF 2x reduction (${avif2xDrop.toFixed(1)}%) is below 70% threshold`);
  }
  if (webp2xDrop < 70) {
    errors.push(`[${entry.slug}] WebP 2x reduction (${webp2xDrop.toFixed(1)}%) is below 70% threshold`);
  }
  if (entry.slug === "browser-based-verification-evolution") {
    if (webp2xBytes >= 750 * 1024) {
      errors.push(`[${entry.slug}] WebP 2x bytes (${formatKB(webp2xBytes)}) exceeds 750 KB target`);
    }
    if (webp1xBytes >= 400 * 1024) {
      errors.push(`[${entry.slug}] WebP 1x bytes (${formatKB(webp1xBytes)}) exceeds 400 KB target`);
    }
    if (avif2xBytes >= 750 * 1024) {
      errors.push(`[${entry.slug}] AVIF 2x bytes (${formatKB(avif2xBytes)}) exceeds 750 KB target`);
    }
    if (avif1xBytes >= 400 * 1024) {
      errors.push(`[${entry.slug}] AVIF 1x bytes (${formatKB(avif1xBytes)}) exceeds 400 KB target`);
    }
  }

  reportRows.push({
    slug: entry.slug,
    images: entryImages.length,
    baseline: formatKB(baselineBytes),
    avif1x: `${formatKB(avif1xBytes)} (-${pctReduction(baselineBytes, avif1xBytes).toFixed(1)}%)`,
    avif2x: `${formatKB(avif2xBytes)} (-${avif2xDrop.toFixed(1)}%)`,
    webp1x: `${formatKB(webp1xBytes)} (-${pctReduction(baselineBytes, webp1xBytes).toFixed(1)}%)`,
    webp2x: `${formatKB(webp2xBytes)} (-${webp2xDrop.toFixed(1)}%)`,
  });
}

console.log("\nImage Optimization Audit Report:");
console.table(reportRows);

const distFiles = walkFiles(distImagesDir);
console.log(`dist/images/ total files: ${distFiles.length} (unreferenced excluded: ${allPublicImages.length - referencedRelPaths.size})`);

if (errors.length > 0) {
  console.error("\nAudit FAILED with errors:");
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log("\nAudit PASSED: all responsive variants, aspect ratios, transfer budgets, and unreferenced asset exclusions verified.");
