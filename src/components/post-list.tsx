import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { EntrySummary } from "@/lib/content";

/** 首页直接呈现按日期排列的文章，正文内容与展示仍保持独立。 */
export function PostList({ posts }: { posts: EntrySummary[] }) {
  return (
    <section className="home-posts" id="writing" aria-label="文章列表">
      {posts.map((post) => (
        <article className="home-post" key={post.slug}>
          <div className="post-meta">
            <time dateTime={post.date}>{post.date.replaceAll("-", ".")}</time>
            <span aria-hidden="true">·</span>
            <span className="category-label">{post.category}</span>
          </div>
          <h2>
            <Link href={`/posts/${post.slug}`}>
              {post.title}
              <ArrowUpRight size={18} aria-hidden="true" />
            </Link>
          </h2>
          <p>{post.description}</p>
          <div className="post-bottom">
            <div className="post-tags">
              {post.tags.map((tag) => (
                <Link key={tag} href={`/tags/${encodeURIComponent(tag)}`}>
                  #{tag}
                </Link>
              ))}
            </div>
            <span className="reading-time">{post.minutes} min read</span>
          </div>
        </article>
      ))}
      {posts.length === 0 && <p className="home-empty">还没有发布文章。</p>}
    </section>
  );
}
