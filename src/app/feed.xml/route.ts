import { entryUrl, getEntries } from "@/lib/content";
import { getSiteUrl, site } from "@/lib/site";

export const dynamic = "force-static";

/** RSS 使用摘要输出，并对 XML 特殊字符转义。 */
function xml(value: string) {
  return value.replace(
    /[<>&"']/g,
    (character) =>
      ({
        "<": "&lt;",
        ">": "&gt;",
        "&": "&amp;",
        '"': "&quot;",
        "'": "&apos;",
      })[character]!,
  );
}
export function GET() {
  const base = getSiteUrl();
  const entries = [...getEntries("posts"), ...getEntries("notes")].sort(
    (a, b) => b.date.localeCompare(a.date),
  );
  const items = entries
    .map(
      (entry) =>
        `<item><title>${xml(entry.title)}</title><link>${xml(base + entryUrl(entry))}</link><guid>${xml(base + entryUrl(entry))}</guid><description>${xml((entry.demo ? "[示例内容] " : "") + entry.description)}</description><pubDate>${new Date(entry.date).toUTCString()}</pubDate></item>`,
    )
    .join("");
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${xml(site.name)}</title><link>${xml(base)}</link><description>${xml(site.description)}</description><language>zh-CN</language>${items}</channel></rss>`,
    { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } },
  );
}
