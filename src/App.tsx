import type { ComponentType } from 'react'
import { getEntry, tags, type Entry } from './content'
import type { CompiledArticle } from './content/types'
import { ArchivePage, Home, Notes, NotFound, TopicPage } from './Listing'
import { Header, Footer } from './Layout'

function normalizedPath(path: string) {
  return path.replace(/\/+$/, '') || '/'
}

export function entryAt(path: string) {
  const match = normalizedPath(path).match(/^\/(posts|notes)\/([a-z0-9-]+)$/)
  return match ? getEntry(match[1] as Entry['kind'], match[2]) : undefined
}

function topicAt(path: string) {
  const match = path.match(/^\/tags\/([^/]+)$/)
  if (!match) return
  try {
    const name = decodeURIComponent(match[1])
    return tags.find(tag => tag.name === name)?.name
  } catch { return }
}

interface Props {
  path: string
  Reader?: ComponentType<{ entry: Entry }>
  article?: CompiledArticle
}

export default function App({ path, Reader, article }: Props) {
  const route = normalizedPath(path)
  const entry = entryAt(route)
  const topic = topicAt(route)
  let page = <NotFound />
  if (route === '/') {
    page = <Home />
  } else if (route === '/notes') {
    page = <Notes />
  } else if (route === '/archive') {
    page = <ArchivePage />
  } else if (topic) {
    page = <TopicPage topic={topic} />
  } else if (entry && Reader) {
    page = <Reader entry={article ? { ...entry, ...article } : entry} />
  }
  return <>
    <a href="#main-content" className="skip-link">跳到正文</a>
    <Header currentRoute={route} />
    <main id="main-content" tabIndex={-1}>{page}</main>
    <Footer />
  </>
}
