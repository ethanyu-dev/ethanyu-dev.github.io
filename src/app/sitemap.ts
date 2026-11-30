import type { MetadataRoute } from "next";
import { entryUrl, getAllTags, getEntries } from "@/lib/content";
import { getSiteUrl } from "@/lib/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = getSiteUrl();
  return [
    ...["", "/notes", "/archive"].map((route) => ({
      url: base + route,
    })),
    ...[...getEntries("posts"), ...getEntries("notes")].map((entry) => ({
      url: base + entryUrl(entry),
      lastModified: entry.date,
    })),
    ...getAllTags().map(({ name }) => ({
      url: `${base}/tags/${encodeURIComponent(name)}`,
    })),
  ];
}
