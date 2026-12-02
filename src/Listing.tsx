import { Button } from '@ui-sdk/react/button'
import { NavigationMenu, NavigationMenuItem, NavigationMenuLink, NavigationMenuList } from '@ui-sdk/react/navigation-menu'
import BenchmarkPreview from './BenchmarkPreview'
import { Archive as ArchiveIcon, BookOpen, Clock3, Home as HomeIcon, NotebookPen } from 'lucide-react'
import { entries, posts, notes, tags, entryUrl, type Entry } from './content'
import { href, tagPath } from './paths'

function DateLine({ entry }: { entry: Entry }) {
  return <div className="date-line">
    <time dateTime={entry.date}>{entry.date.replaceAll('-', '.')}</time><i aria-hidden="true" />
    <span><Clock3 size={13} aria-hidden="true" />{entry.minutes} 分钟阅读</span>
  </div>
}

function EntryRows({ items }: { items: Entry[] }) {
  return <div className="entry-list">{items.map(entry => <article className="entry-row" key={entryUrl(entry)}>
    <div className="row-entry-info"><span className="category">{entry.category}</span><DateLine entry={entry} /></div>
    <h2><a href={href(entryUrl(entry))}>{entry.title}</a></h2>
    <p>{entry.description}</p>
    <div className="chips">{entry.tags.map(tag => <a key={tag} href={href(tagPath(tag))}>#{tag}</a>)}</div>
  </article>)}</div>
}

function Masthead({ title, subtitle }: { title: string; subtitle: string }) {
  return <header className="masthead">
    <h1>{title}</h1>
    <p>{subtitle}</p>
  </header>
}

function Topics({ active }: { active?: string }) {
  return <NavigationMenu aria-label="切换话题">
    <NavigationMenuList className="topics">
      {tags.map(({ name, count }) => (
        <NavigationMenuItem key={name} value={name}>
          <NavigationMenuLink className="topic-link" current={active === name} href={href(tagPath(name))}>
            {name}<span className="topic-count">{count}</span>
          </NavigationMenuLink>
        </NavigationMenuItem>
      ))}
    </NavigationMenuList>
  </NavigationMenu>
}

function LeadEntry({ entry }: { entry: Entry }) {
  const article = href(entryUrl(entry))
  const showBenchmark = entry.kind === 'posts' && entry.slug === 'javascript-jit-measure-before-optimizing'
  return <article className={'lead-entry' + (showBenchmark ? '' : ' text-only')}>
    <div className="lead-copy">
      <div className="feature-meta"><span className="category">{entry.category}</span><span className="meta-separator" aria-hidden="true">·</span><time dateTime={entry.date}>{entry.date.replaceAll('-', '.')}</time></div>
      <h2><a href={article}>{entry.title}</a></h2>
      <p>{entry.description}</p>
      <div className="read-row"><Button render={<a href={article} />} className="read-button" data-variant="solid"><BookOpen size={17} aria-hidden="true" />阅读全文</Button>
        <span className="read-duration"><Clock3 size={15} />{entry.minutes} 分钟阅读</span></div>
    </div>
    {showBenchmark && <BenchmarkPreview />}
  </article>
}

export function Home() {
  return <div className="shell home">
    <Masthead title="工程实践记录" subtitle="我在这里记录 AI 与工程实践，也写下性能实验的过程和结果。" />
    <section id="writing" aria-labelledby="latest-title">
      <div className="section-head"><h2 id="latest-title">最新文章</h2><span>{posts.length} 篇</span></div>
      {posts[0] ? <LeadEntry entry={posts[0]} /> : <p className="empty-note">还没有发布文章。</p>}
      {posts.length > 1 && <EntryRows items={posts.slice(1)} />}
    </section>
    {tags.length > 0 && <section className="topic-index" aria-labelledby="topic-title">
      <div className="section-head"><h2 id="topic-title">话题索引</h2><span>{tags.length} 个话题</span></div>
      <Topics />
    </section>}
  </div>
}

export function Notes() {
  return <div className="shell interior">
    <Masthead title="短笔记" subtitle="阅读片段、随手发现，以及还在生长的想法。" />
    {notes.length ? <EntryRows items={notes} /> : <div className="empty-state">
      <NotebookPen size={34} strokeWidth={1.4}/><h2>还没有发布短笔记</h2><a className="text-link" href={href('/#writing')}>浏览文章</a>
    </div>}
  </div>
}

export function ArchivePage() {
  const years = Array.from(new Set(entries.map(entry => entry.date.slice(0, 4)))).sort().reverse()
  return <div className="shell interior">
    <Masthead title="归档" subtitle={'全部文章与短笔记，按发布时间排列。共 ' + entries.length + ' 篇。'} />
    {years.length === 0 && <p className="empty-note">还没有发布记录。</p>}
    {years.map(year => <section className="archive-group" key={year}>
      <h2>{year}<ArchiveIcon size={20} strokeWidth={1.4} /></h2>
      <div>{entries.filter(entry => entry.date.startsWith(year)).map(entry =>
        <a className="archive-item" key={entryUrl(entry)} href={href(entryUrl(entry))}>
          <time dateTime={entry.date}>{entry.date.slice(5).replace('-', ' / ')}</time>
          <strong>{entry.title}</strong><span>{entry.kind === 'posts' ? '文章' : '短笔记'}</span>
        </a>)}</div>
    </section>)}
  </div>
}

export function TopicPage({ topic }: { topic: string }) {
  const items = entries.filter(entry => entry.tags.includes(topic))
  return <div className="shell interior">
    <Masthead title={topic} subtitle={'收录了 ' + items.length + ' 篇与这个话题有关的记录。'} />
    <Topics active={topic} /><EntryRows items={items} />
  </div>
}

export function NotFound() {
  return <div className="shell interior"><Masthead title="404 · 找不到这页" subtitle="这个地址没有对应的文章或笔记。" />
    <Button render={<a href={href('/')} />} className="read-button" data-variant="solid"><HomeIcon size={16} aria-hidden="true" />返回首页</Button></div>
}
