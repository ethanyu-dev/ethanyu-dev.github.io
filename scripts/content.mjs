import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";

const kinds = ["posts", "notes"];
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

function readEntry(root, kind, name, previewDrafts) {
  const file = path.join(root, "content", kind, name);
  const slug = path.basename(name, ".md");
  const { content: body, data } = matter(fs.readFileSync(file, "utf8"));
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
  const directory = path.join(root, "content");
  return {
    name: "blog-markdown-content",
    resolveId(source) {
      return source === id || source.startsWith(bodyPrefix) ? "\0" + source : null;
    },
    load(source, options) {
      if (source.startsWith("\0" + bodyPrefix)) {
        const [kind, slug] = source.slice(bodyPrefix.length + 1).split("/");
        if (!kinds.includes(kind) || !slugPattern.test(slug)) return;
        const entry = readEntry(root, kind, slug + ".md", previewDrafts);
        if (!entry) return;
        return `export default ${JSON.stringify(entry.body)};`;
      }
      if (source !== virtualId) return;
      const entries = loadEntries(root, previewDrafts);
      if (options?.ssr) {
        return `export const entries = ${JSON.stringify(entries)};
          export async function loadBody(kind, slug) {
            return entries.find(entry => entry.kind === kind && entry.slug === slug)?.body || "";
          }`;
      }
      const summaries = entries.map(entry => ({ ...entry, body: "" }));
      const loaders = entries.map(({ kind, slug }) => {
        const key = kind + "/" + slug;
        return `${JSON.stringify(key)}: () => import(${JSON.stringify(bodyPrefix + key)}).then(module => module.default)`;
      });
      return `export const entries = ${JSON.stringify(summaries)};
        const loaders = { ${loaders.join(",\n")} };
        export async function loadBody(kind, slug) {
          return loaders[kind + "/" + slug]?.() ?? "";
        }`;
    },
    configureServer(server) {
      server.watcher.add(directory);
      server.watcher.on("all", (event, file) => {
        if (!["add", "change", "unlink"].includes(event) ||
            !file.startsWith(directory + path.sep) || !file.endsWith(".md")) return;
        const key = path.relative(directory, file).split(path.sep).join("/").slice(0, -3);
        for (const moduleId of [virtualId, "\0" + bodyPrefix + key]) {
          const module = server.moduleGraph.getModuleById(moduleId);
          if (module) server.moduleGraph.invalidateModule(module);
        }
        server.ws.send({ type: "full-reload" });
      });
    },
  };
}
