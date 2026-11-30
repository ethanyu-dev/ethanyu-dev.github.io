import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { entryUrl, getAllTags, getEntries, staticRouteParams } from "@/lib/content";

export const dynamicParams = false;
export function generateStaticParams() {
  return staticRouteParams("tag", getAllTags().map(({ name }) => name));
}

/** 导出时 Next 会编码中文标签，开发服务器也可能直接传入原始名称。 */
function findTag(param: string) {
  const tags = getAllTags();
  return tags.find(({ name }) => encodeURIComponent(name) === param)
    ?? tags.find(({ name }) => name === param);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tag: string }>;
}) {
  const { tag } = await params;
  const topic = findTag(tag);
  return topic ? { title: `话题：${topic.name}` } : {};
}
export default async function TagPage({
  params,
}: {
  params: Promise<{ tag: string }>;
}) {
  const topic = findTag((await params).tag);
  if (!topic) notFound();
  const tag = topic.name;
  const entries = [...getEntries("posts"), ...getEntries("notes")]
    .filter((entry) => entry.tags.includes(tag))
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="shell interior-page tag-page">
      <Link className="back-link" href="/">
        <ArrowLeft size={15} /> 返回首页
      </Link>
      <header className="page-intro">
        <span className="eyebrow">TOPIC INDEX</span>
        <h1>
          <span className="accent-text">#</span> {tag}
        </h1>
        <p>关于这个话题的 {entries.length} 篇记录。</p>
      </header>
      <div className="tag-filter">
        {getAllTags().map(({ name, count }) => (
          <Link
            key={name}
            className={name === tag ? "active" : ""}
            href={`/tags/${encodeURIComponent(name)}`}
          >
            {name}
            <span>{count}</span>
          </Link>
        ))}
      </div>
      {entries.map((entry) => (
        <article className="post-row" key={`${entry.kind}/${entry.slug}`}>
          <div className="post-info">
            <div className="post-meta">
              <span className="category-label">{entry.category}</span>
              <span>·</span>
              <time>{entry.date}</time>
              <span>· {entry.kind === "posts" ? "文章" : "短笔记"}</span>
            </div>
            <h3>
              <Link href={entryUrl(entry)}>
                {entry.title}
                <ArrowUpRight size={20} />
              </Link>
            </h3>
            <p>{entry.description}</p>
            <div className="post-tags">
              {entry.tags.map((name) => (
                <Link href={`/tags/${encodeURIComponent(name)}`} key={name}>
                  #{name}
                </Link>
              ))}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
