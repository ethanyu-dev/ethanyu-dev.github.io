import { PostList } from "@/components/post-list";
import { getEntries, summarize } from "@/lib/content";

export default function HomePage() {
  return (
    <div className="shell home-page">
      <header className="home-intro">
        <h1>关于 AI, 工程实践的笔记</h1>
      </header>
      <PostList posts={getEntries("posts").map(summarize)} />
    </div>
  );
}
