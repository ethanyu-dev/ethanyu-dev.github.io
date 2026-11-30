import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { type Entry, entryUrl, getEntries } from "@/lib/content";
import { Markdown, getTableOfContents } from "@/components/markdown";
import { CopyLink } from "@/components/copy-link";

export function ArticlePage({ entry }: { entry: Entry }) {
  const toc = getTableOfContents(entry.body);
  const related = getEntries(entry.kind)
    .filter((item) => item.slug !== entry.slug)
    .slice(0, 2);
  return (
    <div className="shell article-shell">
      <Link
        className="back-link"
        href={entry.kind === "posts" ? "/#writing" : "/notes"}
      >
        <ArrowLeft size={15} /> 返回{entry.kind === "posts" ? "文章" : "短笔记"}
      </Link>
      <header className="article-header">
        <div className="post-meta">
          <span className="category-label">{entry.category}</span>
          <span>·</span>
          <time dateTime={entry.date}>{entry.date.replaceAll("-", ".")}</time>
          <span>·</span>
          <span>{entry.minutes} min read</span>
        </div>
        <h1>{entry.title}</h1>
        <p>{entry.description}</p>
        <div className="article-author">
          <span className="author-avatar">e_</span>
          <span>
            Ethan <span className="faint">/ 持续记录</span>
          </span>
          <div className="post-tags">
            {entry.tags.map((tag) => (
              <Link key={tag} href={`/tags/${encodeURIComponent(tag)}`}>
                #{tag}
              </Link>
            ))}
          </div>
        </div>
      </header>
      <div className="article-grid">
        <div>
          {entry.demo && (
            <div className="demo-notice">
              <span className="mono">EXAMPLE</span>{" "}
              这是一篇用于展示排版与写作结构的示例内容，可替换为你的真实记录。
            </div>
          )}
          <Markdown body={entry.body} />
          <div className="article-end">
            <span className="mono">— END OF NOTE —</span>
            <CopyLink />
          </div>
          <div className="related-section">
            <span className="eyebrow">KEEP READING</span>
            <h2>接着翻一翻</h2>
            {related.map((item) => (
              <Link href={entryUrl(item)} key={item.slug}>
                <span>{item.title}</span>
                <ArrowRight size={17} />
              </Link>
            ))}
          </div>
        </div>
        <aside className="article-sidebar">
          <div className="toc">
            <span className="eyebrow">ON THIS PAGE</span>
            <h2>这篇记录里</h2>
            <nav aria-label="文章目录">
              {toc.map((item, index) => (
                <a href={`#${item.id}`} key={item.id}>
                  <span>{String(index + 1).padStart(2, "0")}</span>
                  {item.title}
                </a>
              ))}
            </nav>
            <div className="toc-bottom">
              记录是一种缓慢的思考。
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
