export type EntryKind = 'posts' | 'notes'

export interface Entry {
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
  body: string
}
