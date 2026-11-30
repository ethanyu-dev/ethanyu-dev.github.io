import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticlePage } from "@/components/article-page";
import { getEntries, getEntry, staticRouteParams } from "@/lib/content";

export const dynamicParams = false;
export function generateStaticParams() {
  return staticRouteParams("slug", getEntries("posts").map(({ slug }) => slug));
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const entry = getEntry("posts", slug);
  if (!entry) return {};
  return {
    title: entry.title,
    description: entry.description,
    alternates: { canonical: `/posts/${slug}` },
    openGraph: {
      title: entry.title,
      description: entry.description,
      type: "article",
      publishedTime: entry.date,
    },
  };
}
export default async function PostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const entry = getEntry("posts", slug);
  if (!entry) notFound();
  return <ArticlePage entry={entry} />;
}
