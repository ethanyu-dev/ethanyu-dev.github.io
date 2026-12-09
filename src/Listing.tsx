import { Button } from '@ui-sdk/react/button'
import { NavigationMenu, NavigationMenuItem, NavigationMenuLink, NavigationMenuList } from '@ui-sdk/react/navigation-menu'
import { Archive as ArchiveIcon, ArrowRight, Clock3, Home as HomeIcon, NotebookPen } from 'lucide-react'
import { entries, posts, notes, tags, entryUrl, type Entry } from './content'
import { href, tagPath } from './paths'

function DateLine({ entry }: { entry: Entry }) {
  return <div className="date-line">
    <time dateTime={entry.date}>{entry.date.replaceAll('-', '.')}</time><i aria-hidden="true" />
    <span><Clock3 size={13} aria-hidden="true" />{entry.minutes} 分钟阅读</span>
  </div>
}

function EntryChips({ entry }: { entry: Entry }) {
  if (!entry.tags.length) return null
  return <div className="chips">{entry.tags.map(tag => <a key={tag} href={href(tagPath(tag))}>#{tag}</a>)}</div>
}

function EntryRows({ items, headingLevel = 2 }: { items: Entry[]; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2'
  return <div className="entry-list">{items.map(entry => <article className="entry-row" key={entryUrl(entry)}>
    <div className="row-entry-info"><span className="category">{entry.category}</span><DateLine entry={entry} /></div>
    <Heading><a href={href(entryUrl(entry))}>{entry.title}</a></Heading>
    <p>{entry.description}</p>
    <EntryChips entry={entry} />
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

function LeadEntry({ entry, headingLevel = 2 }: { entry: Entry; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 3 ? 'h3' : 'h2'
  const article = href(entryUrl(entry))
  return <article className="lead-entry">
    <div className="lead-copy">
      <div className="row-entry-info">
        <span className="category">{entry.category}</span>
        <DateLine entry={entry} />
      </div>
      <Heading><a href={article}>{entry.title}</a></Heading>
      <p>{entry.description}</p>
      <div className="lead-footer">
        <EntryChips entry={entry} />
        <Button render={<a href={article} />} className="read-button" data-variant="solid">
          阅读全文<ArrowRight size={15} aria-hidden="true" />
        </Button>
      </div>
    </div>
  </article>
}

export function Home() {
  return <div className="shell home">
    <Masthead title="排障、架构与性能实验" subtitle="记录真实线上故障拆解、Agent 与前端基础设施演进，以及可复现的运行时基准实验。" />
    <section id="writing" aria-labelledby="latest-title">
      <div className="section-head"><h2 id="latest-title">最新文章</h2><span>{posts.length} 篇</span></div>
      {posts[0] ? <LeadEntry entry={posts[0]} headingLevel={3} /> : <p className="empty-note">还没有发布文章。</p>}
      {posts.length > 1 && <EntryRows items={posts.slice(1)} headingLevel={3} />}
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
      <NotebookPen size={34} strokeWidth={1.4} aria-hidden="true" /><h2>还没有发布短笔记</h2><a className="text-link" href={href('/#writing')}>浏览文章</a>
    </div>}
  </div>
}

export function ArchivePage() {
  const years = Array.from(new Set(entries.map(entry => entry.date.slice(0, 4)))).sort().reverse()
  const scope = notes.length > 0 ? '全部文章与短笔记' : '全部文章'
  return <div className="shell interior">
    <Masthead title="归档" subtitle={`${scope}，按发布时间排列（共 ${entries.length} 篇）。`} />
    {years.length === 0 && <p className="empty-note">还没有发布记录。</p>}
    {years.map(year => <section className="archive-group" key={year}>
      <h2>{year}<ArchiveIcon size={20} strokeWidth={1.4} aria-hidden="true" /></h2>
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
  const unit = items.every(item => item.kind === 'posts') ? '篇文章' : '篇记录'
  return <div className="shell interior">
    <Masthead title={topic} subtitle={`共 ${items.length} ${unit}。`} />
    <Topics active={topic} /><EntryRows items={items} />
  </div>
}

export function NotFound() {
  return <div className="shell interior"><Masthead title="404 · 找不到这页" subtitle="这个地址没有对应的文章或笔记。" />
    <Button render={<a href={href('/')} />} className="read-button" data-variant="solid"><HomeIcon size={16} aria-hidden="true" />返回首页</Button></div>
}
