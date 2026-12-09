import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { compileMarkdown } from "./markdown.mjs";

const kinds = ["posts", "notes"];
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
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

function collectImageDimensions(root) {
  const imagesDir = path.join(root, "public", "images");
  const dimensions = {};
  if (!fs.existsSync(imagesDir)) return dimensions;
  const walk = (dir) => {
    for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, dirent.name);
      if (dirent.isDirectory()) {
        walk(full);
      } else if (/\.(png|jpe?g|webp)$/i.test(dirent.name)) {
        try {
          const size = readImageSize(full);
          if (size && size.width > 0 && size.height > 0) {
            const rel = "/" + path.relative(path.join(root, "public"), full).split(path.sep).join("/");
            dimensions[rel] = size;
          }
        } catch { /* Ignore unreadable image headers. */ }
      }
    }
  };
  walk(imagesDir);
  return dimensions;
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

export function blogContent(root, previewDrafts) {
  const id = "virtual:blog-content";
  const virtualId = "\0" + id;
  const bodyPrefix = "virtual:blog-body/";
  const metaPrefix = "virtual:blog-meta/";
  const directory = path.join(root, "content");
  let baseUrl = "/";
  let imageDimensions = null;
  const compiledCache = new Map();

  function getImageDimensions() {
    if (!imageDimensions) {
      imageDimensions = collectImageDimensions(root);
    }
    return imageDimensions;
  }

  function compileEntry(entry) {
    const key = `${entry.kind}/${entry.slug}`;
    let compiled = compiledCache.get(key);
    if (!compiled) {
      compiled = compileMarkdown(entry.body, {
        baseUrl,
        imageDimensions: getImageDimensions(),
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
    load(source, options) {
      if (source.startsWith("\0" + metaPrefix)) {
        const [kind, slug] = source.slice(metaPrefix.length + 1).split("/");
        if (!kinds.includes(kind) || !slugPattern.test(slug)) return;
        const entry = readEntry(root, kind, slug + ".md", previewDrafts);
        if (!entry) return;
        const { toc, images } = compileEntry(entry);
        return `export default ${JSON.stringify({ toc, images })};`;
      }
      if (source.startsWith("\0" + bodyPrefix)) {
        const [kind, slug] = source.slice(bodyPrefix.length + 1).split("/");
        if (!kinds.includes(kind) || !slugPattern.test(slug)) return;
        const entry = readEntry(root, kind, slug + ".md", previewDrafts);
        if (!entry) return;
        const compiled = compileEntry(entry);
        return `export default ${JSON.stringify(compiled)};`;
      }
      if (source !== virtualId) return;
      const entries = loadEntries(root, previewDrafts);
      if (options?.ssr) {
        const compiledEntries = entries.map((entry) => ({
          ...stripBody(entry),
          ...compileEntry(entry),
        }));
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
        imageDimensions = null;
        for (const moduleId of [virtualId, "\0" + metaPrefix + key, "\0" + bodyPrefix + key]) {
          const module = server.moduleGraph.getModuleById(moduleId);
          if (module) server.moduleGraph.invalidateModule(module);
        }
        server.ws.send({ type: "full-reload" });
      });
    },
  };
}
