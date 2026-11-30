import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { entryUrl, getEntries } from "@/lib/content";

export const metadata = {
  title: "归档",
  description: "沿着时间，翻阅所有文章与短笔记。",
};
export default function ArchivePage() {
  const entries = [...getEntries("posts"), ...getEntries("notes")].sort(
    (a, b) => b.date.localeCompare(a.date),
  );
  const years = [...new Set(entries.map((entry) => entry.date.slice(0, 4)))];
  return (
    <div className="shell interior-page archive-page">
      <header className="page-intro">
        <span className="eyebrow">A TRAIL OF THOUGHTS</span>
        <h1>
          时间留下的<span className="accent-text">脚印。</span>
        </h1>
        <p>文章与短笔记，按时间收在一起。</p>
        <span className="page-counter mono">
          {entries.length} ENTRIES / {years.length} YEAR
          {years.length > 1 ? "S" : ""}
        </span>
      </header>
      {entries.length === 0 && <p className="home-empty">还没有发布记录。</p>}
      {years.map((year) => (
        <section className="archive-year" key={year}>
          <h2 className="mono">
            {year}
            <span>
              {entries.filter((entry) => entry.date.startsWith(year)).length}{" "}
              篇记录
            </span>
          </h2>
          <div>
            {entries
              .filter((entry) => entry.date.startsWith(year))
              .map((entry) => (
                <Link
                  className="archive-row"
                  key={`${entry.kind}/${entry.slug}`}
                  href={entryUrl(entry)}
                >
                  <time className="mono" dateTime={entry.date}>
                    {entry.date.slice(5).replace("-", ".")}
                  </time>
                  <span className="archive-title">{entry.title}</span>
                  <span className="archive-kind">
                    {entry.kind === "posts" ? "文章" : "短笔记"}
                  </span>
                  <ArrowUpRight size={16} />
                </Link>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}
