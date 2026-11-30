import Link from "next/link";
import { ArrowUpRight, CornerDownRight } from "lucide-react";
import { getEntries } from "@/lib/content";

export const metadata = {
  title: "短笔记",
  description: "阅读片段、随手发现，以及还在生长的想法。",
};
export default function NotesPage() {
  const notes = getEntries("notes");
  return (
    <div className="shell interior-page">
      <header className="page-intro">
        <span className="eyebrow">SMALL THOUGHTS, OPEN TABS.</span>
        <h1>
          还在生长的<span className="accent-text">想法。</span>
        </h1>
        <p>不必等到想得完整。先记录，再慢慢连接起来。</p>
        <span className="page-counter mono">
          {String(notes.length).padStart(2, "0")} NOTES / 按时间倒序
        </span>
      </header>
      <div className="notes-grid">
        {notes.length === 0 && <p className="home-empty">还没有发布短笔记。</p>}
        {notes.map((note, index) => (
          <article className="note-card" key={note.slug}>
            <div className="note-card-top">
              <time className="mono">{note.date.replaceAll("-", ".")}</time>
              <span className="mono">
                N° {String(index + 1).padStart(2, "0")}
              </span>
            </div>
            <span className="category-label">{note.category}</span>
            <h2>
              <Link href={`/notes/${note.slug}`}>
                {note.title}
                <ArrowUpRight size={20} />
              </Link>
            </h2>
            <p>{note.description}</p>
            <div className="note-card-bottom">
              <div className="post-tags">
                {note.tags.map((tag) => (
                  <Link href={`/tags/${encodeURIComponent(tag)}`} key={tag}>
                    #{tag}
                  </Link>
                ))}
              </div>
              <Link
                href={`/notes/${note.slug}`}
                aria-label={`阅读：${note.title}`}
              >
                <CornerDownRight size={18} />
              </Link>
            </div>
          </article>
        ))}
      </div>
      <div className="quiet-note mono">// 笔记可以很短，好奇心可以很长。</div>
    </div>
  );
}
