export type EntryKind = 'posts' | 'notes'

export interface TocHeading {
  id: string
  title: string
  depth: 2 | 3
}

export interface LightboxImage {
  src: string
  fullSrc?: string
  alt: string
}

export interface ArticleMeta {
  toc: TocHeading[]
  images: LightboxImage[]
}

export interface CompiledArticle extends ArticleMeta {
  html: string
}

export interface Entry extends CompiledArticle {
  kind: EntryKind
  slug: string
  title: string
  description: string
  date: string
  tags: string[]
  category: string
  featured: boolean
  demo: boolean
  minutes: number
}
