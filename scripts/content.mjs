import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";
import { compileMarkdown } from "./markdown.mjs";

const kinds = ["posts", "notes"];
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const markdownParser = unified().use(remarkParse).use(remarkGfm);

const RESPONSIVE_WIDTHS = [720, 1440];
const OPTIMIZABLE_RASTER_EXT = /\.(png|jpe?g|webp)$/i;
const CACHE_VERSION = "v1";
const AVIF_OPTIONS = { quality: 65, effort: 4 };
const WEBP_OPTIONS = { quality: 82, effort: 4 };
const FULL_WEBP_OPTIONS = { quality: 88, effort: 4 };

const rejectFrontmatterEngine = (name) => () => {
  throw new Error(`不支持的 frontmatter 引擎 "${name}"，仅支持 YAML。`);
};
const matterOptions = {
  engines: {
    js: rejectFrontmatterEngine("js"),
    javascript: rejectFrontmatterEngine("javascript"),
    coffee: rejectFrontmatterEngine("coffee"),
    json: rejectFrontmatterEngine("json"),
  },
};

function readImageSize(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length >= 24 && buf.toString("ascii", 1, 4) === "PNG") {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 8 < buf.length) {
      if (buf[offset] !== 0xff) { offset++; continue; }
      const marker = buf[offset + 1];
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      const len = buf.readUInt16BE(offset + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        if (offset + 9 <= buf.length) {
          return { width: buf.readUInt16BE(offset + 7), height: buf.readUInt16BE(offset + 5) };
        }
      }
      if (len < 2) break;
      offset += 2 + len;
    }
  }
  if (buf.length >= 30 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") {
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8X") {
      return {
        width: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)),
        height: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16)),
      };
    }
    if (chunk === "VP8 " && buf.length >= 30) {
      return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    }
    if (chunk === "VP8L" && buf.length >= 25) {
      const bits = buf.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

export function collectReferencedImages(root, entries) {
  const publicDir = path.join(root, "public");
  const imagesDir = path.join(publicDir, "images");
  const byRelPath = new Map();

  for (const entry of entries) {
    visit(markdownParser.parse(entry.body), "image", (node) => {
      const rawSrc = typeof node.url === "string" ? node.url.trim() : "";
      if (!rawSrc || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(rawSrc)) return;
      const cleanPath = rawSrc.split(/[?#]/)[0];
      if (!cleanPath.startsWith("/images/")) return;

      let decodedPath = cleanPath;
      try {
        decodedPath = decodeURIComponent(cleanPath);
      } catch {
        // Keep cleanPath as-is if percent-decoding fails.
      }

      const filePath = path.resolve(publicDir, "." + decodedPath);
      if (!filePath.startsWith(imagesDir + path.sep)) return;
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return;

      const existing = byRelPath.get(cleanPath);
      if (existing) {
        existing.rawKeys.add(rawSrc);
        return;
      }

      byRelPath.set(cleanPath, {
        relPath: cleanPath,
        filePath,
        optimizable: OPTIMIZABLE_RASTER_EXT.test(filePath),
        rawKeys: new Set([rawSrc, cleanPath]),
      });
    });
  }

  return [...byRelPath.values()];
}

function hashImageInputs(buffer) {
  return crypto
    .createHash("sha256")
    .update(CACHE_VERSION)
    .update(JSON.stringify({
      widths: RESPONSIVE_WIDTHS,
      avif: AVIF_OPTIONS,
      webp: WEBP_OPTIONS,
      fullWebp: FULL_WEBP_OPTIONS,
    }))
    .update(buffer)
    .digest("hex")
    .slice(0, 24);
}

async function optimizeImage(root, item, sharp) {
  const buffer = await fsp.readFile(item.filePath);
  const hash = hashImageInputs(buffer);
  const cacheDir = path.join(root, "node_modules", ".cache", "blog-images", hash);
  const metaPath = path.join(cacheDir, "manifest.json");

  const ext = path.extname(item.relPath);
  const baseRel = item.relPath.slice(0, item.relPath.length - ext.length);
  const isSourceWebp = ext.toLowerCase() === ".webp";

  if (fs.existsSync(metaPath)) {
    try {
      const cached = JSON.parse(await fsp.readFile(metaPath, "utf8"));
      const expectedFiles = [
        ...cached.widths.flatMap((w) => [`${w}w.avif`, `${w}w.webp`]),
        ...(cached.hasFullWebp ? ["full.webp"] : []),
      ];
      const allPresent = expectedFiles.every((name) => fs.existsSync(path.join(cacheDir, name)));
      if (allPresent && cached.width > 0 && cached.height > 0) {
        return buildImageResult(item, baseRel, cacheDir, cached.width, cached.height, cached.widths, cached.hasFullWebp);
      }
    } catch {
      // Regenerate cache entry if metadata is unreadable.
    }
  }

  const meta = await sharp(buffer).metadata();
  if (!meta.width || !meta.height) return null;
  const swapped = (meta.orientation ?? 1) >= 5;
  const width = swapped ? meta.height : meta.width;
  const height = swapped ? meta.width : meta.height;
  const widths = [...new Set(RESPONSIVE_WIDTHS.map((w) => Math.min(w, width)))].sort((a, b) => a - b);
  const hasFullWebp = !isSourceWebp;

  await fsp.mkdir(cacheDir, { recursive: true });

  await Promise.all([
    ...widths.flatMap((w) => [
      sharp(buffer)
        .rotate()
        .resize({ width: w, withoutEnlargement: true })
        .avif(AVIF_OPTIONS)
        .toFile(path.join(cacheDir, `${w}w.avif`)),
      sharp(buffer)
        .rotate()
        .resize({ width: w, withoutEnlargement: true })
        .webp(WEBP_OPTIONS)
        .toFile(path.join(cacheDir, `${w}w.webp`)),
    ]),
    ...(hasFullWebp
      ? [
          sharp(buffer)
            .rotate()
            .webp(FULL_WEBP_OPTIONS)
            .toFile(path.join(cacheDir, "full.webp")),
        ]
      : []),
  ]);

  await fsp.writeFile(
    metaPath,
    JSON.stringify({ width, height, widths, hasFullWebp }, null, 2),
  );

  return buildImageResult(item, baseRel, cacheDir, width, height, widths, hasFullWebp);
}

function buildImageResult(item, baseRel, cacheDir, width, height, widths, hasFullWebp) {
  const avif = widths.map((w) => ({ width: w, src: `${baseRel}-${w}w.avif` }));
  const webp = widths.map((w) => ({ width: w, src: `${baseRel}-${w}w.webp` }));
  const fullSrc = hasFullWebp ? `${baseRel}-full.webp` : item.relPath;
  const variants = [
    ...widths.flatMap((w) => [
      { sourcePath: path.join(cacheDir, `${w}w.avif`), relPath: `${baseRel}-${w}w.avif` },
      { sourcePath: path.join(cacheDir, `${w}w.webp`), relPath: `${baseRel}-${w}w.webp` },
    ]),
    ...(hasFullWebp
      ? [{ sourcePath: path.join(cacheDir, "full.webp"), relPath: `${baseRel}-full.webp` }]
      : []),
  ];

  return {
    manifestEntry: {
      width,
      height,
      src: item.relPath,
      fullSrc,
      avif,
      webp,
    },
    variants,
  };
}

export async function buildImageManifest(root, entries, optimize = false) {
  const referenced = collectReferencedImages(root, entries);
  const manifest = {};
  const assets = [];

  for (const item of referenced) {
    assets.push({ sourcePath: item.filePath, relPath: item.relPath });
  }

  if (!optimize) {
    for (const item of referenced) {
      if (!item.optimizable) continue;
      try {
        const size = readImageSize(item.filePath);
        if (size && size.width > 0 && size.height > 0) {
          const entry = {
            width: size.width,
            height: size.height,
            src: item.relPath,
            fullSrc: item.relPath,
            avif: [],
            webp: [],
          };
          for (const key of item.rawKeys) manifest[key] = entry;
        }
      } catch {
        // Ignore unreadable image headers in dev mode.
      }
    }
    return { manifest, assets };
  }

  const { default: sharp } = await import("sharp");
  const optimizableItems = referenced.filter((item) => item.optimizable);
  const concurrency = 4;
  let cursor = 0;

  async function worker() {
    while (cursor < optimizableItems.length) {
      const item = optimizableItems[cursor++];
      const result = await optimizeImage(root, item, sharp);
      if (!result) continue;
      for (const key of item.rawKeys) manifest[key] = result.manifestEntry;
      assets.push(...result.variants);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, optimizableItems.length) }, worker));
  return { manifest, assets };
}

export async function writeOptimizedImagesToDist(root, dist, entries) {
  const { assets } = await buildImageManifest(root, entries, true);
  const distImagesDir = path.join(dist, "images");
  await fsp.rm(distImagesDir, { recursive: true, force: true });

  await Promise.all(
    assets.map(async ({ sourcePath, relPath }) => {
      let decodedRel = relPath;
      try {
        decodedRel = decodeURIComponent(relPath);
      } catch {
        // Keep relPath as-is if percent-decoding fails.
      }
      const targetPath = path.join(dist, decodedRel.replace(/^\/+/, ""));
      await fsp.mkdir(path.dirname(targetPath), { recursive: true });
      await fsp.copyFile(sourcePath, targetPath);
    }),
  );
}

function readEntry(root, kind, name, previewDrafts) {
  const file = path.join(root, "content", kind, name);
  const slug = path.basename(name, ".md");
  const { content: body, data } = matter(fs.readFileSync(file, "utf8"), matterOptions);
  if (data.draft !== undefined && typeof data.draft !== "boolean") {
    throw new Error(`${file} 中的 draft 必须是布尔值。`);
  }
  if (data.draft && !previewDrafts) return null;

  if (!slugPattern.test(slug) ||
      typeof data.title !== "string" || !data.title.trim() ||
      typeof data.description !== "string" || typeof data.category !== "string" ||
      typeof data.date !== "string" || !datePattern.test(data.date) ||
      Number.isNaN(Date.parse(data.date)) || new Date(data.date).toISOString().slice(0, 10) !== data.date ||
      !Array.isArray(data.tags) || !data.tags.every(tag => typeof tag === "string" && tag.trim() &&
        !/[\/\\\u0000]/.test(tag) && tag !== "." && tag !== "..")) {
    throw new Error(`${file} 的文件名或元信息格式有误。请检查 README 中的示例。`);
  }

  const chinese = (body.match(/[\u3400-\u9fff]/g) || []).length;
  const words = (body.match(/[a-zA-Z0-9]+/g) || []).length;
  return {
    slug, kind, title: data.title, description: data.description, date: data.date,
    tags: data.tags, category: data.category, featured: data.featured === true,
    demo: data.demo === true, minutes: Math.max(1, Math.ceil(chinese / 300 + words / 200)),
    body,
  };
}

export function loadEntries(root, previewDrafts = false) {
  const entries = kinds.flatMap(kind => fs.readdirSync(path.join(root, "content", kind))
    .filter(name => name.endsWith(".md"))
    .map(name => readEntry(root, kind, name, previewDrafts))
    .filter(Boolean));
  return entries.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

export function blogContent(root, previewDrafts, { optimize = false } = {}) {
  const id = "virtual:blog-content";
  const virtualId = "\0" + id;
  const bodyPrefix = "virtual:blog-body/";
  const metaPrefix = "virtual:blog-meta/";
  const directory = path.join(root, "content");
  let baseUrl = "/";
  let imageManifestPromise = null;
  const compiledCache = new Map();

  function getImageManifest() {
    if (!imageManifestPromise) {
      imageManifestPromise = buildImageManifest(root, loadEntries(root, previewDrafts), optimize)
        .then(({ manifest }) => manifest);
    }
    return imageManifestPromise;
  }

  async function compileEntry(entry) {
    const key = `${entry.kind}/${entry.slug}`;
    let compiled = compiledCache.get(key);
    if (!compiled) {
      const imageManifest = await getImageManifest();
      compiled = compileMarkdown(entry.body, {
        baseUrl,
        imageManifest,
      });
      compiledCache.set(key, compiled);
    }
    return compiled;
  }

  function stripBody(entry) {
    const { body: _body, ...meta } = entry;
    return meta;
  }

  return {
    name: "blog-markdown-content",
    configResolved(config) {
      baseUrl = config.base || "/";
    },
    resolveId(source) {
      return source === id || source.startsWith(bodyPrefix) || source.startsWith(metaPrefix)
        ? "\0" + source
        : null;
    },
    async load(source, options) {
      if (source.startsWith("\0" + metaPrefix)) {
        const [kind, slug] = source.slice(metaPrefix.length + 1).split("/");
        if (!kinds.includes(kind) || !slugPattern.test(slug)) return;
        const entry = readEntry(root, kind, slug + ".md", previewDrafts);
        if (!entry) return;
        const { toc, images } = await compileEntry(entry);
        return `export default ${JSON.stringify({ toc, images })};`;
      }
      if (source.startsWith("\0" + bodyPrefix)) {
        const [kind, slug] = source.slice(bodyPrefix.length + 1).split("/");
        if (!kinds.includes(kind) || !slugPattern.test(slug)) return;
        const entry = readEntry(root, kind, slug + ".md", previewDrafts);
        if (!entry) return;
        const compiled = await compileEntry(entry);
        return `export default ${JSON.stringify(compiled)};`;
      }
      if (source !== virtualId) return;
      const entries = loadEntries(root, previewDrafts);
      if (options?.ssr) {
        const compiledEntries = await Promise.all(
          entries.map(async (entry) => ({
            ...stripBody(entry),
            ...(await compileEntry(entry)),
          })),
        );
        return `export const entries = ${JSON.stringify(compiledEntries)};
          export async function loadArticleMeta(kind, slug) {
            const match = entries.find(entry => entry.kind === kind && entry.slug === slug);
            return match ? { toc: match.toc, images: match.images } : { toc: [], images: [] };
          }
          export async function loadArticle(kind, slug) {
            const match = entries.find(entry => entry.kind === kind && entry.slug === slug);
            return match ? { html: match.html, toc: match.toc, images: match.images } : { html: "", toc: [], images: [] };
          }`;
      }
      const summaries = entries.map((entry) => ({
        ...stripBody(entry),
        html: "",
        toc: [],
        images: [],
      }));
      const metaLoaders = entries.map(({ kind, slug }) => {
        const key = kind + "/" + slug;
        return `${JSON.stringify(key)}: () => import(${JSON.stringify(metaPrefix + key)}).then(module => module.default)`;
      });
      const bodyLoaders = entries.map(({ kind, slug }) => {
        const key = kind + "/" + slug;
        return `${JSON.stringify(key)}: () => import(${JSON.stringify(bodyPrefix + key)}).then(module => module.default)`;
      });
      return `export const entries = ${JSON.stringify(summaries)};
        const metaLoaders = { ${metaLoaders.join(",\n")} };
        const bodyLoaders = { ${bodyLoaders.join(",\n")} };
        export async function loadArticleMeta(kind, slug) {
          return metaLoaders[kind + "/" + slug]?.() ?? { toc: [], images: [] };
        }
        export async function loadArticle(kind, slug) {
          return bodyLoaders[kind + "/" + slug]?.() ?? { html: "", toc: [], images: [] };
        }`;
    },
    configureServer(server) {
      server.watcher.add(directory);
      server.watcher.on("all", (event, file) => {
        if (!["add", "change", "unlink"].includes(event) ||
            !file.startsWith(directory + path.sep) || !file.endsWith(".md")) return;
        const key = path.relative(directory, file).split(path.sep).join("/").slice(0, -3);
        compiledCache.delete(key);
        imageManifestPromise = null;
        for (const moduleId of [virtualId, "\0" + metaPrefix + key, "\0" + bodyPrefix + key]) {
          const module = server.moduleGraph.getModuleById(moduleId);
          if (module) server.moduleGraph.invalidateModule(module);
        }
        server.ws.send({ type: "full-reload" });
      });
    },
  };
}
