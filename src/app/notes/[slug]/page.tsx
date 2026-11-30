import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticlePage } from "@/components/article-page";
import { getEntries, getEntry, staticRouteParams } from "@/lib/content";

export const dynamicParams = false;
export function generateStaticParams() {
  return staticRouteParams("slug", getEntries("notes").map(({ slug }) => slug));
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const entry = getEntry("notes", slug);
  return entry
    ? {
        title: entry.title,
        description: entry.description,
        alternates: { canonical: `/notes/${slug}` },
      }
    : {};
}
export default async function NotePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const entry = getEntry("notes", slug);
  if (!entry) notFound();
  return <ArticlePage entry={entry} />;
}
